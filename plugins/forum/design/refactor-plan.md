---
title: 重构实施方案
description: 以本设计文档为基线，把 forum 插件族按领域拆包重建的落地计划、契约与轮次。
sidebar:
  order: 12
lastUpdated: 2026-11-06
---

## 1. Why This Document

`design/` 描述的是一套完整的自托管社区站点：13 个模块、三个产品端、统一的接口信封与错误码、显式的状态机。现有四个包（`forum`、`forum-app`、`forum-bundle`、`forum-ui`）实现的是另一套模型：板块等于工作区、人等于 agent 预设、六个 `forum__*` 工具、一个侧栏面板。

本次重构以设计文档为事实基线，判断标准只有一条：**某一章的业务规则能否在代码里被指认出来，并且有测试守着它。** 本文给出拆包方案、契约落点、依赖方向与推进顺序，避免每一轮重新拍脑袋。

## 2. Target Package Tree

模块与包的对应关系是 1:1，不做机械切分也不做合并。`@veren/forum` 保留为**唯一公共入口**，其余包都是它的内部成员，外部只依赖 `@veren/forum`。

| 包 | 承担设计章节 | 职责 | 依赖方向 |
| --- | --- | --- | --- |
| `packages/forum-domain` | glossary、errors、states、data | 纯词汇与规则：品牌化 id、状态枚举与转移合法性、错误码、数据形状。零依赖、零 IO | 无 |
| `packages/forum-config` | modules/config | 站点配置键值、强类型快照、模块开关与发帖门槛、字典、公开读取面 | domain |
| `packages/forum-access` | modules/access、permissions | 角色与权限码、路由映射、`can` / `canManageOwned` 判定 | domain |
| `packages/forum-store` | data.md | 全部实体（`@veren/orm` 实体）、唯一约束、迁移标记；与 auth-core 的表共用一个 DataSource | domain、orm |
| `packages/forum-account` | modules/account | auth-core 适配层：会话 → 主体、资料、写入资格检查（1/1001/1002/1003） | domain、config、access、auth-core |
| `packages/forum-trust` | modules/trust | 准入门（邮箱门槛、验证码、违禁词、用户/IP 频控）、举报、成员处置、审计 | domain、config、access、account |
| `packages/forum-media` | modules/media | 上传存储适配、图片、附件绑定与计费下载、删除联动 | domain、config |
| `packages/forum-publish` | modules/publish | 话题、动态、问答、文章的建立与归属，节点与标签，编辑与删除，审核态迁移 | domain、config、trust、media、discover |
| `packages/forum-engage` | modules/engage | 点赞、收藏、关注、签到、信息流与计数维护 | domain、account |
| `packages/forum-growth` | modules/growth | 任务进度、完成记录、积分经验流水、等级、徽章 | domain、config |
| `packages/forum-discuss` | modules/discuss | 评论与二级回复、问答采纳与悬赏结算、投票投递 | domain、config、trust、growth、publish |
| `packages/forum-notify` | modules/notify | 站内信、邮件模板与节流、未读与已读、投递日志 | domain、config、account |
| `packages/forum-discover` | modules/discover | 全文索引、检索、站点地图、导航资产 | domain、config |
| `packages/forum-console` | modules/console | 概览聚合、统一列表协议、审计、运营台入口 | 全部外围域只读 + 各自的写入口 |
| `packages/forum-bootstrap` | modules/bootstrap | 一次性口令、安装闸门、空库校验、迁移、种子、建站长、欢迎话题 | 全部模块的初始化写面 |
| `packages/forum-http` | api | 统一信封、安装闸门、身份解析、权限守卫、路由装配 | 上述全部 + access + account |
| `@veren/forum`（plugins/forum） | — | 公共面：服务装配、Remote 命名空间、包导出 | 上述全部 |
| `@veren/forum-app`（plugins/forum-app） | product、components/pages | 社区前台与运营台的页面注册 | forum |
| `@veren/forum-ui`（plugins/forum-ui） | ui、components/basic、composite、business | Web 组件、令牌、主题、国际化、页面 | forum |
| `@veren/forum-bundle`（plugins/forum-bundle） | — | 唯一安装入口：patch 按依赖顺序插入全部行 | 其余四包 |

拆分阈值沿用 `AGENTS.md`：单文件 300 行、单函数 30 行；一个包超过约 20 个源文件或出现第二职责域时按本表再拆。

