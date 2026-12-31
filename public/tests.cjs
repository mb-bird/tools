
const assert = require('node:assert/strict');
const core = require('./tools.js');
const pg=(over={})=>core.buildGrant({role:'report_reader',database:'appdb',schema:'report',creators:'app_owner\npostgres',...over});
let sql=pg();
assert.match(sql,/GRANT CONNECT ON DATABASE "appdb" TO "report_reader"/);
assert.match(sql,/GRANT USAGE ON SCHEMA "report" TO "report_reader"/);
assert.match(sql,/GRANT SELECT ON ALL TABLES IN SCHEMA "report" TO "report_reader"/);
assert.equal((sql.match(/ALTER DEFAULT PRIVILEGES/g)||[]).length,2);
assert.match(pg({role:'a"; DROP ROLE x; --'}),/"a""; DROP ROLE x; --"/);
assert.match(pg({database:'My DB',schema:'业务'}),/"My DB"/);
assert.match(pg({database:'My DB',schema:'业务'}),/"业务"/);
assert.equal((pg({creators:'x\r\nx\n\nx'}).match(/ALTER DEFAULT PRIVILEGES/g)||[]).length,1);
assert.throws(()=>pg({creators:'report_reader'}),/只读角色/);
assert.throws(()=>pg({creators:'\n'}),/至少一个/);
assert.throws(()=>pg({role:'a\nb'}),/控制字符/);
assert.throws(()=>pg({schema:'中'.repeat(22)}),/63 字节/);
assert.throws(()=>pg({role:'\ud800'}),/Unicode/);
assert.throws(()=>pg({database:'  '}),/不能为空/);
let e = core.estimate({currency:'CNY',input:'10000',cached:'50000',output:'2000',inputPrice:'2',cachedPrice:'.2',outputPrice:'10',runs:'100'});
assert.equal(e.total,5);assert.equal(e.single,.05);assert.equal(e.a,.02);assert.equal(e.b,.010000000000000002);assert.equal(e.c,.02);
const r={currency:'USD',input:0,cached:0,output:0,inputPrice:0,cachedPrice:0,outputPrice:0,runs:1};
assert.equal(core.estimate(r).total,0);
for(const [k,v] of [['input','-1'],['cached','1.2'],['output','9007199254740992'],['inputPrice',''],['cachedPrice','Infinity'],['outputPrice','-2'],['runs','0'],['currency','GBP']]) assert.throws(()=>core.estimate({...r,[k]:v}));
const parse=s=>core.parseJson(s,'测试');
assert.throws(()=>parse('{a:1}'),/有效 JSON/);
assert.throws(()=>parse('['.repeat(102)+'0'+']'.repeat(102)),/100 层/);
assert.throws(()=>parse('1e500'),/范围/);
assert.throws(()=>parse(' '.repeat(500001)+'1'),/50 万/);
assert.equal(core.diff(parse('{"a":1,"b":2}'),parse('{"b":2,"a":1}')).total,0);
let diff=core.diff(parse('{"service":"agent","limits":{"timeout":20,"retries":2},"tags":["dev"],"enabled":true}'),parse('{"service":"agent","limits":{"timeout":30,"retryDelay":500},"tags":["dev","metrics"],"enabled":true}'));
assert.deepEqual(diff.counts,{added:2,removed:1,changed:1});assert.equal(diff.total,4);
assert.deepEqual(diff.rows.map(x=>[x.type,x.path]),[['removed','/limits/retries'],['added','/limits/retryDelay'],['changed','/limits/timeout'],['added','/tags/1']]);
assert.equal(core.diff(parse('{"a/b~c":1}'),parse('{"a/b~c":2}')).rows[0].path,'/a~1b~0c');
assert.equal(core.diff(parse('{"__proto__":1}'),parse('{"__proto__":2}')).rows[0].path,'/__proto__');
assert.deepEqual(core.diff(parse('null'),parse('{}')).counts,{added:0,removed:0,changed:1});
assert.equal(core.diff([],Array.from({length:700},(_,i)=>i)).total,700);
assert.equal(core.diff([],Array.from({length:700},(_,i)=>i)).rows.length,500);
assert.equal(core.diff([],Array.from({length:700},(_,i)=>i)).truncated,true);
console.log('All core assertions passed.');

