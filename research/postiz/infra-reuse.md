# Infra Reuse 调研：在 DSH 上新建"页面应用 + 持久化 + 后台投递 + 多语言多主题 UI"插件家族有哪些现成轮子

调研范围：`C:\Users\imeep\Documents\cursour`（monorepo "veren"，`packages\` 自建轮子、`plugins\` 现成插件范例）+ `deepseek\deepseek-harness`（DSH 官方源码，只读参照）。全部只读，未改任何文件。

---

## 0. 一图结论（轮子矩阵）

| 需求 | 现成轮子 | 现成范例插件 |
| --- | --- | --- |
| 页面应用（/apps/\<app\> + 页面 + 页面作用域工具） | `@veren/app-registry` / `@veren/page-registry` / `@veren/task-center` / `@veren/prompt-page` / 组合包 `@veren/app-host-bundle` | `plugins\task-workbench`（官方推荐模板）、`notebook-app`、`zhihu-ops` |
| 持久化键值数据 | `@deepseek-ai/dsh-storage-domain`（官方，`defineDomain`/`domainTable`） | `zhihu-ops`、`task-center`、`notebook` |
| 持久化关系数据/SQL | `@veren/orm`（TypeORM 方言核，SQLite/MySQL/PG/D1） | `plugins\auth`、`plugins\forum` |
| 续存后台投递/重试队列 | `@veren/effects`（持久副作用队列核） | `plugins\task-center`（service-pump） |
| 定时任务（人可见的"几点几回"） | `@deepseek-ai/dsh-schedule`（宿主 `ctx.schedule`，投递给会话） | 官方 `tool-schedule` |
| 定时任务（插件内部后台作业） | 自建 `setInterval` tick + 幂等账本（无官方函数级 API） | `zhihu-ops\src\schedule\runner.ts` |
| Web 页面 UI（React，多语言多主题） | `@deepseek-ai/dsh-client-ui-slots` / `-renderer` / `-locale` / `-ui-theme` 等 | `notebook-ui`、`im/ui`、`forum-ui`、`mail/ui` |
| Web GUI ↔ 宿主通信 | ① Typert Remote 命名空间（`ctx.remote.$mount`）；② HTTP（`ctx.webServer.register`） | ① `notebook`+`notebook-ui`；② `forum`+`forum-ui`、`cms-bridge` |
| HTTP API | `@deepseek-ai/dsh-host-webserver` 的 `ctx.webServer.register` | `plugins\forum`（http-mount）、`plugins\crawler`、`plugins\cms-bridge` |
| 任务树/派发作业 | `@veren/task-center`（`ctx.taskCenter`） | `task-workbench` 的发布/接取 |

---

## 1. 持久化三件套(package\@veren 侧)

> 注：仓库路径是 `packages\orm`、`packages\effects`、`packages\kysely-dsh-dialect`（package.json 里才是 `@veren/*` 名），没有 `packages\@veren\` 目录。

### 1.1 `@veren/orm`（packages/orm）

- 定位：自研 TypeORM 风格 ORM（metadata/decorators、EntitySchema、参数化 query builder、级联持久化、schema sync、versioned migrations），核心无 Node 内置依赖，方言经 `@veren/orm/driver/<type>` 注册（sqlite/postgres/mysql/d1）。**核心不依赖 cordis；cordis 面唯一存在于子路径 `@veren/orm/cordis`**。
- 插件消费方式两条：
  1. 直接 `new DataSource`(auth 的写法)；
  2. `@veren/orm/cordis` 注册 `ctx.verenOrm` 服务（forum-bundle 的写法， DataSource 配置走 patch 行）。
- 关键签名（`packages\orm\src\adapters\cordis.ts`）：

```ts
export const name = 'verenOrm'                 // ctx.verenOrm
export class OrmService extends Service {
  get manager(): EntityManager                 // 全局管理器
  getRepository<E>(target: EntityTarget<E>): Repository<E>
  transaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T>
}
export const apply = async (ctx, config): Promise<(() => Promise<void>)> => {
  await ensureDialect(config)                   // 由 options.type 惰性 import 方言
  const source = resolveDataSource(config)
  new OrmService(ctx, source)                   // 数据源生命周期挂本 fiber，卸载时 destroy()
}
```

- 直接用法范例（`plugins\auth\src\database.ts:44`——sqlite、启动即 schema sync）：

```ts
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
const dataSource = new DataSource({
  type: 'sqlite',
  filename: file,                       // 默认 <DSH_HOME>/storages/web_login_gate/auth.db
  entities: createAuthEntities(TABLES),
  synchronize: true,                    // 启动期同步 schema，全新 home 立即可用
})
await dataSource.initialize()
```

- 谁在用：`plugins\auth`（直接 DataSource）、`plugins\forum`（16 个 forum-* 领域包全走 `DataSource`/`EntityManager`，组合包插一行 `@veren/orm/cordis`）。

### 1.2 `@veren/kysely-dsh-dialect`(package.json version 2.2.1)

- 用途：让 **Kysely**（及 Better Auth 这类建立在 Kysely 之上的框架）直接读写 **DSH storage domain 的 KvTable**（把 Kysely 查询编译成对域表的指令）。注意：它对域是**只读+简单指令级的**，"真正 SQL 库就用官方 Kysely dialect"。
- 消费方式（`packages\kysely-dsh-dialect\src\index.ts:30`）：

```ts
export function openDomainKysely(domain: DshDomainLike, tables: readonly string[]) {
  return createDomainKysely(domain, tables)   // 返回 Kysely 实例；domain.close() 所有权在调用方
}
```

- 现状：`plugins\auth` 的锁定文件里还留有旧引用（auth 已 migrate 到 `@veren/orm`，当前 package.json 只依赖 orm），所以选新插件时它是"Better Auth 兼容层"轮子——只有确实要接 Better Auth/Kysely 才用；普通业务直接用 storage domain 或 orm。

### 1.3 `@veren/effects`(package.json version 0.1.0)——后台投递作业核心

- 定位：**持久化副作用队列**。语义移植自官方 dsh-superagent `src/app/effects.ts`（MIT，只读参照）。"先落库、再执行；跨重启不失"。
- **不依赖 @veren/orm、不 import 任何 DSH 代码**（`packages\effects\package.json` 只有 devDep `@deepseek-ai/dsh-storage-domain` 用于类型校验）；靠结构匹配（structural subset）绑定介质。
- 公开 API 全集（`packages\effects\src\index.ts`）：

```ts
export { Effects, Later } from './core'
export { MemoryEffectStorage, kvEffectStorage, effectRowKey }
export { FAILURES_BEFORE_ERROR, brokenSnapshot, waitingSnapshot }
// 类型：EffectsOptions / DispatchContext / RegisteredHandler / Task
//      EffectHealthSink / EffectHealthSnapshot / EffectPayloadMap / EffectRow
//      EffectStorage / HandlerOptions / EffectKvTable
```

- 方法签名（`packages\effects\src\core.ts`）：

```ts
static async open<PP>(storage: EffectStorage, options?: EffectsOptions): Promise<Effects<PP>>
enqueue<K>(kind: K, key: string, payload: P[K]): Promise<void>   // 事务内(upsert + kind+key 合并覆盖)
handle<K>(kind: K, run: (payload, key) => Promise<void>, options?: HandlerOptions): void // 每 kind 恰一个 handler,重复注册 fail loud
pending(kind: string, key?: string): boolean
cancel(kind: string, key: string): Promise<void>
start(): void                                        // 开始派发
kick(): void                                         // 请求一轮派发(下一个 microtask,幂等)
idle(kind?: string): Promise<void>                   // 等到没有效果在跑
drain(): Promise<void>                               // 停机:不再启动新的,等待在跑;等待行留存储
```

- `HandlerOptions`（`src\rows.ts:90`）：`limit?: () => number`（并发数，0 持住整类）、`retry?: [initialMs, maxMs]`（默认 `[2000, 60_000]` 指数退避）、`ordered?: boolean`（一次跑一条，失败阻塞同 kind 后续）、`quiet?: boolean`（不报健康 error）。
- `Later` 语义（`src\later.ts:20`）：handler 抛出 `Later extends Error` = 暂缓到 `retry[0]` 后重跑，**不计失败**；其余失败按 `min(max, initial × 2^attempts)` 退避并写回 `error`（`src\dispatch.ts:143-149`）。
- 行契约（`src\rows.ts:29`）：`{ kind, key, value(JSON), seq, generation, attempts, due, error }`；介质键是 `kind + NUL + key`（`effectRowKey`），每 `kind+key` 至多一行。
- 健康度（`src\health.ts`）：同一行连续失败 **3 次**（`FAILURES_BEFORE_ERROR = 3`）该 kind 报 `error`；快照 `{ state: 'ready'|'error', detail, at }` 交给 `EffectHealthSink { set(kind, snapshot): void }`；队列机构自身失败（dispatch 抛错、后端错）也挂在 kind 名下直到成功过一次。
- **存储端口**（`src\rows.ts:73`，任何后端只需实现这 4 个原语）：

```ts
interface EffectStorage {
  load(): Promise<readonly EffectRow[]>              // 起 once,恢复
  list(kind?: string): readonly EffectRow[]          // 同步内存快照
  put(row: EffectRow): Promise<void>
  delete(kind: string, key: string): Promise<boolean>
}
```

- KV 后端绑定（`src\kv.ts:35`）：`EffectKvTable` 是 `@deepseek-ai/dsh-storage-domain` 的 `KvTable<string, EffectRow>` 的结构子集；**插件侧只需 `kvEffectStorage(domain.table('effects'))`**。
- 是否依赖 orm？**不依赖。** 全包零 import `@veren/orm`；与 orm 是两条并列路线：键值型持久化 → storage-domain + effects；关系型 → orm。effects 的"事务内入列"是**调用方写链/域写链负责原子性**：`enqueue` 只持久化行，行落盘前不派发（README 语义表逐条列了 8 条契约——合并覆盖、Later、退避、ordered、并发、健康、停机、重启）。
- 谁在用effects？**只有 `plugins\task-center`**（grep 全仓 `Effects\.open|kvEffectStorage` 独中）。核心消费片段（`plugins\task-center\src\service-pump.ts:93-138`）：

```ts
const effects = await Effects.open<{ deliver: { taskId: string } }>(
  kvEffectStorage(domain.table('effects')),   // domain = ctx.storageDomain.open(taskCenterEffectsDomain)
  { health: pumpHealthSink(ops) },
)
effects.handle(DELIVER_KIND, (payload, deliveryId) => deliverAttempt(ops, deliveryId, payload.taskId),
  { retry: [2000, 60_000] })
await effects.enqueue(DELIVER_KIND, deliveryId, { taskId })   // 泵行 = 每 pending 一条
effects.start() / drain() / kick()（节拍 PUMP_TICK_MS = 2000，服务侧 setInterval 驱动）
```

---

## 2. 插件空壳结构范例

### 2.1 `plugins\task-workbench`（AGENTS.md 点名的参考模板）

目录（只列关键）：

```
task-workbench\
  package.json            # engines.dsh + peer/dev 双份、files: dist
  src\
    app.ts                # APP_ID + APP_DEFINITION（应用目录身份）
    index.ts              # 插件入口 name/config/inject/apply
    pages.tsx             # bindWorkbenchRuntime 装配期槽位
    page-list.tsx page-detail.tsx page-publish.tsx   # 三个 PageFC + 各自 Meta
    tools.ts tools-page.ts tools-drive.ts tools-queue.ts  # 工具矩阵
    actions.ts actions-queue.ts channel.ts consent.ts strategy.ts store.ts types.ts
  tests\                  # acceptance-*.spec / helpers\composition.ts(真实 Loader 装配)
```

`package.json` 关键字段（`plugins\task-workbench\package.json`）：

```json
"engines": { "dsh": ">=0.2.1-rc.2 <0.3.0" },
"files": ["dist", "README.md", "README.cn.md"],
"peerDependencies": { "@deepseek-ai/cordis": "^4.0.5", "@deepseek-ai/dsh-*": ">=0.2.1-rc.2 <0.3.0",
  "@veren/app-registry": "workspace:^", "@veren/task-center": "workspace:^", ... },
"devDependencies": { /* 同名单,精确版本 0.2.1-rc.2, 仅 typecheck/test 用 */ }
```

铁律（AGENTS.md）：`dependencies` 里出现 cordis/dsh-* 会装出第二份实例（门禁 `pnpm check:plugins`）。schemastery 定义 config、`Plugin.Function` 形态（禁 default export）。

`src\index.ts` 的注册写照（G13: 依赖全显式 inject + 单一effect收线 + 失败逆序回滚）：

```ts
export const inject = ['apps', 'pageRegistry', 'taskCenter']
export const apply = (ctx, config) => { /* build deps */ wireApp(ctx, config, deps) }