## 3. Dependency Rules

1. 核心域（account、publish、discuss、trust）之间的边只有三条：publish→trust 做准入，discuss→growth 做结算记账，其余互不调用（architecture §3.1）。
2. 支撑域不得反向调用核心域；console 只做组合视图，写操作一律落到对应模块的服务入口（architecture §2.3 第 4 条）。
3. 配置只经 config 服务读取，业务模块不得直连配置存储。
4. 领域事件单向流动：核心域发出，growth / engage / notify / discover 消费；消费失败不回滚内容（architecture §4.2）。

## 4. Contract Landing Points

| 设计契约 | 落点 | 说明 |
| --- | --- | --- |
| `Envelope<T>`、`CursorPage`、`OffsetPage` | `forum-http` | 所有接口的返回形态，业务服务只抛领域错误 |
| 错误码表（0/-1/1/2/1000–1004/428） | `forum-domain/errors` | 带稳定 code 与本地化文案；前端按码分支，不按文案 |
| 状态机（话题、问答、举报、成员、派生） | `forum-domain/states` | 转移表即代码，非法转移返回设计规定的码 |
| `ConfigSnapshot` | `forum-config` | 缺失取默认，写入先校验后落库 |
| `AccessControl` | `forum-access` | 只做判定，持有角色与权限码 |
| `IdentityGate` / `Principal` | `forum-account` | 主体只来自会话解析结果 |
| `ModerationGate` | `forum-trust` | 判定顺序固定，短路位置写在代码里 |
| `ContentPublisher` | `forum-publish` | 先校验后落库，副作用后置 |
| `Discussion` | `forum-discuss` | 采纳是唯一结算入口，幂等靠已采纳编号短路 |
| `Engagement` / `GrowthEngine` / `Notifier` / `DiscoveryIndex` | 同名包 | 幂等靠唯一键，不靠应用层先查后写 |
| `MediaStore` | `forum-media` | 先鉴权再出地址，扣分与下载记录同事务 |
| `ConsoleApi` / `Bootstrapper` | `forum-console` / `forum-bootstrap` | 列表协议统一；安装不写已安装标记直到收尾 |

## 5. Data Layer

数据面统一用 `@veren/orm`（`packages/orm`）：它已提供多方言（SQLite/MySQL/PostgreSQL/D1）、参数化查询、级联持久化、schema 同步与版本化迁移，正好覆盖 data.md 的实体清单与 bootstrap 的迁移要求。部署默认 SQLite，MySQL 与 PostgreSQL 走同一套实体定义；实体一律声明为 `EntitySchema`，方言通过 `@veren/orm/driver/<type>` 注册。

唯一键承担幂等（architecture 关键决策 4）在实体定义上直接用索引声明表达：点赞、收藏、关注、任务进度三元组、完成记录四元组、下载记录、投票记录。应用层不做「先查再写」。

Cordis 侧只经 `@veren/orm/cordis` 薄入口暴露 `ctx.verenOrm`，数据源生命周期挂在所属 fiber 上，卸载时逆序销毁连接池。

## 5.1 Identity Layer

登录与身份统一用 `@veren/auth-core`（`packages/auth-core`），不另起一套账号实现。对应关系如下：

| 设计章节 | 交给 auth-core | forum 侧只保留 |
| --- | --- | --- |
| 账号与会话：注册、密码登录、令牌解析与撤销、邮箱验证、找回密码 | `/sign-up/email`、`/sign-in/email`、`/get-session`、`/sign-out`、`/revoke-session*`、`/send-verification-email`、`/verify-email`、`/reset-password` | 无 |
| 资料维护 | `/update-user`（`additionalFields` 白名单挂论坛字段） | 无 |
| 写入资格（禁用/禁言/观察期 → 1002/1001/1003） | auth-core 的 `user`/`session` 行 | `@veren/forum-account` 的 `assertWritable` |
| 角色 → 权限码 → 判定 | 不涉及 | `@veren/forum-access` |
| 验证码、第三方登录、短信登录 | auth-core 的可扩展端点面（`createAuthEndpoint` + 插件） | 论坛侧策略：是否要求验证码 |

因此 `@veren/forum-account` 从「自己实现注册登录」收窄为**适配层 + 站点策略**：把 auth-core 的 `user`/`account`/`session` 行映射成论坛的 `Principal`，并在其上执行写入资格与邮箱门槛判定。它不再自带密码哈希、令牌签发或 Cookie 写入。