const fs = require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
assert.equal(new Set(ids).size,ids.length,'Unique HTML IDs');
class Node {
  constructor(id='',val=''){this.id=id;this.value=val;this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.events={};this.style={};}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  emit(type){for(const fn of this.events[type]||[])fn({preventDefault(){}});}
  replaceChildren(...nodes){this.children=nodes;}
  appendChild(node){if(node.fragment)this.children.push(...node.children);else this.children.push(node);return node;}
  setAttribute(){}
  focus(){this.focused=true;}
}
const nodes=new Map(ids.map(id=>[id,new Node(id)]));
const vals={'pg-role':'report_reader','pg-db':'appdb','pg-schema':'report','pg-creators':'app_owner\npostgres',currency:'CNY',ti:'10000',tc:'50000',to:'2000',pi:'2',pc:'0.2',po:'10',runs:'100',
'json-before':'{"service":"agent","limits":{"timeout":20,"retries":2},"tags":["dev"],"enabled":true}',
'json-after':'{"service":"agent","limits":{"timeout":30,"retryDelay":500},"tags":["dev","metrics"],"enabled":true}'};
for(const [id,val] of Object.entries(vals)) nodes.get(id).value=val;
const buttons=[...html.matchAll(/\bdata-copy="([^"]+)"/g)].map(x=>{const n=new Node();n.dataset={copy:x[1]};return n;});
const get=id=>{const n=nodes.get(id);assert.ok(n,'DOM ID missing: '+id);return n;};
const mockDocument={
getElementById:get,
querySelector:s=>{const m=s.match(/^\[data-copy="([^"]+)"\]$/);return buttons.find(b=>b.dataset.copy===m[1]);},
querySelectorAll:s=>buttons,
createElement:tag=>new Node(tag),
createDocumentFragment:()=>Object.assign(new Node(),{fragment:true})
};
const sandbox={document:mockDocument,TextEncoder,console,Error,Symbol,Set,Array,Object,JSON,Number,String,Math,setTimeout:()=>{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'tools.js'),'utf8'),sandbox);
assert.match(get('pg-output').textContent,/GRANT CONNECT/);
assert.equal(get('cost-total').textContent,'¥5.00');
assert.equal(get('diff-added').textContent,'2');
assert.equal(get('diff-removed').textContent,'1');
assert.equal(get('diff-changed').textContent,'1');
assert.equal(get('diff-body').children.length,4);
get('pg-role').value='';get('pg-form').emit('input');assert.equal(buttons[0].disabled,true);
get('pg-form').emit('submit');assert.equal(get('pg-error').hidden,false);assert.match(get('pg-error').textContent,/不能为空/);
get('pg-example').emit('click');assert.equal(get('pg-error').hidden,true);assert.equal(buttons[0].disabled,false);
get('pg-clear').emit('click');assert.equal(get('pg-role').value,'');assert.equal(buttons[0].disabled,true);
get('pg-example').emit('click');assert.match(get('pg-output').textContent,/report_reader/);
get('runs').value='0';get('token-form').emit('input');get('token-form').emit('submit');assert.equal(get('token-error').hidden,false);assert.equal(buttons[1].disabled,true);
get('token-example').emit('click');assert.equal(get('cost-total').textContent,'¥5.00');assert.equal(buttons[1].disabled,false);
get('json-before').value='no';get('json-form').emit('input');get('json-form').emit('submit');assert.equal(get('json-error').hidden,false);assert.equal(buttons[2].disabled,true);
get('json-example').emit('click');assert.equal(get('diff-body').children.length,4);assert.equal(buttons[2].disabled,false);
get('json-format').emit('click');assert.match(get('json-before').value,/\n  "/);
get('json-clear').emit('click');assert.equal(get('json-before').value,'');assert.equal(buttons[2].disabled,true);
get('json-before').value='{"x":"<img src=x onerror=alert(1)>"}';get('json-after').value='{}';get('json-form').emit('submit');assert.equal(get('diff-body').children[0].children[2].textContent,'"<img src=x onerror=alert(1)>"');
console.log('DOM smoke tests passed: actual entry script, examples, format, clear, validation and text-only values.');