function wireApp(ctx, config, deps) {
  ctx.effect(() => {
    const done: Array<() => void> = []
    try {
      done.push(ctx.apps.register(APP_DEFINITION, ctx))          // 1) 应用定义,绑本 fiber
      const tools = createAppTools({...}).map((t) => ({ ...t, name: `task_workbench__${t.name}` }))
      bindWorkbenchRuntime({ store, tools, catalog: () => ctx.apps.catalog(), ... })  // 2.5) 页面槽位
      const pages = ctx.apps.pages(APP_ID, ctx)                  // 3) 单入口页面注册
      done.push(pages.register(ListPage, ListMeta))
      done.push(pages.register(DetailPage, DetailMeta))
      done.push(pages.register(PublishPage, PublishMeta))
    } catch (e) { for (const d of done.reverse()) d(); throw e }   // 失败逆序回滚
    return () => undefined
  }, 'task-workbench:app')
}
```

应用定义与页面 Meta 形态（`app.ts` + `page-list.tsx:120`）：

```ts
export const APP_DEFINITION: ApplicationDefinition = {
  id: 'task-workbench' as AppId,
  entry: 'list' as PageKey,             // entry 是应用内页面键,不是 URL
  toolPrefix: 'task_workbench',
  requires: ['tasks:send' as AppCapability],
}
export const ListMeta: ComponentPageMeta = {
  url: '/apps/task-workbench/list', description: '...',
  writes: true,                          // 如实声明写意图
  unattended: { serves: '..', level: 'L1', evidence: '..', escape: '..' },  // 无人值守契约
  instructions: '随 PAGE 块附给模型的本页说明',
}
```

页面工具挂在**唯一一次渲染**里（`page-list.tsx:31`，组件体即页面会话的真实 Agent 上下文）：

```ts
function registerPageTools(agent: Agent): void {
  for (const localName of ['list_tasks', 'take_task', ...]) agent.ctx.tools.register(toolOf(localName))
}
```

### 2.2 `notebook` 家族（领域包 + app 包 + ui 包 + bundle 四层分工）

```
@veren/notebook           纯领域服务(TypertRemoteService, storage-domain 建模, 导出 tool builders)
@veren/notebook-app       应用装配层(ctx.apps.register + pages() + 收编 builders 成 notebook__* 工具)
@veren/notebook-ui        Web UI 包(esbuild → lib/client.js, dsh.client 声明, slots/remote/locale)
@veren/notebook-bundle    组合包(零代码, cordis.patch.yml, 依赖 app-host-bundle)
```

- `notebook-app\src\app.ts` 把工具定义放在领域包里、由 app 层装配（"工具定义在包里由 app 装配"的直接代码）：

```ts
export function createAppTools(ctx, port: () => NotebookToolsPort): ToolDefinition[] {
  return [
    buildNotebookListDefinition(ctx, port), buildNotebookFindDefinition(ctx, port), /* 12 个 builders */
  ].map((tool) => ({ ...tool, name: `notebook__${tool.name}` }))
}
function registerAppSteps(ctx, port) {
  done.push(apps.register(APP_DEFINITION, ctx))
  const tools = createAppTools(ctx, port)
  bindPageServices(ctx, port, tools)          // 绑定页面模块槽位(装配期)
  const pages = apps.pages(APP_ID, ctx)
  done.push(pages.register(ListPage, ListMeta)); done.push(pages.register(NotePage, NoteMeta))
}
export function registerNotebookApp(ctx, port) { ctx.effect(() => registerAppSteps(ctx, port), 'notebook:app()') }
```

- `notebook-bundle\cordis.patch.yml`（patch 行写法：`- insert` 下 `{ id, name }`，行序排依赖顺序；成员可带 `config` 块）：

```yaml
- insert:
    - id: notebook          # 行 id 必与 patch 想覆盖/引用一致
      name: '@veren/notebook'
    - id: notebook-app
      name: '@veren/notebook-app'
    - id: notebook-ui
      name: '@veren/notebook-ui'