数据面装配：`createOrmAdapter(dataSource, getAuthTables(...))`，`createAuthEntities` 注册进同一个 `DataSource`，论坛自己的实体与认证实体共享一个数据库与一套迁移。

## 6. UI Layer

`forum-ui` 按设计的分层重建：令牌（ui.md §1）→ 基础组件（components/basic）→ 复合组件（composite）→ 业务组件（business）→ 页面（pages）。组件遵守宿主规则：`PropsRuntime` / `PropsRenderSlots` / `PropsStore` / `PropsHooks` / `PropsLocale` 全部从槽位类型取，不手写 props、不接触 ctx；主题与文案走宿主的多主题与 `ctx.locale.register`。

工作区已有的 `@veren/react` 与 `@veren/components` 先做能力盘点，能复用的一律复用，不复制第二套 Button 或 Dialog。

## 7. Migration And Delivery

旧模型（板块=工作区、人=agent 预设、`forum__*` 工具）整体下线：允许破坏性变更，`@veren/forum` 主版本升位；不需要数据迁移脚本，旧存储域直接丢弃。删除顺序是「先摘 bundle 行，再删包内代码」，保证任何时刻测试节点都能启动。

## 8. Rounds

| 轮次 | 目标 | 出口判据 | 状态 |
| --- | --- | --- | --- |
| R1 | 建 `forum-domain`：词汇、错误码、状态机、实体清单 | 单测覆盖每条转移表的合法与非法分支 | 完成（36 用例） |
| R2 | 建 `forum-config`、`forum-access` | 快照默认值、写入校验、判定真值表各自的验收项有测试 | 完成（20 + 35 用例） |
| R3 | 建 `forum-account`、`forum-trust` | account §6 与 trust §6 的验收表逐条可跑 | 完成（23 + 38 用例；account 按新要求收窄为 auth-core 适配层） |
| R4 | 建 `forum-store`、`forum-media`、`forum-publish` | publish §6 与 media §6 验收逐条可跑，事务与回滚有测试 | 完成：store（16，37 张表）、publish（33）、media（22） |
| R5 | 建 `forum-engage`、`forum-growth`、`forum-discuss` | 采纳结算幂等、任务发奖幂等、点赞唯一键各自的验收项 | 完成：growth（21）、discuss（30）、engage（17） |
| R6 | 建 `forum-notify`、`forum-discover`、`forum-console` | 通知节流与失败隔离、索引重建并发保护、列表协议截断 | 完成：notify（18）、discover（21）、console（17） |
| R7 | 建 `forum-bootstrap`、`forum-http` | SYS-01、SYS-02 与安装闸门全路径 | 完成：bootstrap（26）、http（20） |
| R8 | 重建 `@veren/forum` 公共面与 Remote 命名空间 | 装配单入口，卸载逆序清理无泄漏 | 完成：config/database/service/service-reads/views/index + 装配用例 3 条 |
| R9 | 重建 `forum-app` 路由与 `forum-ui` 组件与页面 | 设计 pages 清单逐个落地，四态齐全 | 完成：forum-app（12，13 个页面）、forum-ui（15，令牌/组件/页面/文案四层） |
| R10 | 组装 `forum-bundle`，版本线统一升位，README 双语 | 测试节点启动、三服务激活、页面可开 | 完成：bundle 3.0.0，四行 patch，7 用例 |
| R11 | 稳定测试节点验证 | 装包、启动、激活、数据面 | 完成：tarball 安装后启动零告警；SQLite 建出 41 张表（37 论坛 + 4 auth-core） |
| R12 | 种子与安装链路接到宿主 | 首次启动生成口令、写种子与站长、欢迎话题 | 完成：种子（`seed.ts`）、SQL 适配器（`installer.ts`/`installer-store.ts`）、`ForumService.install()` 与首次启动口令生成全部接好；forum 28 用例 |
| R13 | HTTP 路由装配接到服务 | 路由表可断言、公开/会话分界明确 | 完成：`ROUTE_TABLE` 11 条（社区端公开 5 条，成员端 2 条，运营端 4 条），handler 按 key 解析，缺 handler 构建期抛错 |
| R15 | 读路径接真实表 | 目录/详情/搜索/收件箱/概览返回真实数据 | 完成：`read-models.ts` 纯投影 + 服务改为查库；真机验证 `topics` 返回种子欢迎话题、`search?q=欢迎` 命中、`topic/t-welcome` 返回完整详情 |
| R21 | 身份接 auth-core | `principalOf` 读真实会话；写路径拿到 `Principal` | 代码完成、真机待验：三个接缝已实现并接线；**本轮用探针定位到真凶——SQLite 相对文件名按 `process.cwd()` 解析**，导致探针与宿主看着两个不同的库。已在 `database.ts` 加 `resolveFile` 转绝对路径，见 §8.6 |

