(function (root, factory) {
  'use strict';
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  if (typeof document !== 'undefined') root.ZasmiaTools = core;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  function identifier(value, label) {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(label + '不能为空。');
    if (/[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw new Error(label + '不能包含控制字符或换行。');
    if (new TextEncoder().encode(value).length > 63) throw new Error(label + '超过 63 字节（PostgreSQL 常见默认标识符上限）。');
    if (Array.from(value).some(c => c.length === 1 && /[\ud800-\udfff]/u.test(c))) throw new Error(label + '包含无效 Unicode 字符。');
    return value;
  }
  function quoteIdent(value) { return '"' + value.replace(/"/g, '""') + '"'; }
  function buildGrant(raw) {
    const role = identifier(raw.role, '只读角色');
    const database = identifier(raw.database, '数据库名');
    const schema = identifier(raw.schema, '模式名');
    // Preserve intentional leading/trailing spaces in scalar identifiers; newline-separated
    // creators preserve each complete nonblank line. CRLF is accepted.
    const creators = Array.from(new Set(String(raw.creators ?? '').split(/\r?\n/).filter(s => s.trim() !== '')));
    if (!creators.length) throw new Error('请填写至少一个实际建表角色。');
    if (creators.length > 30) throw new Error('最多一次填写 30 个建表角色。');
    creators.forEach((v, i) => identifier(v, '建表角色第 ' + (i + 1) + ' 项'));
    if (creators.includes(role)) throw new Error('只读角色不应同时作为建表角色。请核对角色设计。');
    const r = quoteIdent(role), db = quoteIdent(database), s = quoteIdent(schema);
    return [
      '-- 在目标数据库运行；请使用具备授权权限的管理员。',
      '-- 下列目标角色、数据库、模式和各建表者必须已存在。',
      '-- 先在测试环境核对现有授权、角色继承和实际建表路径。',
      'BEGIN;',
      '',
      '-- 已有对象',
      'GRANT CONNECT ON DATABASE ' + db + ' TO ' + r + ';',
      'GRANT USAGE ON SCHEMA ' + s + ' TO ' + r + ';',
      'GRANT SELECT ON ALL TABLES IN SCHEMA ' + s + ' TO ' + r + ';',
      '',
      '-- 未来表：仅影响下列实际创建角色在此模式新建的对象。',
      ...creators.map(v => 'ALTER DEFAULT PRIVILEGES FOR ROLE ' + quoteIdent(v) + ' IN SCHEMA ' + s + '\n    GRANT SELECT ON TABLES TO ' + r + ';'),
      '',
      'COMMIT;',
      '',
      '-- 本脚本不会撤销既有权限；需额外检查 PUBLIC、角色继承、RLS 等。',
      '-- 未自动授予序列、函数权限。只读角色不得是对象 owner。'
    ].join('\n');
  }
  function integer(raw, label, min) {
    const v = String(raw ?? '').trim();
    if (!/^\d+$/.test(v)) throw new Error(label + '必须是非负整数。');
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n < min) throw new Error(label + '须为 ' + min + ' 到 ' + Number.MAX_SAFE_INTEGER + ' 之间的整数。');
    return n;
  }
  function price(raw, label) {
    const v = String(raw ?? '').trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)) throw new Error(label + '必须是非负数字。');
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new Error(label + '须在 0 到 10¹² 之间。');
    return n;
  }
  function estimate(raw) {
    const input = integer(raw.input, '非缓存输入 Token', 0);
    const cached = integer(raw.cached, '缓存输入 Token', 0);
    const output = integer(raw.output, '输出 Token', 0);
    const runs = integer(raw.runs, '调用次数', 1);
    const inputPrice = price(raw.inputPrice, '非缓存输入价格');
    const cachedPrice = price(raw.cachedPrice, '缓存价格');
    const outputPrice = price(raw.outputPrice, '输出价格');
    if (raw.currency !== 'USD' && raw.currency !== 'CNY') throw new Error('请选择支持的币种。');
    const a = input / 1e6 * inputPrice, b = cached / 1e6 * cachedPrice, c = output / 1e6 * outputPrice;
    const single = a+b+c, total = single * runs;
    if (!Number.isFinite(total)) throw new Error('计算结果过大。');
    return {input,cached,output,runs,inputPrice,cachedPrice,outputPrice,currency:raw.currency,a,b,c,single,total};
  }
  function parseJson(raw,label) {
    const s=String(raw ?? '');
    if (!s.trim()) throw new Error(label+'不能为空。');
    if (s.length>500000) throw new Error(label+'超过 50 万字符。');
    let value;
    try { value=JSON.parse(s); } catch(e) {
      // Keep raw parse errors out of UI; users can inspect text themselves.
      throw new Error(label+'不是有效 JSON，请检查引号、逗号与括号。');
    }
    const stack = [[value,0]];
    while(stack.length) {
      const [v,depth]=stack.pop();
      if(depth>100) throw new Error(label+'嵌套超过 100 层。');
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(label+'含超出 JavaScript 表示范围的数字，请用字符串表示。');
      if (v && typeof v === 'object') {
        for(const k of Object.keys(v)) stack.push([v[k],depth+1]);
      }
    }
    return value;
  }
  const kind = v => v===null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  const pointer = key => String(key).replace(/~/g,'~0').replace(/\//g,'~1');
  const absent = Symbol('missing');
  function diff(left,right,limit=500) {
    const counts={added:0,removed:0,changed:0}, rows=[];
    const add=(type,path,before,after)=>{
      counts[type]++;
      if(rows.length<limit) rows.push({type,path,before:before===absent?undefined:before,after:after===absent?undefined:after});
    };
    function walk(a,b,path) {
      if(a===absent){add('added',path,a,b);return;}
      if(b===absent){add('removed',path,a,b);return;}
      const t=kind(a),u=kind(b);
      if(t!==u){add('changed',path,a,b);return;}
      if(t==='object' || t==='array'){
        // Arrays compare positions, not LCS; object keys are sorted and order is ignored.
        const ka=Object.keys(a), kb=Object.keys(b), keys=Array.from(new Set([...ka,...kb]));
        keys.sort(t==='array'?(x,y)=>Number(x)-Number(y):undefined);
        for(const k of keys){
          const aa=Object.prototype.hasOwnProperty.call(a,k)?a[k]:absent;
          const bb=Object.prototype.hasOwnProperty.call(b,k)?b[k]:absent;
          walk(aa,bb,path+'/'+pointer(k));
        }
      } else if(a!==b) add('changed',path,a,b);
    }
    walk(left,right,'');
    const total=counts.added+counts.removed+counts.changed;
    return {counts,rows,total,truncated:total>rows.length};
  }
  return {identifier,quoteIdent,buildGrant,estimate,parseJson,diff};
});

// Browser-only view layer; no network, storage or dynamic HTML injection.
if (typeof document !== 'undefined') (function () {
  'use strict';
  const core=globalThis.ZasmiaTools;
  const el=id=>document.getElementById(id);
  const value=id=>el(id).value;
  const copyButton=id=>document.querySelector('[data-copy="'+id+'"]');
  const setCopy=(id,ready)=>{copyButton(id).disabled=!ready;};
  function error(id,msg){const node=el(id);node.textContent=msg||'';node.hidden=!msg;}
  function text(id,v){el(id).textContent=v;}
  function clearStatus(name){const n=el(name+'-status'); if(n)n.textContent='';}
  function setValue(id,v){el(id).value=v;}
  function controlGroup(formId,onRun,reset){
    const form=el(formId);
    form.addEventListener('submit',e=>{e.preventDefault();onRun();});
    form.addEventListener('input',reset);
    form.addEventListener('change',reset);
  }
  function copyId(id){
    const target=el(id), btn=copyButton(id);
    const content=target.textContent;
    const name=id.split('-')[0], status=el(name+'-status'), old=btn.textContent;
    if(btn.disabled||!content)return;
    const notify=(s)=>{
      status.textContent=s;
      btn.textContent=s==='已复制。'?'已复制':old;
      if(btn.textContent==='已复制') setTimeout(()=>{btn.textContent=old;},1200);
    };
    const fallback=()=>{
      const ta=document.createElement('textarea');
      ta.value=content;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
      document.body.appendChild(ta);
      ta.select();
      let ok=false;
      try{ok=document.execCommand('copy');}catch(e){}
      if(ok){ta.remove();btn.focus();notify('已复制。');}
      else{ta.style.position='static';ta.style.opacity='1';ta.style.width='100%';ta.style.height='6rem';ta.setAttribute('aria-label','复制备用文本');target.parentElement.appendChild(ta);ta.focus();ta.select();notify('系统剪贴板不可用，已提供选中的文本，请手动复制后刷新页面清除。');}
    };
    try{
      if(navigator.clipboard&&navigator.clipboard.writeText)
        navigator.clipboard.writeText(content).then(()=>notify('已复制。')).catch(fallback);
      else fallback();
    }catch(e){fallback();}
  }
  document.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',()=>copyId(b.dataset.copy)));

  const pgSample={'pg-role':'report_reader','pg-db':'appdb','pg-schema':'report','pg-creators':'app_owner\npostgres'};
  function pgStale(){error('pg-error');text('pg-output','参数已更改。点击“生成 SQL”查看新结果。');setCopy('pg-output',false);clearStatus('pg');}
  function pgRun(){
    error('pg-error');clearStatus('pg');
    try{
      const result=core.buildGrant({role:value('pg-role'),database:value('pg-db'),schema:value('pg-schema'),creators:value('pg-creators')});
      text('pg-output',result);setCopy('pg-output',true);text('pg-status','已生成，未执行。');
    }catch(e){text('pg-output','未生成脚本。');setCopy('pg-output',false);error('pg-error',e.message);}
  }
  controlGroup('pg-form',pgRun,pgStale);
  el('pg-example').addEventListener('click',()=>{for(const [id,v] of Object.entries(pgSample))setValue(id,v);pgRun();});
  el('pg-clear').addEventListener('click',()=>{for(const id of Object.keys(pgSample))setValue(id,'');pgStale();el('pg-role').focus();});

  const tokenSample={currency:'CNY',ti:'10000',tc:'50000',to:'2000',pi:'2',pc:'0.2',po:'10',runs:'100'};
  const costIds=['cost-total','cost-input','cost-cached','cost-output','cost-single'];
  function amount(n,currency){
    const prefix=currency==='CNY'?'¥':'$';
    if(n!==0&&(Math.abs(n)<1e-8||n>=1e12))return prefix+n.toExponential(6);
    return prefix+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:8});
  }
  function tokenStale(){error('token-error');costIds.forEach(id=>text(id,'—'));text('token-output','输入已变化，点击“计算成本”。');setCopy('token-output',false);clearStatus('token');}
  function tokenRun(){
    tokenStale();
    try{
      const r=core.estimate({currency:value('currency'),input:value('ti'),cached:value('tc'),output:value('to'),inputPrice:value('pi'),cachedPrice:value('pc'),outputPrice:value('po'),runs:value('runs')});
      text('cost-total',amount(r.total,r.currency));text('cost-input',amount(r.a,r.currency));text('cost-cached',amount(r.b,r.currency));text('cost-output',amount(r.c,r.currency));text('cost-single',amount(r.single,r.currency));
      text('token-output',[
        '币种: '+r.currency+'　调用次数: '+r.runs,
        '非缓存: '+r.input+' × '+r.inputPrice+' / 1,000,000 = '+amount(r.a,r.currency),
        '缓存: '+r.cached+' × '+r.cachedPrice+' / 1,000,000 = '+amount(r.b,r.currency),
        '输出: '+r.output+' × '+r.outputPrice+' / 1,000,000 = '+amount(r.c,r.currency),
        '单次: '+amount(r.single,r.currency)+'　批量: '+amount(r.total,r.currency),
        '自定义价格估算，不代表官方账单。'
      ].join('\n'));setCopy('token-output',true);text('token-status','已计算。');
    }catch(e){error('token-error',e.message);text('token-output','未生成明细。');}
  }
  controlGroup('token-form',tokenRun,tokenStale);
  el('token-example').addEventListener('click',()=>{for(const [id,v] of Object.entries(tokenSample))setValue(id,v);tokenRun();});
  el('token-clear').addEventListener('click',()=>{for(const id of Object.keys(tokenSample)) if(id!=='currency')setValue(id,'');tokenStale();el('ti').focus();});

  const beforeSample={service:'agent',limits:{timeout:20,retries:2},tags:['dev'],enabled:true};
  const afterSample={service:'agent',limits:{timeout:30,retryDelay:500},tags:['dev','metrics'],enabled:true};
  const labels={added:'新增',removed:'删除',changed:'修改'};
  const display=v=>v===undefined?'（不存在）':JSON.stringify(v);
  const snippet=s=>s.length>360?s.slice(0,360)+'…（显示截断，复制明细可查看完整值）':s;
  function clearDiff(message){
    const body=el('diff-body');
    body.replaceChildren();
    const row=document.createElement('tr'),td=document.createElement('td');
    td.colSpan=4;td.textContent=message;row.appendChild(td);body.appendChild(row);
    ['added','removed','changed'].forEach(k=>text('diff-'+k,'—'));
    text('json-output','');setCopy('json-output',false);
  }
  function jsonStale(){error('json-error');clearDiff('输入已修改，点击“比较结构”重新计算。');text('json-status','尚未比较当前文本。');}
  function parsed(){return [core.parseJson(value('json-before'),'原始 JSON'),core.parseJson(value('json-after'),'目标 JSON')];}
  function jsonRun(){
    error('json-error');clearDiff('处理中…');
    try{
      const [a,b]=parsed(), result=core.diff(a,b);
      for(const [k,n] of Object.entries(result.counts))text('diff-'+k,String(n));
      const body=el('diff-body');body.replaceChildren();
      if(!result.total){
        const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=4;cell.textContent='结构一致。对象键顺序差异被忽略。';row.appendChild(cell);body.appendChild(row);
      }
      const frag=document.createDocumentFragment();
      for(const r of result.rows){
        const row=document.createElement('tr');row.className=r.type;
        [[labels[r.type],'kind'],[r.path||'（根）','path'],[snippet(display(r.before)),'val'],[snippet(display(r.after)),'val']].forEach(([label,cls])=>{
          const td=document.createElement('td');td.className=cls;td.textContent=label;row.appendChild(td);
        });
        frag.appendChild(row);
      }
      body.appendChild(frag);
      const status='共 '+result.total+' 条差异；展示 '+result.rows.length+' 条'+(result.truncated?'，已达到 500 条展示上限。':'。');
      text('json-status',status);
      text('json-output',[status,JSON.stringify(result.rows.map(r=>({type:r.type,path:r.path,before:r.before,after:r.after})),null,2)].join('\n'));
      setCopy('json-output',true);
    }catch(e){clearDiff('未生成差异。');text('json-status','请修正输入再比较。');error('json-error',e.message);}
  }
  controlGroup('json-form',jsonRun,jsonStale);
  el('json-format').addEventListener('click',()=>{
    error('json-error');
    try{const [a,b]=parsed();const as=JSON.stringify(a,null,2),bs=JSON.stringify(b,null,2);if(as.length>500000||bs.length>500000)throw new Error('格式化结果超过单侧 50 万字符上限。');setValue('json-before',as);setValue('json-after',bs);jsonRun();}
    catch(e){error('json-error',e.message);}
  });
  el('json-example').addEventListener('click',()=>{setValue('json-before',JSON.stringify(beforeSample,null,2));setValue('json-after',JSON.stringify(afterSample,null,2));jsonRun();});
  el('json-clear').addEventListener('click',()=>{setValue('json-before','');setValue('json-after','');jsonStale();el('json-before').focus();});
  // Render the examples immediately as an invitation to interact, without any external calls.
  pgRun();tokenRun();jsonRun();
})();