```

```yaml
# app-host-bundle\cordis.patch.yml —— 应用框架行只由组合包插,成员包绝不自带 dsh.bundle.patch
- insert:
    - id: app-registry; name: '@veren/app-registry'
    - id: page-registry; name: '@veren/page-registry'
    - id: task-center;   name: '@veren/task-center'
    - id: app-host;      name: '@veren/app-host'
    - id: app-host-ui;   name: '@veren/app-host-ui'
```

```yaml
# plugins\auth\cordis.patch.yml —— 行还支持内联 config
- insert:
    - id: web-login-gate
      name: '@veren/web-login-gate'
      config: { sessionDays: 7, admin: { email: ..., password: ... } }
```

组合包 `package.json` 的唯一 dsh.face 声明（`notebook-bundle`）：

```json
"dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
"dependencies": { "@veren/app-host-bundle": "workspace:^", "@veren/notebook": "workspace:^", ... },
"files": ["cordis.patch.yml", "README.md", "README.cn.md", "icon.svg", "locale/*.json"]
```

### 2.3 `plugins\zhihu-ops`（单仓应用 + 每日计划 + storage 收日快照 + LLM 报告投递收件箱）

```
src\app.ts config.ts credential.ts deliver.ts index.ts runtime.ts tools.ts
src\pages.tsx page-overview.tsx page-contents.tsx page-content-detail.tsx page-reports.tsx
src\collect\{day,metrics,pull}.ts   src\report\{facts,generate}.ts   src\schedule\runner.ts
src\store\{schema,rows,store}.ts    locale\{zh,en}.json
```

与其`notebook`四层拆开不同，它**单装一聚合**（app+tools+pages+schedule+store 一个包，version 2.3.0），inject 声明 7 个宿主服务：`['apps','pageRegistry','storageDomain','credentials','llm','agentDefaultModel','taskCenter']`。同一 `ctx.apps.pages(APP_ID, ctx).register(...)` 四页注册（`index.ts:206-211`）。

---

## 3. storage domain（`@deepseek-ai/dsh-storage-domain`）落数据写法

zhihu-ops 的"声明域 + 建表"（`plugins\zhihu-ops\src\store\schema.ts:37`，zod schema 逐表声明）：

```ts
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
export const zhihuOpsDomain = defineDomain({
  name: 'zhihu_ops',
  version: 1,                           // 加可选字段/读空表可不 bump;破坏性必须 bump
  tables: {
    pull_runs:          domainTable<string, PullRunRow>(pullRunSchema),
    account_stats_daily: domainTable<string, AccountStatsRow>(accountStatsSchema),
    contents:           domainTable<string, ContentRow>(contentSchema),
    comments:           domainTable<string, CommentRow>(commentSchema),
    reports:            domainTable<string, ReportRow>(reportSchema),
    /* ...共 8 张 */
  },
})
```

打开与读写（`store\store.ts:78`，上域句柄 → `table(name).put/get/entries/delete`）：

```ts
this.domain = await ctx.storageDomain.open(zhihuOpsDomain)     // 同名旧句柄先 close
await this.opened().table('pull_runs').put(row.day, row)       // 键形状定死→"按天 upsert 天然幂等"
for (const [, row] of this.opened().table('reports').entries()) {} // 全表扫描排序在内存做
```

- 卸载关域走 fiber effect（`index.ts:94`）：`ctx.effect(() => () => storage.close(), 'zhihu-ops:storage')` —— 注意 effect 体**立刻**执行、返回的才是 disposer。
- 另一个范例（`plugins\task-center\src\service-pump.ts:61`）：效果行独立成域 `task_center_effects`，`domainTable<string, EffectRow>(effectRowSchema)`，不动 `task_center` 域的版本线（"一张表一个写者"）。
- storage domain 还能拿来存"页面实例行"（`app-pages` 域，task-workbench 验收点 5：`/apps/...` 每开一次一-live 行）。

---

## 4. UI 层（`*-ui` 包）

### 4.1 客户端插件骨架（`plugins\notebook-ui`）

```
notebook-ui\
  package.json       # dsh.client 声明 + ./client export
  scripts\bundle.mjs scripts\typecheck.mjs   # esbuild 出 lib/client.js
  src\index.ts       # 入口(服务端面挂 Remote 客户端面挂 slots)
  src\client\index.tsx      # slots.inject('main'/'sidebar.panellist', ...) + locale.register + styles
  src\client\remote.ts      # 手工 createTypertRemoteInfo 建 notebook Remote contribution
  src\client\locales.ts     # NotebookKey union + zh/en Record 双语词典
  ...panel/canvas/source...