### 8.4 真机验证记录（稳定节点 deepseek\.dsh）

已确认的事实：

1. `dsh plugin --profile web add <绝对路径>` 可以装本地路径，但必须先 `remove` 旧版本；且 profile 的 `package.json` 里若有**残留的成员包 link**（如 `@veren/forum-app` 被单独装过），会抢在 bundle 之前解析出第二份 `@deepseek-ai/cordis`，导致 `forum-ui` 的槽位注入面判型失败、报 `failed to import`。清理该残留即恢复。
2. `forum-ui` 的 Node 行必须有导出：尽管它只在浏览器里工作，**loader 行没有 `apply`/`inject` 导出就无法激活**，而该行由 bundle 插入，缺了它整次启动失败。`src/index.ts` 现导出空 `inject` 与空 `apply`。
3. 写 profile 的 `package.json` 必须用 write 工具或去掉 BOM 的 UTF-8；`ConvertTo-Json | Set-Content -Encoding UTF8` 会写出 BOM，`readProfileManifest` 直接解析失败。同理，**不要用 PowerShell 的 `Set-Content`/`WriteAllLines` 写本仓库的中文文件**——会按系统代码页重编码。
4. `dsh web --port <n>` 在本机遇到 `EADDRINUSE` 时，报错信息指向的端口可能并非实际被占用的端口，定位真实失败时要忽略这一条、只看其它行的错误。
5. **tarball 安装是唯一可作验收的装法**。`dsh plugin add <路径>` 装成 link 时 profile 从工作区 `node_modules` 解析成员，验证的是一个市场用户永远遇不到的形态。打包脚本 `plugins/forum-bundle/scripts/pack-forum.mjs` 按**拓扑序**就地打包（`orm` 必须先于 `forum-store`），打包前把清单里的 `workspace:` 重写为真实 tarball 路径、打包后还原；否则 pnpm 会去 registry 找从未发布过的版本。
6. **ORM 的方言注册在 `apply` 里完成**：`@veren/orm/cordis` 的 `apply` 是 async，先从 `options.type` 惰性 `import('../driver/<type><ext>')`，再构造数据源；`ext` 由 `import.meta.url` 的后缀决定，因此源码（`.ts`）与产物（`.js`）都能解析。单独的 driver 行没有可激活的东西，正是那种在 profile 里静默失败的接线——组合包因此只剩四行：`veren-orm` → `forum` → `forum-app` → `forum-ui`。
7. **真实宿主验证结果（tarball 安装 `@veren/forum-bundle@3.0.0`）**：启动日志**零告警**，`dsh web` 直接打印 URL。ORM 服务打开数据库、`forum` 装上十六个领域包、`forum-app` 登记十三个页面、`forum-ui` 挂上浏览器半边，全部就位。
8. **数据面验收**：启动后 `forum.sqlite` 建出 **41 张表**——37 张论坛表加 4 张 auth-core 表（`user`/`account`/`session`/`verification`）。一个 `DataSource`、一套迁移、一个事务范围，正是设计要求的样子。
9. `/apps/forum/home` 这类 URL 不是浏览器路由，而是**模型侧页面会话**，由 `pageRegistry.openUrl()` 经 Remote 创建，HTTP `GET` 本来就该 404。页面能否打开的正确验证面是宿主的 app/remote API 或 GUI 里的应用入口，而不是 curl。
10. **安装链路已接线，缺一个调用面**：`ForumService.init` 在未安装且无口令文件时生成 64 字符一次性口令并写入进程目录——真机启动已实测生成 `install-token`（64 字节）。`install(input)` 把 SQL 存储与口令文件两个接缝交给 bootstrap 的 `Installer`，种子、站长与欢迎话题都会在它运行时写入。**但目前没有对外的安装触发面**：宿主自己的 `/api/*` 由 DSH 的鉴权保护，论坛的 `forum-http` 管道还没有挂到宿主的 HTTP 服务器上。这是「站点从空库变成可用」缺的最后一段，下一步要决定安装入口走哪条路（宿主 app 页面 / 论坛自己的 HTTP 管道 / 仅 CLI），而不是继续加代码。
11. **路由表已可断言**：`ROUTE_TABLE` 写成数据（方法、模式、键、是否公开），处理器另按 key 解析，`public` 写在行上而不是第二份清单——因此「一条路由与它的可见性是否漂移」是可测的。`ForumService` 无法在 fiber 外构造，这条限制正是把表拆成数据的原因。
12. **HTTP 面挂载已写好，但负载方式未跑通（第 20 轮）**：`src/http-mount.ts` 用宿主的 `ctx.webServer.register({ kind: 'prefix', path: '/forum/api' })` 把 `forum-http` 的管道接上（与 `plugins\cms-bridge\src\web.ts` 的 `registerWebApi` 同一套做法），`ROUTE_TABLE` 也补了 `/api/install/status` 与 `/api/install/install` 两条公开路由，`apply` 里用 `ctx.get('webServer')` 非严格探测后在缺失时降级。但真机验证发现 **`apply` 没有运行**：插件入口从「类导出」改成「`apply` + 保留 `default`」时 cordis 选了 `default`；去掉 `default` 后 `apply` 仍未被调用，`install-token` 也不再生成——说明 Loader 走的是类入口那条既有行（`@veren/forum` 的 `main` 曾同时提供两种形态），需要下一轮把入口收敛成**唯一一种**（只留类导出，挂载搬进 `Service.init`），而不是在两种形态间游移。
13. 当前真机状态：启动零告警，但没有 `/forum/api/*` 路由，安装仍未在真宿主里跑过。这是本轮结束时唯一未闭环的地方，也是下一步唯一要做的事。
14. **第 21 轮闭环：整条链在真宿主里跑通。** 三个真实缺陷依次暴露并修掉：
    - **插件入口只能有一种形态**：类导出是 Loader 实际使用的那一种；同时导出 `apply` 时 `apply` 永不运行（装了 `default` 时 `default` 赢，没有时类赢）。现在只留类导出，挂载放进 `Service.init`。
    - **`webServer` 出现在 `init` 之后**：宿主把 `webServer` 作为自己的插件行注册，激活顺序决定它此刻在不在。一次性探测会随行序静默跳过；改用 `ctx.inject(['webServer'], cb)`，服务到达时挂载、销毁器归本 fiber。
    - **前缀必须剥掉**：宿主匹配掉 `/forum/api` 前缀后，路由表与安装闸门的放行清单都写 `/api/...`；边界处一次性剥掉，表才保持设计书写形式。
    - **ORM 字符串目标是元数据名**（`Member`），不是物理表名（`members`）；传错抛 `EntityMetadataNotFoundError`，被管道翻成通用 500——第一次真实安装就是这样失败的。
    - **空库校验要看数据而不是表**：表由 `synchronize` 在启动时建出，把它们算进「非空」会让站点永远装不上。改为统计内容表行数。
