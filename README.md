# Zasmia 小工具 / Utility Shelf

独立静态目录 `/tools/`。无外部依赖，无网络 API、浏览器持久存储、数据库连接或执行操作。页面仅加载同仓库资源及本地输入。

- **PG 权限生成器**：已存在角色、数据库和模式；生成 CONNECT、USAGE、历史表 SELECT 与多个实际创建者未来表默认权限。名称保持大小写，全部按 PostgreSQL 双引号标识符安全引用；拒绝空名称、控制字符、超过默认 63 UTF-8 字节的标识符及目标角色与建表者冲突。仅输出 SQL，不能保证既有权限没有写入，也不创建账号。执行前应在测试数据库审查实际创建角色、授权成员关系与归档 ACL。参考 [PostgreSQL ALTER DEFAULT PRIVILEGES](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html)。
- **Token 成本计算器**：非缓存/缓存输入/输出三个计费区间，用户输入价格（所选币种/百万 Token）和调用次数。示例价格纯演示；示例单次 ¥0.05、100 次 ¥5.00。不能直接套用于订阅额度、缓存写入或附加服务费。
- **JSON 结构比较**：兼容任意合法 JSON 顶级值，按 JSON Pointer 路径分类新增/删除/修改；对象键顺序忽略，数组按索引。每侧 50 万字符、深度 100；最多展示和复制 500 条，但统计全量。数字采用 JavaScript Number，超大数请改为字符串；重复键按 JSON.parse 行为处理。不会将用户输入注入 HTML。

## 目录

- `index.html` 页面，所有操作有可访问标签与错误提示
- `tools.css` 响应式布局与视觉
- `tools.js` 可复用纯函数、事件绑定和文本安全输出
- `tests.cjs` Node.js 纯函数与模拟 DOM 回归（无依赖）

## 开发检查

从此目录执行 `node tests.cjs`。检查 SQL 引号逃逸、多建表者、标识符边界，价格和次数校验，JSON 嵌套变化、转义路径、非法输入与截断；测试同时通过模拟 DOM 执行真实入口脚本，验证加载示例、清空、校验与格式化。

浏览器验收建议：PG 模式填入 report，实际创建角色填 app_owner 与 postgres；生成两条默认授权并复制。Token 载入示例后见单次 ¥0.05/批量 ¥5.00；调用次数改 10 后为 ¥0.50。JSON 默认示例应显示新增 2、删除 1、修改 1；修改 JSON 为非法文本时应明确提示。检查移动设备窄屏尤其是长路径、代码区域和表格横向滚动。

## Independent Static Site

- Source: `mb-bird/zasmia@30119c9` (`origin/design/zasmia-rooms-20261229:tools/`)
- Shared assets: `zasmia-shared@v1.0.0` in `public/shared/`
- Publish: GitHub Actions (`pages.yml`) via `workflow_dispatch` with a reviewed 40-char commit SHA.