```

`package.json` 的客户端接线（`notebook-ui`）：

```json
"exports": { ".": "./dist/index.js", ".\/client": { "default": "./lib/client.js" }, ... },
"files": ["dist/*.js", "lib/client.js", "locale/*.json", ...],
"dsh": { "client": { "platform": "web",
  "inject": ["@deepseek-ai/dsh-api-remotes", "@deepseek-ai/dsh-client-locale",
             "@deepseek-ai/dsh-client-ui-layout", "@deepseek-ai/dsh-client-ui-renderer",
             "@deepseek-ai/dsh-client-ui-sidebar", "@deepseek-ai/dsh-client-ui-slots"] } }
```

客户端代码 triple（`notebook-ui\src\client\index.tsx:40-64`，类型-only 拉声明合并、服务级 inject）：

```tsx
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { notebook: NotebookKey } }
declare module '@deepseek-ai/dsh-typert-protocol' { interface TypertRemoteNamespaceMap { notebook: NotebookRemoteApi } }
export const inject = ['slots', 'locale', 'remote']
```

槽位注册（同文件 101-115 行——AGENTS.md 铁律一/二的样例）：

```tsx
ctx.slots.inject('main', () => ctx.slots.register({
  name: 'main', key: PANEL_ID, locale: NS,
  inject: (): NotebookPanelInjected => panelInjected(api, notebook),   // 只回普通数据+回调
}, NotebookPanel))
ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
  name: 'sidebar.panellist', id: PANEL_ID, order: 21, locale: NS, label: () => t('panel'),
}, NotebookPanelIcon))
```

多语言（`index.tsx:127` + `locales.ts:17-32`）：

```ts
ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'notebook-ui:dictionaries')  // NS = 'notebook'
export type NotebookKey = 'panel' | 'owner' | 'newNote' | ...     // 闭集 union → 漏译编译错
export const zh: Record<NotebookKey, string> = { panel: '记事本', ... }
const t = ctx.locale.bind(NS)
```

多主题 token（`panel.css:1-16`，全部别名 token，被门禁 `check:theme-tokens` 把守）：

```css
.notebook-page {
  --nb-canvas: var(--dsw-alias-bg-module-platform);
  --nb-text: var(--dsw-alias-label-primary);
  --nb-accent: var(--dsw-alias-state-business-primary);
  --nb-danger: var(--dsw-alias-state-error-primary);
  font-family: var(--dsw-font-family);
}
```

可复用组件库在 **DSH 官方检出** `deepseek\deepseek-harness\packages\client\` 下（不在本仓 `packages\components`，后者只有 PROMPT.md）：`ui-primitives` 有 Button/Checkbox/Input/Switch/Modal/Menu/MenuRow/Toast/Tooltip/HoverCard/Tag/Pill/SegmentedControl/SegmentedTabs/DisclosureRow/JsonTree/DiffBlock/CodeCard/ImagePreview/ImageLightbox/StateDot/ShortcutKeys/UserMessageBubble/ConfigField/InlineEditor/AnimatedRows/TextShimmer/ConnectionIndicator/RiskConfirmation…（每组件一对 `.tsx`+`.module.css`）；更高层槽位包: `ui-layout`/`ui-sidebar`/`ui-chat`/`ui-renderer`/`ui-slots`/`ui-theme`/`ui-locale`(client group `locale`)。跨包共享：本仓插件用 devDep `@deepseek-ai/dsh-client-ui-primitives: 0.2.1-rc.2` 直接引。

### 4.2 Remote 命名空间（页面 ↔ 宿主的 Web GUI 通道）

- 宿主侧：`notebook\src\index.ts:118` `class NotebookService extends TypertRemoteService`，`super(ctx, 'notebook', { namespace: 'notebook' })`，各方法 `@Remote('owners')` 等；`inject:  ['storageDomain','agentPresets','tools']`。
- 客户端侧（包在 Harness 检出仓外所以手工构——`notebook-ui\src\client\remote.ts:213`）：

```ts
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
export const notebookRemote = createTypertRemoteInfo({
  package: '@veren/notebook',
  methods: {
    'notebook/owners': { service: 'notebook', invocation: { kind: 'direct' },
      parameters: [parameter('request', 'notebook:owners:request', () => OWNERS_REQUEST)],
      result: codec('notebook:owners:result', () => z.array(OWNER_SCHEMA)) },
    ...
  } as Record<string, never>,                     // schema 全 loosObject: 宿主加字段客户端别炸
}, z)
```

- 挂载与注入（`src\client\index.tsx:118-147`）：

```ts
export async function apply(ctx) {
  const unmount = await ctx.remote.$mount(notebookRemote)
  const panel = ctx.plugin(PanelPlugin)      // 内层插件 inject: ['remote.notebook'] 等命名空间就绪
  await panel
  return async () => { await panel.dispose(); await unmount() }   // 逆序
}
```

- 页面组件拿到的 inject face（`remote.ts:86` `NotebookPanelInjected`）= `hooks: { notebook: HostObservable<Snapshot> }` + 每个写操作普object+回调——正是 AGENTS.md 第 7/9/10 条铁律的样子。

### 4.3 HTTP 通道的 UI(Remote 以外的第二条路)

`forum-ui` 通过 `fetch` 打 `/forum/api/*`（fetch 约定见 §7.2 的 check:fetch-status）。

---

## 5. 定时/后台任务：三条路

### 5.1 DSH 官方 schedule（人的"几点几回"——投给会话）

- 包：`deepseek\deepseek-harness\packages\schedule\schedule`（= `@deepseek-ai/dsh-schedule`，宿主常驻）+ `tool-schedule`（Agent 工具面 `schedule_create` 等）。
- 服务：`class ScheduleService extends TypertRemoteService`（`src\index.ts:223`），就绪经 `ctx.storageDomain.open(scheduleDomain)`，持久表 `tasks`，runtime 在下一次到期投递；rule kinds：`after`/`at`/`every`/`daily`/`weekly`/`cron`/`rrule`。
- 方法签名（管理面 Host-wide）：`create(request, actorSessionId?, signal?)` / `edit(request, actorSessionId?, signal?)` / `active=list(request?)` / `view(request)` / `run(request)` / `history(request)` / `deleteInactive()` / `deliveryLimits()`; targets: `session`（已有会话）/ `new_once`（预订会话）/ `new`（每次新建）/ `this_session` 等。
- **要点**：投递的是"prompt 送到某个 Session"（本工具箱里 schedule_create 同族），**不是插件回调**。插件的"每天自动跑一段函数"用它只能间接（定时给一个会话发 prompt，让模型过工具救人）。

### 5.2 插件内部后台作业：自研 setInterval tick + 幂等账本（现成范例 zhihu-ops）

`plugins\zhihu-ops\src\schedule\runner.ts:64-121`：

```ts
start(): void {
  if (this.timer !== undefined) return
  this.timer = this.host.effect(() => {            // 计时器挂在 fiber 上,卸载自动清
    const handle = globalThis.setInterval(() => { void this.tick() }, this.options.tickMs)  // 5min
    return () => { globalThis.clearInterval(handle) }
  }, 'zhihu-ops:pull-schedule')
}
isDue(): boolean {  // 本地 HH:mm 过点 且 今天 un-pulled(幂等账本:pulledOn(day)=storage 里有那条)
  ... return !this.faces.pulledOn(dayKey(now))
}
async tick() { if (this.ticking || !this.isDue()) return; this.ticking = true; ... }
```

结论：本仓所有插件的服务端后台都是"setInterval + 持久账本 + fiber effect 清理"，没有官方函数级 scheduler/cron 内核。

### 5.3 持久延迟唤醒/重试：`@veren/effects` 的 `Later` + 周期性 kick

- effects 核**从不设定时器**；时间驱动的重试需要宿主周期性 `effects.kick()`（task-center 每轮 2s，`PUMP_TICK_MS = 2000`，对应官方 Passes 的巡回节拍；zhihu-ops 5 分钟 tick）。
- 挂钟延迟（"5 分钟后再来"）= handler 抛 `Later`，行寫回 `due = now() + retry[0]`，下一次 kick 时才到 due 则可跑。
- 取"每次宿主启动自动工作"用 `plugins\startup-autostart`（DSH 启动项）——README 明确"按钟点的归 @deepseek-ai/dsh-schedule，启动即做的归 startup_autostart"。

---

## 6. task-center 服务面（send / 任务树）

任务树（`parentId` 不可变 + `ancestorIds` 前缀查询 + subtree 级联/互斥/深度宽度上限 32 kids/200 节点/深度8——由 `task/subtree-limit` 拒绝）Typed contract（`plugins\task-center\src\types.ts:131`）：

```ts
interface TaskCenterContract {
  send(draft: TaskDraft): Promise<TaskRecord>                  // 由注册 app 调,dueAt/expiresAt/idempotencyKey
  addSubtask(parentId: TaskId, draft: TaskDraft,
    opts?: { claimantSessionId?: string }): Promise<TaskRecord> // 第 1 阶段唯一拆分入口,只新建不改挂
  list(query: TaskQuery): Promise<readonly TaskRecord[]>       // appId/status/claimedBySession 过滤
  get(id: TaskId): Promise<TaskRecord | undefined>
  take(id: TaskId, claim: { sessionId?, actor, leaseUntil }): Promise<TaskRecord>  // CAS on revision
  release(id: TaskId, reason: string): Promise<TaskRecord>     // 放回 open
  complete(id: TaskId, result: TaskResult): Promise<TaskRecord>  // 幂等,alreadyCompleted
  fail(id: TaskId, failure: { code, message }): Promise<TaskRecord>
  cancel(id: TaskId, reason: string): Promise<TaskRecord>
}
status: 'open'|'taken'|'done'|'failed'|'expired'|'cancelled'|'orphaned'
delivery: 'pending'|'delivered'|'read'（与 status 两条独立的轴，互不推导）
```

一段话：`ctx.taskCenter` 是宿主级作业中心；应用经 `send()` 把带 `target.url` 的工作单投给某个页面，任务状态轴（open/taken/终态）与通知投递轴（pending/delivered/read）独立——由 effects-core 泵（`service-pump.ts`）持续把可投递通知以 `Later` 暂缓等会话拉取、终态任务的通知就地翻 `read`、失败按回退表记账重试，目标页面会话用页面作用域工具（`task_take`/`task_complete`/`task_fail` 系列）接取与回报，任务树用 `parentId`+`ancestorIds` 前缀做整棵子树的级联取消/同树互斥/深度宽度上限（超限拒绝码 `task/subtree-limit`），租约到期由中心懒回收并发，页面注册表废弃会话时靠 `claimedBySession` 查询释放租约。

稳定错误码 `TaskErrorCode`（`task/expired` / `task/already-taken` / `task/subtree-limit` / `task/not-claimant` / `task-center/storage-unavailable` …）供小应用复用。

---

## 7. HTTP 面

### 7.1 宿主 webServer 服务（`@deepseek-ai/dsh-host-webserver`）

路由形状（官方 `packages\host\webserver\src\index.ts:49-83`）：

```ts
type WebRouteKind = 'exact' | 'prefix'
interface WebRoute   { kind, path, /* 绝对路径,无尾斜杠 */ handler: (req: IncomingMessage, res: ServerResponse) => void|Promise<void> } // owns full response lifecycle, SSE 可持开
interface WebResourceRoute { kind, path, resource: (request: Request, peer?) => Promise<Response> } // fetch 语义
interface WebUpgradeRoute  { path, handler: (req, socket, head) => void|Promise<void> }  // WebSocket
还有 registerUpgrade、renderIndex（入口页注入，api-key-gate/auth 依赖）。
```

最简注册例子（`plugins\forum\src\http-mount.ts:58`）：

```ts
return ctx.effect(() => {
  const disposePrefix = ctx.webServer.register({
    kind: 'prefix',
    path: '/forum/api',                                 // 前缀必须在宿主空间不与官方 /api 冲突
    handler: async (req, res) => { await handle(req, res, service, routes, principalOf) },
  })
  return () => { disposePrefix() }
}, 'forum:http')
```

- `plugins\crawler\src\control\http-server.ts:109` 同款（`/api/crawler` 前缀 + `registerUpgrade` 三条 WS 通道）；`plugins\cms-bridge\src\web.ts` 是另一个小例（若 host 无 webServer 时 warn+降级）。
- 时序坑（forum 的教训，`design\refactor-plan.md:141`）：`webServer` 服务与宿主插件行激活顺序不定，**不要 `init` 里一次性探测，用 `ctx.inject(['webServer'], cb)`** 服务到达时挂载。

### 7.2 UI 页 fetch（`check:fetch-status` 约定）

`scripts/check-fetch-status.mjs` 规则：**每个 `await fetch(...)` 的 14 行窗口内必须出现 `.ok` 或 `.status` 检查**——fetch 只在网络层 reject，401/403/500 都是"成功响应"，只写 catch 会把拒绝当成功。样板（`forum-ui\src\client\api-actions.ts:128-142`）：

```ts
const response = await fetchImpl(`${API_PREFIX}/topic/create`, { method: 'POST', headers..., body })
if (!response.ok) return { ok: false, message: await refusalOf(response, '发布被拒绝。') }   // 状态先判
const envelope = await response.json() as { success: boolean, data?..., message?... }        // 再解业务信封
if (envelope.success && envelope.data?.topicId !== undefined) return { ok: true, ... }
```

---

## 8. 推荐最小包组合与坑

### 最小组合（新插件家族，重页面+后台投递）

1. `@veren/app-host-bundle` 装进 profile（应用框架行归它，`ctx.apps`/`ctx.pageRegistry`/`ctx.taskCenter` 即得）+ 用 `@veren/app-registry`/`@veren/page-registry`/`@veren/prompt-page`/`@veren/task-center` 写 app 层；
2. 数据：轻业务直接 `defineDomain/domainTable`（storage-domain）；要 SQL/复杂关系再引 `@veren/orm`（+driver）；
3. 后台投递/重试：`@veren/effects` + 自家 storage 域一张表 `kvEffectStorage(domain.table('effects'))`（照抄 task-center 的 `service-pump.ts` 模板）+ 自家 setInterval tick 驱动 `effects.kick()`（照 zhihu-ops 的 runner 格式）。
4. UI 包照 `notebook-ui` 的三件套（`dsh.client` 声明 + slots 注册 + Typert Remote `createTypertRemoteInfo` + `ctx.locale.register` + `--dsw-alias-*` token CSS）；
5. 组合包模式：一个 bundle（依赖 `@veren/app-host-bundle`）+ 一个 singleton-row patch（`- insert: [{id: <app>, name: '@veren/<app>（app), ...}]`）。

### 两个最大的坑

1. **两种后台不是一回事**：`@deepseek-ai/dsh-schedule` 只能"把 prompt 投给某个 Session"（适合提醒/巡检 story），插件内的定时**函数调用没有官方 API**，只能 `setInterval + fiber effect + 持久账本自建幂等`；`@veren/effects` 只管"先落库后执行、跨重启续传"，也不自设钟——**必须配一个 kick 周期**（时间型重试/Later 靠它驱动），裸用 effects 无 kick 会静默卡死。
2. **依赖与装载形态极易踩第二份实例/静默不激活**：插件 dsh 依赖只写 `peerDependencies+devDependencies`、版本契约只写 `engines.dsh`（`dependencies` 若出现 cordis/dsh-* 会装出第二份实例，被 `pnpm check:plugins` 打回）；成员插件自带 `dsh.bundle.patch` 会重复插行（框架行只归 `@veren/app-host-bundle`）；patch 行 `id` 不一致或 profile 清单残留旧名会**静默不生效**；前端 HTML 元素都用宿主同名行上的插件时还要注意 `ctx.*` 的激活顺序（`webServer` 等 `web-only` 服务等 `ctx.inject([service], cb)` 而非一次性探测）。