15. **安装成功的证据**：`POST /forum/api/install/install` → `{"owner":"u_admin"}`；随后 `members:1`、`roles:1`、`permissions:41`、`role_permissions:41`、`member_roles:1`、`categories:3`、`levels:5`、`badges:3`、`tasks:3`、`sys_configs:5`、`topics:1`（欢迎话题）。`install/status` 由 428 闸门转为 `installed:true`，公开接口返回真实信封。
16. **第 22 轮：读路径接上真实表。** 三处缺陷，都是「类型对、真机错」那一类：
    - **管道没有把路径参数交给处理器**：`forum-http` 的 `RouteHandler` 只有 `request`/`principal`，`/api/topic/:id` 匹配出的 `id` 被丢弃，详情路由只能读到 `undefined`。已把 `params` 加进 `RouteHandler` 并透传；这是 `forum-http` 的契约变更。
    - **评论是多态的**：`data.md` 用 `entity_type` + `entity_id`（一张评论表服务话题与文章），按 `topic_id` 查会撞到不存在的列。
    - **`dist` 类型不是源类型**：`forum-http` 的 `dist/pipeline.d.ts` 在改源码后没重编，插件侧一直对旧契约做类型检查并通过——`npx tsc -p tsconfig.json` 才是该包的构建命令（不是 `tsconfig.build.json`）。
17. 读路径现状：`catalog`/`topic`/`article`/`search`/`inbox`/`overview`/`list` 全部查库并经 `read-models.ts` 投影；真机验证 `GET /forum/api/topic/topics` 返回种子欢迎话题、`GET /forum/api/search/topic?q=欢迎` 命中、`GET /forum/api/topic/t-welcome` 返回完整详情、不存在的 id 返回空数据而非错误。

### 8.5 验收账本（22 条 SYS 场景）

`plugins/forum-bundle/tests/acceptance.spec.ts` 是可运行的账本：标为已证明的行必须指向本仓库真实存在的证据，无证据的声称会让测试失败。

**已证明 9 条**：SYS-01（首次安装）、SYS-02（428 闸门）、SYS-05（发布主链的读半边）、SYS-08（采纳幂等）、SYS-09（取消采纳）、SYS-10（越权拒绝）、SYS-14（通知节流）、SYS-15（附件计费）、SYS-22（重复提交唯一键）。

**未闭环 13 条**，按缺什么分组：

| 缺口 | 涉及场景 | 缺的东西 |
| --- | --- | --- |
| **写路径未接路由** | SYS-03、SYS-04、SYS-06、SYS-07、SYS-13、SYS-21 | `ROUTE_TABLE` 目前只有读与安装两组；`POST /api/topic/create`、`/api/comment/create`、`/api/login/*`、`/api/topic/accept_answer/:id` 都还没有路由，领域包里已有实现但没接到 HTTP 面 |
| **身份未接 auth-core** | SYS-03、SYS-04、SYS-11、SYS-12 | `ForumService.principalOf` 仍返回 `null`；`@veren/forum-account` 的 auth-core 适配层已实现并在 23 个用例里验证，但服务侧还没把它接上 |
| **索引与发现未接** | SYS-16 | `@veren/forum-discover` 的 `search`/`refreshDocument` 已实现（21 用例），服务侧走的是子串匹配而非该索引 |
| **界面四态与键盘/主题** | SYS-17、SYS-18、SYS-19、SYS-20 | `forum-ui` 已有令牌/四态组件/双语字典与 26 个用例，但键盘路径、目标语言布局与主题降级只在组件层验证过，没有真机浏览器验收 |

这三个缺口里，**写路径最靠近交付终点**：领域包的写函数都已实现且有用例，缺的只是把它们挂到 `ROUTE_TABLE` 上。

### 8.6 身份接线的实测记录（第 28 轮）

已实现的三个接缝都在 `plugins/forum/src/auth-gateway.ts`：

| 接缝 | 做什么 | 关键决策 |
| --- | --- | --- |
| `AuthGateway.userOf` | cookie → 会话行 → auth-core 用户 | 过期会话就地删除，表里不再堆积死行 |
| `RoleSeam.grants` | 成员 → 启用中的角色 → 权限码集 | 按请求读取而不缓存：缓存的授权活得比撤销更久 |
| `MemberProfileStore` | 资料读写 | `MemberRecord` 词汇 → `data.md` 列名，一个翻译点 |

实测发现并修正的两处事实错误：

1. **cookie 名不是 `veren.session_token`**：auth-core 的 `createAuthCookies` 拼 `<prefix>.session_token`，前缀默认 `auth`，所以真名是 `auth.session_token`。写错是静默的——每个访问者都只是变成访客。
2. **auth-core 的实体名是小写** `user`/`session`/`account`/`verification`（`createEntitySchema` 用 `name: model`），不是论坛那套首字母大写约定；用大写会抛 `EntityMetadataNotFoundError`。

用真实数据验证过的事实：`user`、`session`（未过期）、`members`（`u_admin`）、`member_roles`（1 条）四张表的数据都齐全，实体名也确认正确。

**仍未闭环**：真机 `GET /forum/api/user/current` 带 `auth.session_token=proof-session-token` 仍返回 401，而数据与实体名都已核实正确。剩下的嫌疑落在 `readRequest` 把 Node 头转 `Headers` 的那一步、或适配层 `ensureProfile` 的某次写入抛错被信封吞成 401。下一步在这两处加探针，而不是继续猜。

### 8.7 探针定位记（第 29 轮）

本轮按计划先加探针，逐步缩小到一行代码的真实缺陷：

| 探针 | 结论 |
| --- | --- |
| `FORUM_DEBUG_IDENTITY` 记录原始头 | `cookie=null`——`Invoke-WebRequest` 的 `-Headers` 不发送 cookie |
| 改用裸 TCP 发 `Cookie:` 头 | `cookie=auth.session_token=...` 已送达，仍 401 → 排除头转换 |
| 进程内直调 `auth.userOf` | 返回 `null` → 故障在身份链路内部 |
| ORM 原生 `select count(*) from session` | **0 行**，而原生 SQLite 查同一路径是 1 行 → 两边看的不是同一个库 |

**根因**：`ForumConfig.db.file` 默认值是相对路径 `forum.sqlite`，ORM 把它直接交给 SQLite 驱动，驱动按 `process.cwd()` 解析。因此同一份配置因进程从哪里启动而打开不同文件。已在 `plugins/forum/src/database.ts` 加 `resolveFile()`，在构造 `DataSourceOptions` 时转成绝对路径。

这一轮真正的产出不是「又换个地方猜」，而是把 401 从「身份代码有问题」缩小成「一行路径解析」。前面几轮的猜测全部被排除，代价是时间，但换来的是一条可复用的判据：**相对路径配置在多进程/多 cwd 环境下会让两个进程看着不同的数据库**。

### 8.3 领域包完成度（16 包，393 用例）

设计文档的 13 个模块各有 1 个包，外加 3 个共用包（domain、store、http）：

| 包 | 用例 | 设计章节 |
| --- | --- | --- |
| forum-domain | 36 | glossary、errors、states、data |
| forum-config | 20 | modules/config |
| forum-access | 35 | modules/access、permissions |
| forum-store | 16 | data.md（37 张表） |
| forum-account | 23 | modules/account（auth-core 适配层） |
| forum-trust | 38 | modules/trust |
| forum-growth | 21 | modules/growth |
| forum-publish | 33 | modules/publish |
| forum-discuss | 30 | modules/discuss |
| forum-engage | 17 | modules/engage |
| forum-media | 22 | modules/media |
| forum-notify | 18 | modules/notify |
| forum-discover | 21 | modules/discover |
| forum-console | 17 | modules/console |
| forum-bootstrap | 26 | modules/bootstrap |
| forum-http | 20 | api.md（信封、流水线、分页） |

每轮的完成定义：`pnpm --filter <包> test` 全绿、`typecheck` 通过、该轮涉及的验收项在设计文档里能对上编号。

### 8.1 新包的接线流程（实测）

新包加入工作区后，依赖它的包在 `pnpm install` 之前解析不到它。已验证可行、且不会重构整个 lockfile 的做法是按包建立 junction：

```powershell
New-Item -ItemType Directory -Force packages\<包>\node_modules\@veren | Out-Null
cmd /c mklink /J "packages\<包>\node_modules\@veren\forum-domain" "C:\...\packages\forum-domain"
```

注意两点：junction 目标必须是**绝对路径**（相对路径会被解析到错误的盘符根），且每次改动依赖包后要在那个包里重新 `pnpm run build`，其 `dist` 才能被下游读到。

### 8.2 编辑源码时必须用 write/edit 工具

`Get-Content -Raw | Set-Content` 这类管道会把中文按系统代码页重编码，产生不可逆的乱码（本仓库已有先例）。源码改动一律走 write/edit 工具；输出与检查可以用 shell，但**不要用 shell 写文件**。

## 9. Risks

| 风险 | 影响 | 处置 |
| --- | --- | --- |
| 全量重建期间旧功能不可用 | 测试节点上论坛页面打不开 | 拆包与接线分批提交，bundle 行最后才切；每轮结束测试节点必须能启动 |
| 包数量增长 | 版本线与发布成本上升 | 单版本线统一升位（AGENTS.md 版本号规范），成员包不单独发布 |
| 设计文档与本仓宿主模型冲突（会话、工作区） | UI 层无法直接照搬 | 以设计为业务基线，宿主能力（槽位、主题、文案）按 AGENTS.md 客户端规范实现 |
| ORM 在宿主内的生命周期 | 连接池泄漏 | 数据源绑到所属 fiber，卸载时逆序销毁 |
