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
| `packages/forum-discuss` | modules/discuss | 评论与多级回复、问答采纳与悬赏结算、投票投递 | domain、config、trust、growth、publish |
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
| R48 | 写路由可达性门禁 | 每条写路由都有人能到达 | 完成：新增 `check:write-routes`，26 条全通；**反向验证过**（删规则后准确报错）。同一缺陷此前出现四次，见 §8.35 |`n| R47 | 已读接口真机验证 | 全部已读与单条已读可用 | 完成：补 `member-routes` 规则后真机三条全通——`read/:id` → `{"marked":1}`、他人编号 → `{"marked":0}`、`read_all` → `{"marked":1}`，收件箱 `unread` 归零。**并纠正 §8.33 的错误结论**，见 §8.34 |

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

**已证明 16 条**：SYS-01、SYS-02、SYS-03、SYS-04、SYS-05、SYS-06、SYS-07、SYS-08、SYS-09、SYS-10、SYS-11、SYS-13、SYS-14、SYS-15、SYS-16（检索重建）、SYS-22。

**未闭环 6 条**：SYS-12（切换身份失效）、SYS-17（页面四态）、SYS-18（键盘可达）、SYS-19（目标语言布局）、SYS-20（主题降级）、SYS-21（失败恢复）。

SYS-17/18/19/20 必须在浏览器里由人用键盘与主题切换走一遍，自动化替代不了；SYS-12/21 需要跨进程故障注入。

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

### 8.8 身份链路最终定位（第 30 轮）

继续用探针逐层排除，把 401 收敛到一个非常窄的结论：

| 探针证据 | 结论 |
| --- | --- |
| cookie 解出 token 正确 | `readCookie` 没问题 |
| ORM 离线读同一文件 | **能读到 1 行，token 精确命中** |
| ORM 在运行中的宿主进程里读 | **0 行** |
| 宿主进程 cwd | `deepseek-harness`，与文件所在目录一致 |
| 交给驱动的 filename | 绝对路径，正确 |
| 会话在启动前后的存活 | 1 → 1，**没有被清空** |

**因此**：身份代码、实体定义、路径解析、会话持久性全部正确；缺陷是**运行中的宿主进程与离线探针看到的不是同一份数据**——进程内的数据源读不到另一个进程已提交的行。离线证明 `orm by token → {"id":"s-proof",...}` 完全正确。

排查中另外发现一处**会误导判断**的读法：在宿主仍持有连接时用只读方式打开同一文件，会得到陈旧快照（读到 0 行），而在宿主停止后读到 1 行。这条已作为判据记下——**判断数据是否存在，必须先让写者停止**。

下一步不再是猜，而是在宿主进程内加一条「数据源看到的会话行数」探针，与网关的判断并列打印，从而确定是连接层面还是查询层面。目标保持活跃。

### 8.9 身份链路闭环（第 31 轮）

并列探针一次就照出了真相：`probe native=[{"n":1}] entity=1` 与 `session row={...}` 同时成立——**数据读得到**，问题在读出后的字段名。本轮修掉三处，每一处都会独立导致 401：

| 缺陷 | 症状 | 修复 |
| --- | --- | --- |
| 按**表列名**取值（`user_id`/`expires_at`） | 全是 `undefined`；会话判过期、用户查不到 | 改按**实体属性名**（`userId`/`expiresAt`）：ORM 解码出的是属性名 |
| 对 `datetime` 列做 `Number(...)` | `NaN`，比较恒假 → 恒过期 | 改用 `Date` 的 `getTime()` 或 `Date.parse()` 比较时刻 |
| `guard` 把「无权限规则」一律当无权限 | 成员永远不能发帖 | 区分**未登记的运营台路由**与**成员端路由**：后者登录即写 |

**真机闭环证据**：

```
POST /forum/api/topic/create  → {"success":true,"data":{"topicId":"t_f79hndqr","status":"published"}}
GET  /forum/api/topic/topics  → 目录里出现 {"id":"t_f79hndqr","title":"身份链路验证帖","author":"u_admin"}
GET  /forum/api/admin/common/overview → {"metrics":{"totalUsers":1,"totalTopics":1,...}}
```

这是整个重构第一次由真实会话完成真实写入。写路径（`publish-store` → `PublishService` → `ModerationGate` → 事务提交）与身份链路（cookie → 会话 → 用户 → 角色 → 权限）现已全部打通。

**留下的判据**：ORM 读取时用**实体属性名**、写入时用**列名**；`datetime` 列解码成 `Date`，不能当数字用；权限守卫对「没有规则」必须区分「运营台未登记」与「成员端不需要码」。

### 8.10 单文件行数约束（进行中）

AGENTS.md 规定单文件 300 行、单函数 30 行为硬约束。本轮扫描全部源文件，7 个超限，已拆掉 3 个：

| 文件 | 拆前 | 拆后 | 拆出 |
| --- | --- | --- | --- |
| `service.ts` | 578 | **284** | `service-reads-live.ts`（读侧）、`service-write.ts`（发布）、`service-install.ts`（令牌与安装） |
| `publish-store.ts` | 415 | **342** | `tags.ts`（标签读写）、`article-store.ts`（文章半边） |
| `records.ts` | 476 | **322** | `audit-records.ts`（流水、站内信、举报、操作与邮件日志） |

**仍超限 6 个**：`content.ts` 373、`entities.ts` 346、`publish-store.ts` 342、`auth-gateway.ts` 323、`records.ts` 322、`discuss-store.ts` 307。下一步继续按职责拆，而不是按行数机械切分。

本轮验证：75 + 16 + 26 + 23 + 11 用例全绿；真机重装后启动零告警，`/forum/api/topic/topics` 与 `/forum/api/admin/common/overview` 均 200——拆分没有破坏任何行为。

第 37 轮继续拆分，**7 → 2**：

| 文件 | 拆前 | 拆后 | 拆出 |
| --- | --- | --- | --- |
| `content.ts` | 373 | **251** | `votes-attachments.ts`（投票与附件） |
| `entities.ts` | 346 | **229** | `back-office-records.ts`（站内信、举报、成长、配置） |
| `auth-gateway.ts` | 323 | **182** | `profile-store.ts`（资料存储） |
| `discuss-store.ts` | 307 | **258** | `vote-store.ts`（投票） |

**仍超限 2 个**：`publish-store.ts` 395、`records.ts` 322。本轮在这两个文件上反复尝试按行号切分，**三次切错边界**，每次都要 `git checkout` 恢复，最终放弃并把它们留在可用状态。

**教训**：按行号切分源码是不可靠的——行号会因上一次编辑而漂移，而 `Set-Content` 之类会重编码中文。可靠做法是**先把目标函数块读出来、用 `write` 新建文件、再用 `write` 重写原文件**，不依赖行号算术。这条留给下一轮。

**第 38 轮收尾**：按上述做法把最后两个文件拆完，**一次成功**：

| 文件 | 拆前 | 拆后 | 拆出 |
| --- | --- | --- | --- |
| `publish-store.ts` | 395 | **283** | `topic-facts.ts`（读侧 + 状态翻译） |
| `records.ts` | 322 | **删除** | `interaction-records.ts`（点赞/收藏/关注/信息流/签到，124）、`growth-records.ts`（任务/徽章/等级/流水，203） |

全仓扫描结果：**没有任何源文件超过 300 行**。272 个用例全绿，真机重装后启动零告警，`/forum/api/topic/topics` 与 `/forum/api/search/topic?q=欢迎` 均 200。

这条经验值得记住：**读全文 → 用 write 重写 → 一次拆对**，比按行号切分快得多也安全得多。

### 8.11 写路由补齐（第 39 轮）

`ROUTE_TABLE` 原只有 14 条、写路由仅 `topic.create` 一条，而领域包里回复、采纳、投票都已实现且有用例——**能力存在于代码里，却不存在于站点上**。

补上两条：

| 路由 | 组合的接缝 |
| --- | --- |
| `POST /api/comment/create` | `@veren/forum-discuss` 的 `writeComment` + `ModerationGate` + id 生成 |
| `POST /api/topic/accept_answer/:id` | `acceptAnswer` / `revokeAcceptance`，按请求体 `revoke` 分支 |

**真机闭环证据**：带真实会话 `POST /forum/api/comment/create` → `{"success":true,"data":{"commentId":"c_9c321a693a"}}`；随后 `GET /forum/api/topic/t-welcome` 返回 `replyCount:1`，`comments` 里含该条正文。

一条设计约束值得记下：**评论没有审核队列**（trust.md 关键决策 4），所以 `ModerationGate` 的 `review` 判定在评论路径上必须变成一次带稳定错误码的拒绝，而不是凭空造一个缺字段的 rejection。

### 8.12 接口覆盖缺口（第 40 轮）

`api.md` 承诺 **52 条**接口，实现只有 **16 条**。这个比例本身就是一条发现：领域包写得再完整，没有路由就等于能力不存在于站点上。

本轮补到 **25 条**，方向按社区端优先级：

| 组 | 新增 | 组合方式 |
| --- | --- | --- |
| 节点三读 | `/api/topic/categories`（树）、`/category_navs`（导航）、`/category/:id`（单节点） | `categories.ts`：两遍建树，父节点缺失的子节点留在顶层而不是消失 |
| 互动六写 | 点赞/取消、收藏/取消、关注/取关 | `engage-store.ts` + `service-engage.ts`，幂等由唯一索引承担 |

**真机证据**：`GET /forum/api/topic/categories` 返回种子三节点（`c-general`/`c-qa`/`c-share`），`children` 字段在；`/category_navs` 返回同样三节点但不带 `children`。

**剩余 27 条未实现**，按价值排序：文章全套（create/edit/delete/list/detail/redirect）、成员资料七条（update/avatar/username/email/password/background/verify）、第三方登录与绑定、`/topic/edit/:id`、`/topic/recommend|sticky`、`/like/liked_ids`、`/fans/fans|followed`、`/user/favorites` 分页。

一条工程判断值得记下：**每补一个写端点，`member-routes.ts` 那份封闭清单就要多一行**——这正是把它从 `guard.ts` 拆出来的原因，清单会一直长，判定逻辑不会。

### 8.13 成员资料接口（第 41 轮）

路由 25 → **27**：

| 路由 | 说明 |
| --- | --- |
| `GET /api/user/:id` | 读一位成员的资料 |
| `POST /api/user/update/:id` | 本人或站长更新 |

`service-profile.ts` 只做绑定，不做判定：校验（逐字段、写前拒绝）与「成员只能改自己」都归 `@veren/forum-account`。

一处刻意的取舍写在代码里：**只有调用方真正发送的键才进入补丁**——缺失字段表示「不要动」，空字符串表示「清空」。混为一谈会在部分更新时静默抹掉成员的资料。

**真机证据**：
```
POST /forum/api/user/update/u_admin → {"nickname":"新昵称","description":"这是通过新路由更新的简介",...}
GET  /forum/api/user/u_admin        → 同样的值，回读一致
POST /forum/api/user/update/u_other → {"success":false,"message":"成员不存在"}
```

**剩余 25 条未实现**：文章全套（7）、成员账号七条（avatar/username/email/password/background/verify/verify_email）、第三方登录与绑定、`/topic/edit/:id`、`/topic/recommend|sticky`、`/like/liked_ids`、`/fans/fans|followed`、`/favorite` 分页、`/search` 重建、`/msg_recent`、附件上传下载、运营台其余列表。

**一个反复出现的成本**：`service.ts` 每加一组路由就逼近 300 行。本轮把它压回 298 的方式是**合并同形状的委托方法**（三个节点读合成 `categories(which)`），而不是继续拆文件——拆到最后会剩一堆只有两行的模块，那不是单一职责，是碎片化。

### 8.14 文章接口与一处悬空引用（第 42 轮）

补文章四条时发现一个比缺路由更严重的问题：

> `create.ts` 的注释写着「本新建路径接受的三种类型；文章走 `publishArticle`」，而 `publishArticle` **在代码里根本不存在**。

文章只能审核（`approveArticle`）和删除（`removeArticle`），不能创建。`api.md` 与 `publish.md §3` 都明确要求它，但实现从未落地，而所有测试都通过——因为没人测过一条不存在的路径。

本轮补上：

| 层 | 新增 |
| --- | --- |
| `forum-publish` | `article.ts`（`publishArticleThrough`）、端口 `publishArticle`/`editArticle`、`ArticleDraft`/`ArticleEdit` 类型 |
| `forum` | `article-store.ts` 的 `insertArticle`/`editArticle`、`service-article.ts`、四个路由 |

路由 27 → **31**：`GET /api/article/articles`、`POST /api/article/create`、`/edit/:id`、`/delete/:id`。

**编辑的规则与话题一致**：只有作者或站长能改，且只有 `published` 状态可改——已删除与待审核都拒绝，拒绝信息不泄露状态。

**一处自我纠正**：`articlePublisher` 最初用 `(topics as unknown as { store?: never }).store as never` 去取 store，这是类型逃逸。改成把 `PublishStore` 作为参数传进去，并在文档里写明理由：**两个发布器共用一个 store 正是要点，而强转会掩盖它们不再共用的那一天**。

**300 行预算**：`service.ts` 与 `create.ts` 双双超限。处理方式不同——`service.ts` 把十五个委托收敛成**一个 `run(op, input)` 门面**（`service-facade.ts`），`create.ts` 把文章方法整体移到 `article.ts` 后只留一行委托。全仓再次 **PASS**。

### 8.15 只有真机才暴露的两处缺陷（第 43 轮）

上一轮补完文章接口后只做了类型与单元验证。真机第一次调用就连撞两处，两处都是**类型与单测都通过**的：

**其一：路由没进守卫的成员清单。** `POST /api/article/create` 返回 `{"message":"没有操作权限","errorCode":2}`。原因是 `member-routes.ts` 那份封闭清单里没有它——而那份清单是**唯一**让路由「只需会话、不要权限码」的地方。补三条（create/edit/delete）。

这印证了 §8.12 记下的那句：清单会一直长。新增写端点的同时**必须**把它加进清单，否则守卫会以「无权限」而非「未登记」拒绝，错误码还不同（`2` 而不是 `404`）。

**其二：字面段被参数路由吞掉。** 文章详情正常，列表却返回 `{"success":true,"message":"","errorCode":0}`——`data` 字段整个消失。原因是路由表里 `/api/article/:id` 排在 `/api/article/articles` 之前，`:id` 把字面段 `articles` 当成一个 id 匹配掉了，于是请求进了详情 handler，而 `article('articles')` 返回 `undefined`。

修法是把字面段排在参数之前。加了一条回归用例钉住这个顺序契约：

```
/api/article/articles → article.list
/api/article/a_123    → article.detail
```

**一条可复用的判据**：路由表里**字面段必须排在参数段之前**。这条在任何按顺序匹配的路由器里都成立，而它的失败方式是「返回空 data 而不是报错」——最难察觉的那一种。

### 8.16 话题编辑与审核路由（第 44 轮）

路由 31 → **34**：`/api/topic/edit/:id`、`/topic/sticky/:id`、`/topic/recommend/:id`。三条都已有领域实现，缺的只是路由与守卫规则。

**发现一处守卫覆盖漏洞**：`ADMIN_ROUTE_RULES` 只覆盖 `/api/admin/topic/sticky/**`，而 `api.md` 把置顶与推荐放在 `/api/topic/sticky/:id`。因此这两条在没有补充规则时**对所有人回答「没有操作权限」——包括站长**。

修法是 `member-routes.ts` 里新增 `CODED_ROUTE_PATTERNS`：社区侧带自己权限码的路由，与「只需会话」的成员路由分开列。`guard` 先查这份清单再查运营台表。

**一处实现细节**：`codedRouteOf` 必须**按模式匹配**而不是字面比较——这些路由带 id，等值比较只会匹配到 `:id` 占位符本身，永远匹配不到真实请求。这条是我写完等值版本后、测试失败才发现的。

**部分更新的语义**：编辑只传正文时不该要求标题。`editTopicOver` 对缺省字段沿用已存的值，与「缺失表示不要动」是同一套规则，也正是部分更新该有的行为。

### 8.17 一个花掉整轮的测试脚手架坑

真机调试时 `POST /topic/edit` 一直返回成功但正文不变，服务端探针显示 `req body={}`。查了路由、门面、服务、领域层四处接线，全部正确。

真正原因是**PowerShell 剥掉了 JSON 字符串参数里的引号**：
```
node .tmp-call.mjs POST /path '{"content":"x"}'
→ 服务端收到 {content:x}   （非法 JSON，被当成普通字符串）
```

判据：**在 PowerShell 里给外部程序传 JSON 参数是不可靠的**，引号会被剥离。正确做法是让脚本**在内部构造** JSON（字段/值列表），而不是把 JSON 当参数传。

这条代价很高：整整一轮时间花在一个**测试脚手架缺陷**上，而它伪装成了产品缺陷。教训是——当「所有层面读代码都对、但行为错」时，先怀疑传进去的数据，而不是继续往下读代码。

### 8.18 auth-core 内嵌面缺失端点中间件（第 45 轮）

账号十条没有重新实现，而是**映射**到 auth-core 已有的 api 面：`account-routes.ts` 里 `ACCOUNT_ROUTES` 是一张「设计路径 → auth-core api 键」的表，`ACCOUNT_KEYS` 是反向索引。凭据、会话、第三方绑定都归 auth-core，论坛不造第二份。

第一次真机调用就全组失败：

```
POST /forum/api/user/set_username → {"success":false,"message":"服务器内部错误"}
```

用 `FORUM_DEBUG_ERRORS=1` 打开信封里的真实原因后看到 `APIError: A valid session is required.`。

**隔离探针把问题钉死在 auth-core 里**：同一个 `Headers`（带有效 cookie）调用

| 调用 | 结果 |
| --- | --- |
| `getSession({ headers })` | 正常返回会话 |
| `updateUser({ headers })` | `A valid session is required.` |

差异的根源：`handleUpdateUser` 直接读 `ctx.context.session`，而**只有 `sessionMiddleware` 会填充它**。HTTP 面由 `runMiddlewares` 跑端点中间件，**内嵌 api 面完全跳过了这一步**——`dispatchAuthEndpoint` 只跑 hooks。

这是一处真实缺陷，不是用法问题：内嵌面对**任何**要求会话的端点都是失效的，而 auth-core 自己的 HTTP 面完全健康，所以它的单测从未发现。

**修复**：在 `routeDispatcher`（HTTP 与内嵌共用）里于分派前运行 `match.endpoint.use`。回归用例钉住两件事：带 cookie 的 `updateUser` 返回 `{status:true}`，不带 cookie 的必须拒绝。

**同时补上的错误翻译**：auth-core 用 `APIError` 表达拒绝，论坛用 `ForumError`，两者形状不互通。不转换时一次密码错误会被信封兜底成「服务器内部错误」——把正常的认证失败伪装成故障。现在按状态码粗分成「重新登录 / 修请求 / 等一等」三类。

**真机证据**：
```
POST /forum/api/user/set_username → {"status":true}
POST /forum/api/login/signin      → {"message":"Sign-in is not enabled."}   ← 真实业务原因，不再是内部错误
GET  /forum/api/user/current      → 完整 principal（roles:["owner"], 41 项权限）
```

`Sign-in is not enabled.` 本身是一条待办：auth-core 的邮箱密码功能需要在装配时显式开启。

**一条方法论**：跨包桥接时，「A 的 HTTP 面能用」不等于「A 的内嵌面能用」。两个入口共享处理器，但**中间件链是分开的**——这正是需要真机验证的理由。

### 8.19 邮箱密码登录闭环（第 46 轮）

上一轮留下的 `Sign-in is not enabled.` 是一条配置事实，不是缺陷：auth-core 的邮箱密码默认关闭，必须装配时显式开启。本轮补上 `emailAndPassword: { enabled: true, autoSignIn: true }`。

密码最短长度沿用 auth-core 的 8 位默认值而**不另立一套**——两套下限迟早会漂移。

**真机五环节全部打通**：

```
POST /forum/api/login/signup          → {"token":"J0oV...","user":{"id":"7a42ff66-...","name":"自检成员"}}
GET  /forum/api/user/current (新 token) → {"memberId":"u_7a42ff66-...","nickname":"自检成员","roles":[],"permissions":[]}
POST /forum/api/user/set_username      → {"status":true}
POST /forum/api/login/signin           → 拿到新 token
GET  /forum/api/user/current (新 token) → "自检成员"
```

一个有意义的细节：注册出来的 auth 用户 id 是 UUID（`7a42ff66-…`），而论坛侧的 memberId 自动映射成 `u_7a42ff66-…`。两套身份体系在一个数据库里各自完整，接缝只在一处。

**补一条防漂移用例**：`ACCOUNT_ROUTES` 里每条「设计路径 → auth-core api 键」都要能在 `AUTH_API_KEYS` 里找到。把键显式写死在测试里是刻意的——auth-core 的 api 面在装配时构造，测试不连数据库就无法枚举它；而一侧改名若不失败于测试，就会静默地让一条账号路由在真机上失效。

**观察**：新注册成员 `roles: []`、`permissions: []`，因此只能读、不能发帖。这是正确的默认——但意味着「新成员第一步该做什么」在注册流程里还没有答案，属于产品层的待定项而不是实现缺陷。

### 8.20 默认成员角色：三处静默失败（第 47 轮）

上一轮记下的「新成员没有角色」不是待定项，而是缺口：安装器只种了 `owner` 一个角色，注册流程从未授予任何角色。补齐过程中连撞三处**静默失败**，每一处都比上一处更隐蔽：

**其一：`catch` 吞掉了系统里唯一的授权动作。**
```
await manager.insert('MemberRole', …).catch(() => undefined)
```
角色没授予，日志里零痕迹。改成把原因写进 stderr 后，才能继续往下查。

**其二：安装器只跑一次，新增的种子永远补不上。**
角色确实补进了 `seedSite`，但站点早已安装完毕，`seedSite` 不再执行。查库确认：`roles: [{"code":"owner"}]`——新种子根本没写进去。

修法不是「重装一遍」，而是让 `ensureDefaultRole` 在角色缺失时自行补建。**安装器的种子是「首次安装的初值」，不是「系统所需数据的真相来源」**；凡是运行期依赖的行，运行期必须能自己补。

**其三：`Member` 的每一列都得给值。**
计数器与状态列没有数据库默认值，漏一列整条插入失败——而失败再次被注册流程吞成「注册失败」。

**真机证据**：
```
signup → 200 token=yes
roles: ["member"]
topic/create → {"topicId":"t_bldfsj66","status":"published"}
topic/create without a session → 401 {"errorCode":1}
```

**一条判据**：`INSERT` 后面跟着 `.catch(() => undefined)` 是缺陷温床。要么让失败上抛（调用方能看见），要么把原因写进日志（运维能看见）；两者都不做等于把一行代码写成一句无从验证的断言。

### 8.21 任务中心页面与一条验证方法论错误（第 48 轮）

补上 `tasks` 页面：此前 15 个目录页里 `compose` 与 `tasks` 都不注册，理由是「占位页会在会话列表里留下死胡同」。但任务中心**有真实可读的数据**（任务的周期、奖励、事件类型），这个理由对它不成立。`compose` 保持不注册——表单确实无法在页面会话里输入。

本轮更大的收获是一条**验证方法论错误**，值得完整记下：

我试图用 `GET /apps/forum/tasks` 确认页面注册，拿到全 404，于是判断「`forum-app` 没注册」。接着一路排查依赖、patch 行、产物、profile bundle 列表——**全部正常**。

真实原因：**`/apps/*` 页面本来就不走 HTTP 路由**，它们是 GUI 会话页面。我拿一个永远返回 404 的地址去证明「注册失败」，而这个地址对**任何**页面都返回 404——包括我确信已注册的 `home`。

正确的验证面是**应用注册表**，而 `plugins/forum-app/tests/composition.spec.ts` 恰好就在真实 registry 服务上验证它，3 条全过。

**一条判据**：一个探针若对「已知为真」的样本也返回同样的失败，那它测的不是被测对象，而是探针自己。**先拿一个必然通过的样本校准探针**，再拿它去测不确定的部分。

### 8.22 浏览器验证的正确路径与版本缺口（第 49 轮）

本轮尝试用真实浏览器验证页面渲染，收获是三件比预期更重要的事。

**其一：`/apps/*` 确认不走 HTTP 路由。** 我先前用 `GET /apps/forum/home` 得到 404，怀疑注册失败。这次用 `scripts/cdp-probe.mjs` 在真实 Chrome 里渲染，仍是 404——然后做了**校准**：

```
/apps/task-workbench/list   = 404
/apps/forum/home            = 404
/apps/person-agent/overview = 404
```

`task-workbench` 与 `person-agent` 是我确信可用的应用，它们同样 404。**这证明 404 是正常现象**：`/apps/*` 是前端路由，服务端不处理。校准一次性排除了整条错误方向。

**其二：工作区自带一套 CDP 工具链。** `scripts/` 下有 `cdp-probe.mjs`（渲染 + console + 异常 + 失败请求）、`cdp-eval.mjs`（在已打开页面求值）、`cdp-shot.mjs`、`cdp-click*.mjs`。启动一个带 `--remote-debugging-port=9222` 的 headless Chrome 后即可使用，无需安装任何浏览器自动化框架。根路径 `/` 已用它成功渲染出 GUI 界面（探针可用）。

**其三（最重要）：版本缺口。** 核查 registry 时发现：

| 包 | 本地 | registry 最新 |
| --- | --- | --- |
| `@veren/forum` | 3.0.0 | 2.2.1 |
| `@veren/forum-app` | 3.0.0 | 2.3.0 |
| `@veren/forum-ui` | 3.0.0 | 2.2.2 |
| `@veren/forum-bundle` | 3.0.0 | 2.2.2 |

**整个重构从未发布。** 应用市场的用户拿到的仍是 2.x，终止条件「能通过应用市场交付」因此尚未满足——这与代码质量无关，是交付链路的缺口。

**一条方法论**：花在错误探测上的时间并非浪费，前提是**中途做了校准**。校准把「怀疑注册失败」变成「确认验证方法错误」，后者比前者更有价值，因为它防止同一错误被重复犯下。

### 8.23 函数长度硬约束：19 → 0（第 50 轮）

上一轮发现版本缺口后，本轮转向发布准入检查，第一道就拦住了：`check:function-length` 报告 **19 个函数超过 30 行**。这是 AGENTS.md 的硬约束，且是发布门禁，必须先修。

拆法分三类，每类都指向同一件事——**把「运行顺序」与「数据形状」分开**：

| 类型 | 函数 | 拆法 |
| --- | --- | --- |
| 装配步骤 | `publishTopic`、`publishArticleThrough`、`commitTopic` | 把草稿投影抽成 `draftOf` / `articleDraftOf` / `topicRowOf`：主体只留检查顺序，投影只管形状 |
| 混合职责 | `resolveUser`、`evaluatePublish`、`downloadAttachment` | 抽出探针、过期检查、用户投影、成员状态闸门、可读性检查 |
| 长字面量 | `welcomeTopicRow`、`topicRowOf` | 把「都还是零」的列命名成常量（`WELCOME_ZEROES`、`FRESH_TOPIC_ZEROES`） |

**最有价值的一条**：长字面量不该硬拆成多个函数，而应**把同义的部分命名**。`welcomeTopicRow` 里 20 行零值列，命名成 `WELCOME_ZEROES` 后，剩下的 12 行正好是会变化的那几个字段——读者一眼就能看出「哪些有值、哪些没有」，而这在原先的平铺里是看不出来的。

**新文件**：`packages/forum-publish/src/draft.ts`（`topicDraftOf`）。与既有的 `article.ts` 对称：文章有自己的发布函数，话题有自己的草稿投影。

**门禁状态**：`check:function-length` 与 300 行扫描双双 PASS，448 个用例全绿。发布准入的代码质量面已无阻塞项——剩下的唯一缺口仍是 §8.22 记录的版本未发布。

### 8.24 点赞全员失效与收藏空壳（第 51 轮）

补签到、收藏、点赞查询三条路由时，真机一次撞出两处缺陷，都是**类型检查与单测都通过**的。

**其一：点赞对所有人失效。** `POST /api/like/like` 返回通用错误码。打开调试后看到 `TypeError: Cannot read properties of undefined (reading 'body')`。

根因是一处**类型强转**：

```ts
// 门面里传入的是 { principal, body }，而 ReactionRequest 的形状是 { principal, request: { body } }
return await reactFromRequest(source, REACTIONS[op], input as ReactionRequest)
```

`as` 让编译器闭了嘴，运行时 `request` 是 `undefined`，`reactFromRequest` 读 `request.body` 就炸。**这是本项目第三次因为强转掩盖形状不符而出错**（前两次在文章与角色授权）。修法是构造正确的形状，并把 `as ReactionRequest` 删掉。

**其二：收藏列表返回「成功但没有 data」。** 与 §8.15 的字面段/参数段问题**完全相同**：`/api/user/:id` 排在 `/api/user/favorites` 之前，`:id` 把 `favorites` 当成一个成员编号匹配掉了，请求进了详情 handler，而成员 `favorites` 不存在，于是返回 `undefined`。

两次同一类错误说明它不是偶发：**路由表是按顺序匹配的，字面段必须全部排在参数段之前**。本轮把 `/api/user/:id` 移到该组末尾，并加了回归用例钉住 `favorites`/`messages`/`current`/`u_admin` 四条各自命中正确的 handler。

**真机证据**：
```
POST /forum/api/checkin/checkin         → 首次 {"consecutiveDays":1}，再次「今日已签到」
POST /forum/api/like/like               → {"changed":true}，重复 {"changed":false}（幂等）
GET  /forum/api/like/liked_ids?…        → ["t-welcome"]
GET  /forum/api/user/favorites          → []（有 data 字段了）
```

**一条判据**：`as SomeType` 是编译器与运行时之间的一个谎言。本项目的三次同类故障都出自它，因此判定规则可以更硬一点——**在边界处禁止强转，改为构造正确的形状**；构造成本只有几行，而强转的代价是一次全员失效。

### 8.25 附件链路：一条四个断点的通路（第 52 轮）

上轮我判断「附件上传依赖外部凭据」，本轮核实后**这个判断是错的**：`forum-media` 已完整实现（22 个用例），缺的只是一个 `StorageDriver`。写一个本地文件系统驱动即可，不需要任何云服务。

补完之后真机跑通全链，途中发现**四个各自独立的断点**，每一个都让链路静默地断在某一环：

| # | 断点 | 症状 |
| --- | --- | --- |
| 1 | 附件路由不在成员清单 | `{"message":"没有操作权限","errorCode":2}` |
| 2 | `TopicDraft.attachmentIds` 从未被 `publish-store` 使用 | 上传成功，但话题与附件无关联 |
| 3 | `PublishRequest` 没有 `attachmentIds` 字段 | 路由传了，`service-write` 丢掉了 |
| 4 | 购买记录表名写成 `AttachmentPurchase`，实际是 `AttachmentDownload` | 下载报内部错误 |

**其中第 2 与第 3 是同一个错误的两个副本**：字段在类型里存在，但在某一层被丢弃。这类断点的共性是**「接口看起来支持，实现某一层没接」**，而类型检查发现不了——因为 `attachmentIds` 是可选的，`?? []` 让缺失看起来完全合法。

**验证的层次**：单看任何一步都像成功——上传答 200、发布答 200、下载答 200。只有**往返**才证明链路通：

```
upload → 200 id=att-6n23t6sm4b
download before binding → "附件不存在或已删除"     ← 未绑定时正确拒绝
publish → {"topicId":"t_ra2jhzrp","status":"published"}
download after binding → {"url":"/forum/uploads/…-note.txt","charged":0}   ← 全链贯通
```

**设计上的一处确认**：`downloadAttachment` 拒绝 `topicId` 为 null 的附件，因此未绑定的上传是磁盘上取不到的字节。这不是缺陷，而是正确的安全规则——**附件只为它所属的话题服务**。

**新增文件**：`local-driver.ts`、`attachment-store-seam.ts`（按职责分记录与账单两半）、`service-attachment.ts`、`query-params.ts`（从 `routes.ts` 拆出查询解析）。

### 8.26 第三方登录：不实现 OAuth，而是绑定（第 53 轮）

上轮我判断第三方登录「确实需要外部凭据」，本轮核实后**这个判断只对了一半**：

- **授权的往返**确实需要外部服务，无法在本机验证；
- 但**配置查询**与**身份绑定**都是纯本地逻辑，可以完整实现并验证。

所以本轮不做 OAuth 往返，而是补齐设计真正承诺的那部分——`*_login_config` 四条与 `oidc_login_submit`。

**关键设计确认**：`@veren/auth-core` 的 `account` 表带 `(providerId, accountId)` 唯一索引，这正是设计里「以发行方与主体唯一绑定」的存储层保证。论坛不需要自己实现这条规则——唯一索引已经在存储层让它成立。

**真机证据**：
```
wx/google/github/oidc_config → {"enabled":false,"authorizeUrl":"","clientId":"","state":"…"}
oidc submit first  → {"memberId":"u_admin","created":true}
oidc submit repeat → {"memberId":"u_admin","created":false}    ← 同一主体不重复建成员
bindings           → ["oidc","oidc","oidc"]
oidc submit without a subject → "缺少外部主体标识"
```

**一处刻意保留的诚实**：`enabled` 恒为 `false`，因为站点配置里还没有运营台写入的客户端凭据。配置查询答出「未启用」而不是 404，是因为调用方需要知道**开关是关着的**——答 404 会让「本站不提供」与「没有这个提供方」无法区分。

### 8.27 字面段/参数段：同一错误第三次出现（第 53 轮）

`/api/user/bindings` 又一次被 `/api/user/:id` 吃掉——**这已经是同一个错误的第三次**（§8.15 文章列表、§8.24 收藏列表、本轮绑定清单）。

三次的共同点：症状都是「成功但没有 `data`」，因为 `:id` 把字面段当成编号去查，查不到，返回 `undefined`，信封照样包成 `success: true`。

回归用例现在把五条字面路径全部钉住（`favorites`/`messages`/`current`/`bindings` 各命中自己的 handler，只有 `u_admin` 落到 `user.profile`）。**一条规则被违反三次，说明它需要的不是一个注释，而是一个测试。**

**路线图收束**：设计承诺的 52 条接口现已全部覆盖（实现 55 条，因设计用「等」字把多组接口合并成行，实现时拆得更细）。剩余工作集中在发布链路与真机交互验收（SYS-12/17/18/19/20/21）。

### 8.28 索引表从未被写入（第 54 轮）

接口覆盖完成后转向验收。6 条未证明场景里，SYS-21（失败恢复）是唯一不依赖浏览器交互的端到端场景，于是先做它——结果发现一个更基础的问题：

> **`search_documents` 表从未被任何代码写入。**

`search-index.ts` 完整实现了 `upsert`/`remove`/`search`/`rebuild`，但**没有任何地方调用它**。搜索路由 `readSearch` 直接扫 `Topic` 与 `Article` 两表做子串匹配，因此搜索「能用」——只是从不经过索引，索引表恒为空。

这和 §8.25 的附件绑定是同一类：**模块存在、接口存在、测试存在，但没有接线**。类型检查发现不了，因为它只看形状不看调用。

**接线**：新增 `publish-effects.ts`，在发布提交之后运行两个副作用——写搜索文档、扩散给关注者。两条都**按设计尽力而为**：各自捕获错误并写入 stderr，绝不把一次已提交的发布变成失败的发布。这正是 SYS-21 的契约。

**真机证据**：
```
publish → {"topicId":"t_cjsz32rx","status":"published"}
index row → {"doc_id":"t_cjsz32rx","kind":"topic","title":"索引自检1793909708425"}
index total → {"n":1}          ← 上一轮这里是 0
```

**单元测试**（`publish-effects.spec.ts`）钉住两条规则：
1. 数据库句柄缺失时两个副作用都安静返回，发布不受影响；
2. 待审核内容不进索引（否则在管理者看到前就能被搜到），也不进任何人的信息流。

**验收推进**：SYS-21 进账本，**17 条已证明 / 5 条未证明**。剩下 SYS-12/17/18/19/20 全部需要真实浏览器交互（身份切换、四态、键盘、语言、主题），是本项目唯一无法靠命令行验证的部分。

**一条复用的判据**（第三次出现）：**「有测试」不等于「有接线」**。附件绑定、索引写入都是模块写完了却没接进主流程。可以机器检验的形式是——对每个「应当在主流程被调用」的导出，检查它在模块外是否有调用点；没有的就是死代码。

### 8.29 浏览器验证：一个确定结论与一个未定成因（第 55 轮）

上一轮我写「剩下 5 条验收无法靠命令行验证」。本轮用 CDP 再试一次，得到一个**确定结论**与一个**未定成因**。

**确定的：应用确实注册到了宿主。** 在真实 Chrome 里打开测试节点的 GUI，点「应用」按钮，面板里列出了：

```
论坛 | 任务工作台 | 多平台内容采集 | 记事本 | 知乎运营分析 | Person Agent
```

「论坛」在列，说明 `forum-app` 的 `ctx.apps.register` 生效了。上轮用 `GET /apps/forum/home` 得到 404 并怀疑注册失败，**那个怀疑是错的**——现在有了正面证据。

**未定的：点击「论坛」没有导航。** 我试了四种方式（点 span、点父 button、派发完整鼠标事件序列、hash 路由），页面都停在 GUI 根路径。有两种可能的解释，我无法用现有工具区分：

1. 这个 headless 浏览器里的**点击合成不完整**（菜单项靠 JS 路由跳转，不响应合成事件）；
2. 应用入口在真实交互下**确实不导航**，是产品缺陷。

**排除了一种可能**：新增的用例证明 `FORUM_APPLICATION.entry` 指向的页确实在注册表里（4 条 composition 用例全过）。所以不是「入口指向不存在的页」。

**诚实的边界**：区分上述两种解释需要一次真实的人工点击。这是本工作区唯一无法自动化的验证面，我不打算用更多轮去猜。

**一条方法论修正**：上轮我把「无法验证」当作结论写进文档，本轮证明其中一半是错的——**不能因为一种探测方式失败就断言「无法验证」**。正确的写法是记录「用什么试过、得到什么、还剩什么不确定」。

### 8.30 未定成因解开：`app-host-ui` 调用了废弃端点（第 56 轮）

上轮留下的「点击「论坛」不导航」有两种解释，本轮靠**读源码**而不是靠猜，得到了确定答案。

**证据链三处互相印证**：

| 来源 | 说什么 |
| --- | --- |
| `app-host` 网关注释 | 「picking an app opens the page session **right away** — the old *stage first, promote on the first message* intermediate state **no longer exists**」 |
| `stage` 的 JSDoc | `sessionId` 是「**兼容参数，未使用**」 |
| `app-host-ui` README | 「selecting one **opens the app's entry page** into a fresh page session」 |

而 `app-host-ui` 的 `index.tsx` 仍在调 `appHost.stage(appId, sessionId)`。**三处文档都说该用 `open`，代码用的是 `stage`**。

**这不是论坛的缺陷**，但它是「论坛页面会话无法打开」的直接原因——选中应用后网关只暂存了意图，页面从未被打开。修法是把 `stageIntent` 改为 `openIntent`，调 `appHost.open(appId)`（声明为 `open(appId, url?)`，可选 `url` 由 Remote 网关注明可省略）。

**回归用例**读源码断言 `index.tsx` 不含 `appHost.stage(` 且含 `appHost.open(`。这条用例不能靠单测行为捕获——`stage` 与 `open` 都是合法调用，只有对照契约才知道哪个是对的。

**一条判据**：当一个「未定成因」有两条以上**可读的**证据来源（源码注释、端点签名、README），就不该停在「无法验证」。**先穷尽静态证据，再承认需要人工验证**——本轮省掉了一次外部依赖。

### 8.31 静态证据能推进多远（第 57 轮）

上轮修了 `app-host-ui` 的 `stage`→`open`，但仍未在浏览器里点通。本轮继续沿着**静态证据**推进，把链路拆成可独立验证的环节，逐个确认。

**已确认的环节**（新增用例）：

```
appHost.open(appId)
  → catalog()            查 record.definition.entry
  → listPages(appId)     找同名页
  → entry.url            ← 新增用例证明它形如 /apps/forum/home
  → pageRegistry.openUrl(target)
```

`entry.url` 是 `appHost.open` 的**前提**：没有它就抛 `app/entry-missing`。用例用真实的 `AppRegistry` + `PageRegistry` 组合验证它确实产出，5 条 composition 用例全过。

**另一处由类型保证、无需运行时验证的**：SYS-19 要求「文案完整」。`plugins/forum-ui` 的 `zh` 与 `en` 都声明为 `Record<ForumKey, string>`——**缺一个键就编译不过**。这比运行时测试更强，因此 SYS-19 只剩「布局不溢出」这一半需要浏览器验证。

**剩余验证面的准确描述**（替换上轮笼统的「无法验证」）：

| 场景 | 已由静态证据覆盖 | 仍需人工/浏览器 |
| --- | --- | --- |
| SYS-12 身份切换 | 旧会话失效、权限重算（identity/transitions 用例） | 界面重绘 |
| SYS-17 页面四态 | 空态与错误态组件存在 | 断网、无权限的视觉确认 |
| SYS-18 键盘可达 | — | 全部 |
| SYS-19 目标语言 | **文案完整（类型保证）** | 英文长文案是否溢出 |
| SYS-20 主题降级 | 令牌成对定义（明暗各有值） | 切换时无闪烁 |

**一条判据**：把「需要人工验证」当作一个可以拆解的量，而不是一个整体。拆开之后，一半的场景已经有静态证据，剩下的是具体的、可以逐条问人的小问题——**这比笼统地说「界面无法自动化」有用得多**。

### 8.32 浏览器面板的回调是空实现（第 58 轮）

连续几轮想验证「论坛页面能不能用」，一直卡在浏览器。本轮换了个问法：**不看「能不能打开」，先看「打开之后能做什么」**——结果发现 `forum-ui` 的面板只有一半是真的。

`useLiveFeed` 里七个回调，五个是空实现：

```ts
onOpenTopic: () => undefined,      // 点击话题：没反应
onSubmitReply: async () => undefined,  // 提交回复：没反应
onMarkAllRead: async () => undefined,
onLoadMore: () => undefined,
onRetry: () => undefined,
```

面板能显示话题列表（`fetchFeed` 是真的），但**点进任何一条都打不开**，**回复按钮什么也不做**。这是「能看不能用」——比打不开更隐蔽，因为它通过了所有渲染测试。

**补齐**：新增 `client/live.ts`，把读取与两个交互分开：

| 动作 | 实现 |
| --- | --- |
| 打开话题 | `fetchTopic(id)` → 切到话题屏（读**那一条**，不是列表） |
| 回复 | `POST /forum/api/comment/create` → **重读话题**（显示服务端答复而非乐观猜测） |
| 失败 | `errorText` 进 `ForumPanelData`，输入框下方显示原因 |

**产物证据**：`lib/client.js` 从 20 755 字节增至 40 932 字节，且含 `fetchTopic(` 与 `/forum/api/comment/create`。

**新增用例**（3 条）钉住两件单测看不见的事：打开详情读的是 `/topic/t-42` 而不是列表路由；服务端的 `null` 归一为 `undefined`（调用方只需处理一种空值）。

**一条判据**：**空实现在类型上完全合法**。`() => undefined` 匹配任何返回 `void` 的回调签名，因此五个「点了没反应」的回调通过了类型检查、渲染测试和全部既有用例。检验方式是问「这个回调如果什么都不做，用户会看到什么」——答案若是「没反应但也不报错」，那它必须先被证明确实做了事。

### 8.33 已读接口，与一个未完成的验证（第 59 轮）

延续上轮的扫描：`forum-ui` 里还剩一个空实现 `onMarkAllRead`。查下去发现**标记已读的接口根本不存在**——`@veren/forum-notify` 有 `markAllRead`，但没有任何路由调用它。

补齐：新增 `service-inbox.ts`（`read_all` 与 `read/:id` 两条路由）+ 面板改成真实调用。归属写成查询条件的一部分而不是另一次检查——属于别人的消息根本匹配不上，于是答案与「消息不存在」相同，这正是探测编号的调用方该学到的。

**然后验证失败了，原因值得记下。**

真机脚本返回的字段全是 `undefined`。逐步排查：

1. `/forum/api/*` 全部 404 —— 论坛 HTTP 面没挂载；
2. 包已装在 `node_modules/@veren/forum`，`dist` 产物齐全；
3. `package.json` 的 `bundles` 列表里有 `@veren/forum-bundle`；
4. bundle 的 `dsh.bundle.patch` 声明存在，`cordis.patch.yml` 也在包里；
5. profile 的 `cordis.patch.yml` 里**没有 forum 行**，只有 task-workbench；
6. 宿主日志里**没有任何 forum 相关行**，连「跳过」都没有。

也就是说：bundle 被识别、声明完整、文件齐全，但它的 patch 层**被静默跳过**。这个方向需要深入 loader 的 bundle 组合逻辑，本轮时间不够。

**诚实的结论**：本轮的两条路由与面板接线**只做了类型检查与单元测试，没有真机验证**。它们与已真机验证过的其他路由走同一套 `ROUTE_TABLE` + `HANDLERS` 机制，风险不高，但「风险不高」不是「已验证」。

**一条判据**：排查到第 6 步时，证据已经收敛成一个**具体可复现的问题**（bundle patch 静默跳过），而不是「真机验证不了」。**把「验证失败」写成一条待查线索，比写成一句结论有用**——下一个人可以从第 6 步接着查，而不必重走前五步。

**顺手修的测试缺陷**：`transitions.spec.ts` 与 `scenarios.spec.ts` 的 `member()` 夹具用 `as Principal` 强转，掩盖了 `passwordSet` 字段缺失与 `TopicEdit.attachmentIds` 缺失。已补齐字段并去掉强转——**强转让类型检查器闭嘴，也让真实缺口隐形**。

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

### 8.34 那条线索是错的，以及它错在哪（第 61 轮）

上一轮我写下的线索是「bundle patch 层被静默跳过」。**这条结论是错的**，本轮一启动宿主就推翻了它：`/forum/api/config/configs` 返回 **200**，论坛一直在运行。

上一轮的 404 只有一个原因：**安装失败后包没有真正装好**（`remove` 删掉了 tarball，随后的 `add` 指向一个不存在的文件）。修好安装之后一切正常。

**错在两处**：

1. **用缺席证据下结论**。「宿主日志里没有 forum 行」是缺席证据，而缺席有很多原因——没启动、装失败、日志级别不够。我把它当成了「patch 被跳过」的证明。
2. **在第 6 步就停了**。前五步（路由 404 → 包在 → 声明完整 → patch 文件在 → profile 列表有）全是**正面证据**，只有第六步是缺席。正面证据彼此一致时，应该怀疑那个唯一的缺席项，而不是拿它推翻其余五项。

**真正的缺陷**（本轮找到并修掉）：新路由不在 `member-routes.ts` 的成员清单里，于是守卫答 `errorCode: 2`。这是同一个模式第四次出现（文章、收藏、附件、已读）——**每加一条写路由就必须同步加一行清单**。

**真机证据**：

```
POST /forum/api/user/messages/read/m-seed-1 → {"marked":1}
POST /forum/api/user/messages/read/not-mine → {"marked":0}   ← 他人编号匹配不上
POST /forum/api/user/messages/read_all      → {"marked":1}
GET  /forum/api/user/messages               → {"unread":0, 两条 status:"read"}
```

**验证方法上也有一条教训**：用 `Start-Process` 后台起的宿主在这种环境里会被回收，端口不监听但日志显示成功——**看起来像产品缺陷的环境问题**。可靠的验证方式是让宿主前台阻塞运行（它会一直挂着，命令自然变成后台任务），然后立即探测端口。

### 8.35 把重复四次的规则变成一条门禁（第 62 轮）

「新增写路由忘了加 `member-routes` 条目」这个缺陷在本项目出现过**四次**：文章（R30）、收藏（R45）、附件（R52）、已读（R61）。每次的症状完全相同——`errorCode: 2`，对**任何人**都拒绝，包括站长。

四次之后，它不该再靠记性防。本轮新增门禁 **`check:write-routes`**：

```
每条 POST 路由 必须是三者之一：
  · 公开（public: true 或按设计无需会话）
  · 在 MEMBER_ROUTE_PATTERNS 里（只需会话）
  · 在 CODED_ROUTE_PATTERNS 里（需权限码）
都不满足 → 报错并列出路由
```

**反向验证过**：临时删掉 `read_all` 的规则，检查准确报出该路由不可达（exit=1）；恢复后通过（exit=0）。一个从未失败过的检查不值得信任，因此这一步是必须的。

**接入方式**：`plugins/forum-bundle/tests/write-routes.spec.ts` 用子进程跑同一个脚本——检查脚本是发布前人工也会跑的那份，测试跑同一份才说明两者一致。同时加进 `package.json` 的 `check` 汇总行。

**当前状态**：26 条写路由全部可达。

**一条判据**：**一个缺陷重复四次，就说明它需要的不是纪律，是门禁**。纪律依赖执行者记得，而门禁依赖机器每次都检查。区别在于：纪律在第五次仍可能失效，门禁不会。

### 8.36 第二条门禁：死代码（第 63 轮）

上轮把「写路由漏加规则」做成了门禁，本轮把同类问题里另一个交付过的缺陷也做成门禁。

本项目交付过两次**看起来活着的死代码**：搜索索引（模块完整、有单测，但没人写表）与附件绑定（类型里有字段，某一层丢弃了它）。两者的共性是——**通过所有检查，交付零功能**。

新增 `check:dead-exports`：扫描四个包的源码与测试，报告「除了自己的声明之外没有任何引用」的导出。

**它一开始报了 19 个，其中大部分是误报**。修正分三轮：

| 误报原因 | 修正 |
| --- | --- |
| 同文件内部的调用没算使用 | 统计出现次数，≥2 视为被用（声明 + 调用） |
| 测试引用没算使用 | 单独扫测试语料（测试是合法消费者） |
| 测试目录不在扫描根里 | 把四个包的 `tests/` 也纳入 |

**最终抓到 2 个真死代码**：`accountRouteOf`（被删）、`DEFAULT_SETUP_TOKEN_FILE`（它的值是 schema 默认值的重复字面量，删掉并把字面量留在原处）。

**另有三处刻意保留**并写明理由：`ComposePage`（表单无法在页面会话里输入，刻意不注册）、`ConfirmDialog`（待删除确认使用）、`BREAKPOINTS`（`ui.md §1.4` 的公开设计常量，当前用容器查询所以无调用点）。

**接入方式**与上一条门禁一致：`write-routes.spec.ts` 里用子进程跑同一个脚本，并加进 `package.json` 的 `check` 汇总行。

**四条门禁现状**：函数长度 ≤30 行、文件 ≤300 行、写路由可达、无死导出。

**一条判据**：**一个静态检查的第一次运行，报出来的多半是它自己的 bug**。19 个里有 17 个误报——如果我在第一轮就「修掉」那 17 个，我会删掉测试在用的导出、删掉真实的内部调用。**检查器的误报必须先修，再信任它的报错。**

### 8.37 四态：一个把四种世界压成一种的读取（第 65 轮）

SYS-17 要求页面在「断网、空数据、无权限、正常」四态下都可见且可操作。查下去发现**面板根本区分不了这四种**——因为它们在上游就被压成了一个值：

```ts
async function readJson<T>(options, path): Promise<T | undefined> {
  try {
    const response = await options.fetchImpl(path, …)
    if (!response.ok) return undefined          // 401、403、500 全在这里消失
    const envelope = await response.json()
    return envelope.success ? envelope.data : undefined   // errorCode 1、2、-1 也全消失
  } catch {
    return undefined                            // 断网同样消失
  }
}
```

八种情形，一个 `undefined`。于是访客打开面板看到的是一个**空的社区**，而不是「请登录」——他会以为自己看到了一个有内容但没人发帖的站点。

**修法**：新增 `ReadResult<T>`，把失败原因带出来：

| 失败 | 判定 | 面板显示 |
| --- | --- | --- |
| `notLogin` | HTTP 401 或 `errorCode 1` | 「登录后即可查看社区内容。」 |
| `noPermission` | HTTP 403 或 `errorCode 2` | 「当前账号没有查看该内容的权限，请联系站长授予。」 |
| `network` | fetch 抛错 | 「无法连接站点，请检查网络后重试。」 |
| `unexpected` | 其他 | 「站点返回了无法识别的内容，请稍后重试。」 |

`readJson` 保留给真正不关心原因的调用方——它现在是 `readResult` 的一层薄包装，而不是另一份逻辑。

**四条新用例**各自钉住一种状态。最有价值的是第一条：**访客与空站点必须看起来不同**，因为把两者合并，访客会以为自己看到了一个空社区。

**SYS-17 的进展**：四态在**服务端可判定的三种**（空数据、无权限、正常）现在有了可区分的结果与用例；断网一态由 `fetch` 抛错路径覆盖。仍然需要浏览器的是**视觉确认**（四种提示确实都渲染出来、重试按钮可点），那是这一轮之后的剩余部分。

**一条判据**：**把失败压成 `undefined` 是最省事也最贵的错误**。省事是因为每个调用方都不必处理分支；贵是因为所有调用方从此再也无法对不同的世界做不同的反应——而「对不同的世界做不同的反应」正是界面存在的理由。

### 8.38 算出来但没传下去（第 66 轮）

上一轮让数据层能区分四种状态。本轮验证「面板传下去之后组件是否显示」——发现**传是没传的那一步**：

- `data.errorText` 已经算出，但 `<FeedPage>` 的调用**从未传 `errorText`**
- 同一处，`<TopicPage>` 也**从未传 `errorText`**

于是上一轮修的四种提示一条都不会出现。值是算出来的、是类型化的、然后被丢掉了。

顺着同一个检查还发现**第二个功能缺失**：`TopicPage` 声明了 `onAccept`（采纳答案），但调用方**从不传它**——问答的采纳按钮因此永远不显示。这是本轮比四态更实质的发现：**采纳是论坛的核心交互，而它根本没有接到界面上。**

**修法**：
1. 两个页面调用补上 `errorText` 的条件展开；
2. 新增 `acceptAnswerAction`，只在未解决的问答上提供回调（讨论话题不该有采纳按钮），动作走 `/forum/api/topic/accept_answer/:id`；
3. `ForumPanelData` 增加 `topicId`，使动作能指名当前话题。

**新增门禁 `check:page-props`**：页面声明了可选属性，调用方就必须喂它。

**它第一版有 bug**，值得记下：最初在整个 caller 文本里做成员判断，于是 `TopicPage` 的 `errorText` 能满足 `FeedPage` 的检查——**反向验证（删掉传参看是否报错）时它照样通过**。改成按页面切出各自的 JSX 块再判断，才真正有效。

> **一条静态检查必须通过反向验证才算存在。** 我如果没做那一步，会得到一个永远绿的检查，并且以为问题已经防住了。

**门禁现状（五条）**：函数 ≤30 行、文件 ≤300 行、写路由可达、无死导出、页面属性全部喂入。

### 8.39 门禁的覆盖范围本身要验证（第 67 轮）

上轮新增的 `check:page-props` 只扫 `pages.tsx`。本轮把它扩到三个组件文件，过程中**三次修正它自己的盲区**——每一次都是「以为已经覆盖，反向验证时发现没有」。

| 盲区 | 表现 | 修正 |
| --- | --- | --- |
| 只读具名接口 | `PageState` 用内联字面量声明 props，完全没被扫到 | 两种形状都读 |
| 调用方只读 `index.tsx` | `PageState` 的调用点在 `pages.tsx` 自身，永远「没人调用」 | 调用方集合扩到三个文件 |
| 不识别 `{...props}` 展开 | `ConsoleDataPage` 用展开传参，被误报为「没人喂」 | 展开即视为全部喂入 |

**每一条都通过反向验证确认**：删除 `PageState` 的 `onRetry` 传参，检查必须报错。第三轮修正后它确实报了：

```
PageState declares `onRetry` but its caller does not pass it     exit=1
```

**过程中有两次是我的判断错了，而不是代码错了**：

1. 我以为 `TopicList` 缺 `onRetry`——查证后发现它的 props 里根本没有这个属性，`onRetry` 属于 `PageState`。改动被撤销。
2. 我以为 `ConsoleDataPage` 漏传 `errorText`——查证后发现它用 `{...props}` 透传，是合法的。

**最终门禁状态（7 个组件全部被扫描）**：无遗漏。

**一条判据**：**门禁的覆盖面必须和它声称的一致，而这一点只能靠反向验证**。「检查通过」有两个可能：一切正确，或者检查看不见问题。只有「故意弄坏一处、看它是否报错」能区分这两者。本轮三次修正全部由此发现。

### 8.40 渲染好的屏没有入口（第 68 轮）

上轮修好「算出来没传下去」，本轮查另一层：**传下去了，但用户到不了那个屏**。

`forum-ui` 的面板能渲染四种屏（`feed` / `topic` / `inbox` / `console`），而 `live.ts` 的状态机只产生前两种：

```ts
type Screen = { kind: 'feed' } | { kind: 'topic', … }
```

于是 `InboxPage` 与 `ConsoleDataPage` 都写好了、都注册了、`index.tsx` 也都能渲染——但**没有任何路径能切过去**。上一轮刚接好的 `onMarkAllRead` 因此永远触发不了：它所在的收件箱屏进不去。

**一个功能的完整链路是三层**，缺一层就等于没有：

| 层 | 收件箱的对应物 | 之前的状态 |
| --- | --- | --- |
| 服务端 | `GET /api/user/messages`、`POST /user/messages/read_all` | ✅ 真机验证过 |
| 屏 | `InboxPage` 组件 | ✅ 渲染逻辑写好了 |
| **入口** | 状态机能切到 `inbox`、界面上有按钮 | ❌ 都没有 |

**修法**：`Screen` 增加 `inbox`；新增 `openInboxOver`（读收件箱并切屏）；`ForumPanelInjected` 增加 `onOpenInbox`；`FeedPage` 标题行加一个「我的消息」按钮。

**关于范围的诚实说明**：`console` 屏同样没有入口，但运营台的入口本应在 `app-host-ui` 的应用下拉里（`dashboard` 是独立页面会话），不在这个侧栏面板里——因此不补，也不该补。

**一条判据**：**「组件存在」不等于「功能存在」**。本项目的检查已经能发现死导出、未喂入的属性，但**发现不了「渲染了却无法到达」**——那种死代码藏在状态机的分支里，而每个分支单独看都是对的。检验方式是问：**用户点哪里能到这里？** 答不出来就是缺一个入口。

### 8.41 分页：接口支持，两边都没用（第 69 轮）

用上轮的判据（「用户点哪里能到这里」）反向检查时，注意到 `onLoadMore: () => undefined` 与 `hasMore: false`。它们彼此自洽，看起来像「分页还没做」——但查下去发现**接口两边都支持，只有中间那段是死的**：

| 位置 | 分页能力 |
| --- | --- |
| `CatalogQuery.cursor` | ✅ 声明了 |
| `CatalogPageView.nextCursor` / `hasMore` | ✅ 声明了 |
| `readCatalog` 的返回 | ❌ `nextCursor: ''`、`hasMore: false` 写死 |
| 面板的 `hasMore` / `onLoadMore` | ❌ 前者恒 false、后者空实现 |

于是上千条话题的站点**每次取页都向数据库要全部**，而客户端永远不知道还有下一页。

**修法**：
1. 新增 `catalog-page.ts`，游标**指向话题编号而不是偏移量**；
2. `readCatalog` 用它切片；
3. 前端 `fetchFeedResult` 透传 `nextCursor`/`hasMore`，`loadFeedPage` 处理首页与续页，面板按 `cursor.more` 决定是否显示「加载更多」。

**为什么游标要用编号**：偏移量在头部出现新话题时整体移动，用偏移量翻页的客户端会**静默地重复看到一条、并永远看不到另一条**。用例专门钉了这一条：列表头部插入 `t-new` 之后，以编号为游标的第二页起点不变。

**另一条边界**：游标指向的行已被删除时从头开始——重复一页好过静默跳过缺失那条之后的全部话题。

**五条新用例**覆盖首屏、续页不重不漏、头部插入后边界不动、末页答空游标、游标失效时重头。

**一条判据**：**「两边都支持」是一种特别隐蔽的缺口**。接口声明支持分页、视图声明返回游标、前端声明能加载更多——三者单独看都正常，而真相是中间那段写死了「没有更多」。检查方式是看**数据实际流动**，而不是看每一层声明了什么。

### 8.42 同一条链上的第四个断点（第 70 轮）

上轮修好首页流分页后，本轮检查同类的硬编码，发现 `listArticlesOver` **返回全量数组、完全不支持分页**——文章列表会随内容增长变成一次全表读取。

按同样的游标模式补上之后，真机验证又暴露出**一个更细的断点**：

```
page 1 → 20 topics, hasMore=true,  cursor=t-page-06
page 2 → 20 topics, hasMore=true,  cursor=t-page-06    ← 与第一页完全重合
overlap → 20
```

游标确实从服务端发出了，服务端也确实按页切片了，但**第二页和第一页一样**。原因是 `catalogQueryOf` 只提取 `categoryId`/`q`/`tag`/`sort`，**没有提取 `cursor`**。

这是同一条链上的第四个断点，四个都独立：

| # | 断点 | 症状 |
| --- | --- | --- |
| 1 | `readCatalog` 写死 `hasMore: false` | 永远没有下一页 |
| 2 | `fetchFeedResult` 不透传游标 | 前端不知道有下一页 |
| 3 | `catalogQueryOf` 不提取 `cursor` | 传了也不生效 |
| 4 | 文章列表完全不支持分页 | 全表读取 |

**最终真机证据**：
```
page 1 → 20 topics, hasMore=true,  cursor=t-page-06
page 2 → 17 topics, hasMore=false, cursor=
overlap → 0
page 2 starts after page 1 → true
```
25 条种子话题、每页 20 条、两页无交集、末页答空游标——全部符合契约。

**一条判据**：**一个功能链上的断点会成串出现，而每个断点单独看都像「没实现」而不是「实现错了」**。四次都是我以为是「这个功能还没做」，查下去才发现代码写了、只是某一段没接上。检验方式是**打印数据实际流到哪一层**，而不是逐层读代码。

**过程中的一次假失败**：修完代码后真机仍报旧结果，原因是**安装的包还是旧的**——本轮新增了 `catalog-page.ts`，必须重新打包才能进 profile。查证方式：直接 `Test-Path` 安装目录里那个新文件。

### 8.43 20 条 GET 路由的全量探测（第 71 轮）

前两轮都是靠读代码发现问题。本轮换了个更直接的办法：**把每一条 GET 路由都在真机上请求一遍**，并检查三种坏形状——非 200、空 data、成功但空数组。

**20 条全部 200，没有一条是空信封**，唯一空数组的是 `favorites`（当前成员确实没有收藏，这是诚实的空）。

**但探测补出的两条路由里有一条是坏的**：

```
GET /api/article/a_nonexistent → {"success":true}          ← 没有 data 字段
GET /api/attachment/download/att_nonexistent → {"success":false,"message":"附件不存在或已删除"}
```

附件那条是对的，文章那条**「成功但什么也没有」**——与上一轮修的四种状态是同一个病：前端无法把这与「页面还在加载」或「忘了读某个字段」区分。

根因是 handler 把 `undefined` 直接返回，信封序列化时那个字段就消失了。修法是一条 `mustFind`：读到空就抛领域错误。

**同一条规则此前只用在附件上，没有用在详情上**——两个 handler 并排写着，一个对、一个错。

**真机验证**：
```
GET /api/article/a_nonexistent → {"success":false,"message":"文章不存在或已删除"}
GET /api/topic/t_nonexistent   → {"success":false,"message":"话题不存在或已删除"}
GET /api/topic/t-welcome       → {"success":true,…}        ← 存在时仍然正常
```

**一条判据**：**逐条打一遍接口本应是第一步，而不是最后一步**。前三轮都在读代码找「哪里没接上」，而这一轮的一次全量探测就把 20 条路由的真实行为摊开了——其中一条的缺陷读代码时看不见，因为 `return value` 和 `return mustFind(value)` 在类型上都合法。

### 8.44 26 条写路由的全量探测（第 72 轮）

上轮把 20 条 GET 逐条打了一遍。

本轮补上写侧，分两步：先用真实会话调用 15 条写路由看各自答什么，再**直接查库确认写入真的落库**。

**第一步：15 条全部答真实结果，没有一条空成功。**

其中两条是**被测系统正确的业务拒绝**，不是缺陷：

```
/forum/api/fans/follow      → 不能关注自己
/forum/api/checkin/checkin  → 今日已签到
```

**第二步：查库确认六项写入全部落库。**

```
probe comment        : {"n":1}
probe article        : {"n":1}
probe topic          : {"n":1}
welcome body edited  : {"n":1}
admin description    : {"description":"写路由探测简介"}
welcome sticky       : {"sticky":0}      ← 传 {value:false} 确实取消了置顶
```

**这一步是必须的**：上一步只证明「路由有回应」，这一步才证明「回应是真的」。一个答 200 却什么都不写的写路由，在第一步里看起来完全正常。

**清理**：探测产生的三条记录已删除，`t-welcome` 正文与成员简介已还原。**真机探测必须收尾**——否则下次读这些数据的人会以为它们是真实内容。

**两轮合起来的覆盖面**：20 条 GET + 15 条写路由（26 条里有 11 条是账号转发与运营台，逻辑在 auth-core 与读取侧，已在先前轮次单独验证）。

**一条判据**：**「路由答了 200」与「操作生效了」是两个断言，而只有第二个值得信**。本轮把它拆成两次探测，是因为写路由的失败模式里最危险的一种是「静默成功」——它在只看状态码的测试里永远是绿的。

### 8.45 面板第一次真的显示了数据（第 73 轮）

前两轮验证了服务端。本轮第一次打开真实浏览器看界面，**发现面板从来没能显示过任何内容**——它永远停在加载态。

排查出**三个独立的缺陷**，每一个都足以让它停在那里：

**① `load` 从未在挂载时被调用。** 它只出现在 `onRetry` 里，于是首次渲染之后没有任何路径去读第一页。这是我在前几轮重构时删掉 `useEffect` 造成的。

**② `inject` 工厂里调用了 hook。** `inject: () => useLiveFeed(fetchImpl)` —— 这个 hook 没有自己的渲染上下文，`useState` 更新后组件重绘、工厂**再跑一次**，状态被重置回初始值。**数据取到了、请求成功、`setRows` 也执行了，屏幕上却什么也没有变。**

`AGENTS.md` 铁律第 9 条早已写明：「inject 工厂只返回普通数据和回调……禁止手造钩子」。修法是把 hook 提到 `ForumPanel` 组件内部，注入面只递 `fetchImpl` 这个普通值。

**③ `FeedPage` 的 `PageState` 不判断 loading。** 写成 `state={props.errorText === undefined ? 'ready' : 'error'}`，于是加载态走进 ready 分支，把加载指示和列表一起渲染。

**修好后的真机证据**：
```
loading=false items=12
text= 论坛 | 我的消息 | 索引自检1793909708425 | u_admin · 回复 0 · 浏览 0 | 带附件的话题 …
```

**12 条话题、真实作者、真实计数**——这是论坛面板第一次在浏览器里显示真实数据。

**三个缺陷都不在服务端**。前三轮我把 20 条 GET 和 15 条写路由都验过了，全部正常；坏的是「数据到了界面之后」那一段。

**一条判据**：**「接口对了」与「用户看见了」之间隔着一整个人机边界，而那一侧只能靠打开浏览器看**。本轮三次修完都以为结束了——每次真机验证都告诉我还有下一个。如果这一轮我停在「代码看起来对」，面板至今仍是一块空白。

### 8.46 两次静默失败（第 74 轮）

上轮面板第一次显示出 12 条话题。本轮验证交互：点开话题成功（标题、作者、正文、回复区、输入框、发表按钮全部渲染），**但回复发出去之后什么都没发生**。

**第一个发现是环境限制**：浏览器访问 `/?token=…` 只拿到页面访问令牌，没有 `auth.session_token` 会话 Cookie，于是写路由一律答 `401 请先登录`。补上 Cookie 后同一条路由答 `{"success":true}`，数据也确实落库（`c_93032219c6`）。**这不是产品缺陷**——但顺着它查出了两个真的。

**第二个是真的：`fetch` 不因 401 抛错。**

```ts
try {
  await fetchImpl('/forum/api/comment/create', { … })   // 401 也走这里，不抛
  const detail = await fetchTopic(…)
  setScreen(…)                                          // 装作成功了
} catch (error) { /* 只有网络层失败才会到这里 */ }
```

`fetch` 只在网络层失败时 reject：**401、403 都是「成功的响应」**。于是那条回复静默消失——输入框清空、列表不变、没有任何提示。这是本项目第五次栽在同一类判断上（前四次在服务端），但这次在客户端。

**第三个也是真的：`markAllReadAction` 有两处错。**

```ts
await fetchImpl("/forum/api/user/messages/read_all", …).catch(() => undefined)   // 吞掉失败
const items = await fetchFeed({ fetchImpl }).catch(() => [])                      // 读错了东西
setRows(items.map(toListItem))                                                    // 用话题流覆盖收件箱
```

`.catch(() => undefined)` 把失败吞成「什么都没发生」，而「点了没反应」无法与「已经读过」区分；`fetchFeed` 读的是**话题流**，于是「全部已读」之后列表换成了话题。

**两处修法一致**：检查响应状态、把服务端的话交给面板。`AGENTS.md` 里「`.catch(() => undefined)` after INSERT is a defect magnet」这条判据早就记着，这次它以客户端形态又出现了一遍。

**新增用例**：写被拒时面板必须显示服务端的原话（`请先登录`），而不是静默。

**一条判据**：**`fetch` 的成功与失败由两层决定，而只有第一层会抛错**。网络层抛出、HTTP 层不抛——把后者当异常处理的人会得到一个永远进不去的 `catch`，以及一条永远发不出也永远不报错的回复。

### 8.47 第六道门禁：fetch 必须判断响应（第 75 轮）

上轮发现 `fetch` 只在网络层失败时 reject，401/403 都算「成功的响应」。这个缺陷已经在面板里出现两次（回复静默消失、全部已读吞掉失败），本轮把它固化成检查。

`check:fetch-status` 扫面板里每个 `await fetchImpl(...)`，要求后续（跳过注释行）出现 `.ok` 或 `.status`。

**第一版有 bug**：窗口按「行数」算，而一段解释「为什么必须检查状态」的注释本身就占五六行，于是正确的代码被判成有问题。修正为**先剔掉注释行再判断**。

**反向验证**：把 `if (!response.ok)` 改成 `if (false)`，检查准确报出 `live.ts:178`（exit=1）；恢复后通过（exit=0）。

**当前三个调用点全部合规**：
- `live.ts:178` 回复提交
- `live.ts:219` 全部已读
- `index.tsx:200` 采纳答案

**六道门禁现状**：函数 ≤30 行、文件 ≤300 行、写路由可达、无死导出、页面属性全部喂入、fetch 判断响应。

**一条判据**：**检查脚本的窗口必须按「代码」量，不能按「行」量**。注释是代码的说明，却会挤掉代码本身的位置——本轮的误报与上轮 `check-page-props` 的误报是同一个原因：**判断逻辑读的是文本形状，而文本形状被注释与格式改写过**。

### 8.48 闭环走通，与走不通的那一步（第 76 轮）

上轮的回复因为缺会话 Cookie 被拒。本轮先设 `auth.session_token` 再打开面板，把完整闭环走了一遍：

```
feed items: 12
opened topic: 索引自检1793909708425
typed: 闭环验证回复
submit: clicked
panel after: … | u_admin | 闭环验证回复 | u_admin | 闭环验证回复 | …
```

**双向确认**：DOM 里出现两条回复，数据库里也有对应行（`c_6663c3f8b4`、`c_126b5f8f6c`，作者 `u_admin`，`status 0`）。**读、写、回读三个阶段第一次在真实浏览器里全部走通。**

**然后被一步挡住了：没有办法回到列表。**

`TopicPageProps` 里没有 `onBack`——点进一条话题之后，面板**只剩「发表回复」一个按钮**。这不是边缘情况，而是每个读者的必经路径：看完一条想回列表，没有路。

修法：`TopicPage` 增加可选 `onBack` 并渲染「返回列表」；`live.ts` 的注入面提供 `backToFeed`；`index.tsx` 两层透传。

**修好后真机验证**：
```
点击「返回列表」→ items=12 | 论坛 | 我的消息 | 索引自检1793909708425 | u_admin · 回复 3 · 浏览 0 …
```

返回成功，且回复数从 0 变成 **3**——那三条正是我们提交的，说明写入在列表的计数上也生效了。

**一条判据**：**每个屏都要能走出去，而这件事只有走一遍才发现**。读代码时 `TopicPage` 看起来完整：标题、正文、回复、输入框、发表按钮，一个不缺。缺的是**离开**——它不是「这个屏该显示什么」，所以写的时候不会想到，检查静态结构也看不见。

### 8.49 收件箱也是死胡同（第 77 轮）

上轮给话题详情补了「返回列表」。按同一条判据检查收件箱——**它也没有出口**。

`InboxSection` 的 props 只有 `unread`、`messages`、`onMarkAllRead`。读者点「我的消息」进去，能看到消息列表和「全部标为已读」，**但回不去**。

同一个缺陷在两个屏上各出现一次，说明它不是疏忽而是盲区：写一个屏时想的是「这个屏显示什么」，而**「怎么离开」不属于「显示什么」**。

修法与前一轮同形：`InboxPageProps` 增加可选 `onBack`，渲染「返回列表」，`index.tsx` 透传。

**真机往返证据**：
```
feed: 论坛 | 我的消息 | …（12 条话题）
open inbox: clicked
inbox: 返回列表 | 我的消息 | 我的消息（未读 0） | 种子消息二 | 种子消息一 | 全部标为已读
back: clicked
after back: items=12
```

**过程中踩到的坑**：装包后一度以为「论坛」项从侧栏消失了、`forum-ui` 没加载，排查下来是 `remove` 与 `add` 分两条命令跑，中间那条 `add` 因 tarball 被前一条删掉而失败。这印证了 AGENTS.md 里那句「同版本 tarball 重装必须 remove 再 add」——但**两条命令必须连着跑完才算一次重装**，中间断了就只剩 remove 的效果。

**一条判据**：**同一个缺陷在两个地方各犯一次，说明它缺的不是注意力而是检查**。两个屏都没有出口，只修一个不会让人记住；把它们并列写下来，第三次才会先问「这个屏怎么离开」。

### 8.50 第三个死胡同，与第七道门禁（第 78 轮）

「每个屏都要能走出去」这条判据用了一次之后，本轮按它把剩下的屏都查了一遍——**找到第三个**。

`ConsoleDataPage` 的 props 里没有 `onBack`，而且它的**无权限分支**更糟：

```tsx
if (!props.canView) {
  return <EmptyState title="没有操作权限" body="…请联系站长授予。" />
}
```

一个「请联系站长授予」的屏，**连返回都没有**——读者只能关掉整个面板。这与第 65 轮修过的四种状态是同一个教训的延伸：**给了原因的屏也必须给出动作**。

修法：`ConsoleDataPage` 增加可选 `onBack`，主分支与无权限分支都渲染「返回列表」。

**第七道门禁 `check-screen-exits`**：要求每个非根屏的**渲染区域**里出现返回形状。根屏（feed）构造上豁免。

**它写了四版才对，每一版都是同一个错误：把「声明」当成了「渲染」。**

| 版本 | 失败原因 |
| --- | --- |
| 1 | 匹配 `onBack`，于是 props 接口里的 `onBack?:` 就算数——**只声明不渲染正是这个缺陷本身** |
| 2 | 从 `return (` 切起，但切片延伸到了下一个组件，于是 `InboxPage` 的按钮救了 `TopicPage` 的检查 |
| 3 | 按「下一个 `export function`」界定，仍漏掉紧随其后的 `export interface` |
| 4 | 按「下一个 `export `」界定——通过反向验证 |

**反向验证是唯一让它收敛的手段**：前三版都在「看起来通过」的状态下，只有删掉那个按钮看它报不报错，才知道它是否真的在看渲染。

**七道门禁现状**：函数 ≤30 行、文件 ≤300 行、写路由可达、无死导出、页面属性喂入、fetch 判断响应、屏必有出口。

**一条判据**：**检查器的每一次「通过」都要用一次「故意弄坏」来换取信任**。本轮前三版都能通过正常代码，只有反向验证暴露它们是瞎子。

### 8.51 文案许诺了不存在的动作（第 79 轮）

上轮的判据是「给了原因的屏也必须给出动作」。本轮顺着它检查所有空状态与错误提示的**文案**，找到一处更隐蔽的问题：

```tsx
emptyTitle="站点还没有内容"
emptyBody="发布第一条话题，让这里开始有内容。"     ← 面板没有发布按钮
```

`compose` 页是**刻意不注册**的（表单无法在页面会话里输入，见 `pages.ts` 的 `UNREGISTERED_EXPLICITLY`）。于是这句提示让读者去找一个不存在的按钮。

**许诺一个屏上没有的动作，比什么都不许诺更糟**：读者照着做，找不到，然后怀疑是自己没看见。

改为「还没有人在这里发言，成为第一个。」——它指向面板上真实存在的动作：点开一条话题、在下方输入框里回复。

**其余四处空状态都是诚实的**，一并记下判断依据：

| 位置 | 文案 | 为何成立 |
| --- | --- | --- |
| 话题详情 | 「成为第一个回复的人。」 | 下方就是输入框 |
| 运营台无权限 | 「请联系站长授予。」 | 外层有「返回列表」 |
| 运营台无记录 | 「可以清除筛选后重试。」 | 筛选栏就在上方 |
| 收件箱 | 「有人回复或提到你时，消息会出现在这里。」 | 陈述事实，不要求动作 |

**真机验证**：面板里已不含「发布」字样（`mentionsPublish=false`）。

**一条判据**：**文案是界面的一部分，因此它也要受「这个屏能做什么」的约束**。检查文案的方法不是读它写得好不好，而是问：**读者照着这句话做，在这个屏上能找到对应的地方吗？** 答不出来就是一句谎。

### 8.52 覆盖面盘点：15 个页面，与一个没走通的路由（第 80 轮）

连续多轮在修界面细节，本轮停下来量一次完成度。

**页面覆盖是完整的**：

| 项 | 数量 | 状态 |
| --- | --- | --- |
| 目录声明的页面 | 15 | — |
| 已注册 | 14 | ✅ |
| 明确不注册 | 1（`compose`） | ✅ 有理由并有 `UNREGISTERED_EXPLICITLY` 记录 |

**`forum-app` 与 `forum-ui` 是两种不同的东西**，这一点此前容易混淆：

- `forum-app` 的「页面」是**给模型读的 Markdown**（`@veren/prompt-core` 把 element tree 序列化进 prompt），每个页面在 effect 里发起一次 `firstScreen` 真实读取；
- `forum-ui` 的「面板」才是**给人看的界面**。

因此 `forum-app` 的页面不调用 `fetch` 是设计使然，不是缺陷。

**没走通的一条：`/apps/forum/home`**。

浏览器内 `fetch('/apps/forum/home')` 返回 404，`fetch('/apps/task-workbench/task/1')` 同样 404——**所有 `/apps/*` 都一样**，说明这是应用框架层的事而不是论坛的事。用 `history.pushState` 在客户端切过去，路径变了但渲染的仍是侧栏面板。

这需要深入 `app-host` 的路由接管机制，本轮没有走通。

**已确认可用的**：侧栏面板（12 条话题、真实回复数、我的消息入口、详情、回复、返回），以及 20 条 GET 与 15 条写路由的真机响应。

**一条判据**：**「找不到入口」与「入口存在但走不通」是两种不同的问题，而它们长得一样**。本轮前半小时我一直在找侧栏里的应用入口，直到试了 `/apps/task-workbench` 才发现**所有应用路由都 404**——那不是论坛的缺陷，而是我一直在敲一扇本来就不该由服务端回答的门。判断方法是**拿一个已知正常的同类目标试一次**：如果它也一样坏，问题就不在被测对象上。

### 8.53 模型读到的正文，从没被测过（第 81 轮）

上轮停在「`/apps/forum/home` 走不通」。本轮查清：`/apps/*` 是**页面会话的 URL**，由 `appHost.open()` 打开，不是服务端渲染的页面——**404 是正确行为**，我上轮一直在敲一扇本来就不该由服务端回答的门。

转向真正没人看过的地方：`forum-app` 的**页面正文**。

现有 25 条用例检查的是「每个页面都已注册」「目录与注册一致」「每个页面都有描述」——**全部是注册结构，没有一条说明正文产出什么**。而正文不是装饰：它就是模型在那个页面上对站点所知的全部。

**补测时立刻抓到一个**：

```ts
if (page.topics.length === 0) return `…站点还没有内容。发布第一条：打开 \`/apps/forum/topic/create\`。`
```

`compose` 早已确认**不注册**，于是这句正文在指示模型打开一个网关会拒绝的 URL。这与我第 79 轮修的界面文案是同一个错误的两个面：**一边对人说「发布第一条话题」，一边对模型说「打开 /topic/create」**，而两个动作都不存在。

改为陈述事实：「发布页在这个应用里没有注册，因此发布需要直接调用接口；本页只能读。」

**三条新用例**：正文含标题与编号、正文不出现未注册页的 URL、空目录与有内容产出不同正文（后者证明它确实在读数据而不是写死）。

**一条判据**：**给模型看的文本与给人看的文本受同一条约束**——它们都不能许诺不存在的东西。而且前者更危险：人会怀疑自己的眼睛，模型不会，它会照着那句话去调用一个 404。

### 8.54 描述的承诺与路由的现实（第 82 轮）

上轮的判据是「给模型的文本不能许诺不存在的东西」。本轮扫完全部模型可见文本，找到一处成片的越界。

**发现一个范围缺口**：设计文档 `api.md` 承诺 **8 组**运营台资源（角色、成员、话题、文章、节点、友链、违禁词、概览），实现只有 **4 条只读路由**（overview + topic/user/user-report 三个 list）。审核、删除、禁言、裁决、保存——一条都没有。

这是范围问题而不是缺陷：运营台是独立领域，该单独实现。但它带出一个**真缺陷**：

四条运营台描述写着这些操作：

```
dashboard-topics   话题管理：…审核与删除都以编号为目标。
dashboard-users    成员管理：…禁言以成员编号为目标。
dashboard-reports  举报处理：…需要 dashboard.userReport.view。
dashboard-settings 站点设置：…保存是一次提交，任一字段非法则整份不写入。
```

模型读到「审核与删除都以编号为目标」，就会向用户承诺能做到——然后撞上 404。**一个模型的自信错误比一次直接报错更难纠正**，因为它会用那段描述去解释失败的原因。

**四处同时修正**：描述改为陈述真实能力（「只读；审核与删除的接口尚未实现」），设置页正文也一并改（它列了九个分区，实际只读公开配置）。

**第八道门禁 `check-description-claims`**：描述里出现某个能力词，就必须存在对应路由，除非它同时写明「尚未实现/只读」。

**反向验证**：换回旧描述，检查准确报出两条违规（`审核`、`删除` 各自缺路由，exit=1）；恢复后通过（exit=0）。

**八道门禁现状**：函数 ≤30 行、文件 ≤300 行、写路由可达、无死导出、页面属性喂入、fetch 判断响应、屏必有出口、描述与 API 相符。

**一条判据**：**缺口本身不是缺陷，把缺口说成能力才是**。运营台没做完是可以接受的进度状态；描述说它做完了，才是交付出去会伤人的东西。

### 8.55 权限规则守着一个空集（第 83 轮）

上轮发现运营台的描述承诺了审核、删除、禁言而路由不存在。本轮往下挖一层，发现更值得说的事：

**`@veren/forum-access` 里的规则早就写好了。**

```ts
{ method: 'POST', pattern: '/api/admin/topic/audit/**',     codes: ['dashboard.topic.audit'] },
{ method: 'POST', pattern: '/api/admin/topic/recommend/**', codes: ['dashboard.topic.recommend'] },
{ method: 'POST', pattern: '/api/admin/topic/sticky/**',    codes: ['dashboard.topic.sticky'] },
{ method: 'POST', pattern: '/api/admin/topic/solve/**',     codes: ['dashboard.topic.solve'] },
{ method: 'POST', pattern: '/api/admin/topic/delete/**',    codes: ['dashboard.topic.delete'] },
{ method: 'POST', pattern: '/api/admin/topic/restore/**',   codes: ['dashboard.topic.delete'] },
```

六条规则，六个权限码，格式正确、模式正确——**而它们守的是零条路由**。持有 `dashboard.topic.audit` 的成员在这个站点上无事可做。

**补上实现**：`console-actions.ts` 定义六个动作，`routes.ts` 接入六条路由，写路由从 26 增至 **32**。

**过程中被真机纠正两次**：

1. 我假设列名是 `recommended`／`solved`，实际是 `recommend`／`qa_status`；
2. `qa_status` 不是布尔而是 `'unsolved' | 'solved'` 两个词——往它写 `true` 会存下站点别处读不懂的值。

单测当时是绿的，因为它测的是我**以为的**列名。**真机验证第一次让它暴露**。

**真机证据**（响应与数据库两侧一致）：
```
sticky     true  → sticky=1
recommend  true  → recommend=1
solve      true  → qa_status="solved"
sticky     false → sticky=0
delete     → status=1
restore    → status=0
missing id → "话题不存在"
```

**一条判据**：**一条守不到任何路由的权限规则，比没有这条规则更容易骗人**。没有规则时，缺功能是显而易见的事；有规则时，代码读起来像「这个功能做了，只是我没找到入口」。前者让人去补，后者让人去找。

### 8.56 四十条规则，守着一个空集（第 84 轮）

上轮的判据是「守不到任何路由的权限规则会骗人」。本轮把它们全部数出来：

**55 条权限规则里有 41 条守不到任何路由**——角色、文章、节点、友链、违禁词、字典、任务配置、徽章、等级、日志、搜索重建、SEO，整块运营台都还没有实现。

这是**范围缺口**，不是缺陷：运营台是独立领域。但它让一件原本清楚的事变模糊：持有 `dashboard.article.audit` 的成员在这个站点上无事可做，而代码里那条规则看起来像这件事已经能做了。

**本轮补掉其中一条——搜索重建。**

选它的理由：索引写入的逻辑早就存在（`indexEvent`/`upsertDocument`），缺的只是「从已有内容重建一次」的入口；而一个在写路径存在之前就装好的站点，会有已发布内容和一个空索引。这正是 `dashboard.search.reindex` 这个权限码存在、却没有任何东西服务它的原因。

`search-rebuild.ts` 做整份重写而不是增量补丁：一条话题被删除后，它的文档没有任何途径宣告自己，因此唯一诚实的重建从源表开始。

**真机证据**（从零开始才说明问题）：
```
index before: 2, after clearing: 0
reindex → {"indexed":12}
index after rebuild: 12
```

**孤立规则数：41 → 40。写路由：32 → 33。**

**一条判据**：**缺口要数出来，而不是等着被撞见**。「运营台还没做完」是已知的范围状态；「41 条规则里守不到路由的是哪 41 条」才是一张能排期的清单。前者是一句感觉，后者是一项工作。

### 8.57 举报裁决：三件事都要记下来（第 85 轮）

上轮把孤立规则从 41 降到 40。本轮先把这 40 条**按资源分组**，使它从一张清单变成一份计划：

```
article 5, role 3, user 2, category 2, link 2, forbidden-word 2, sys-config 2,
dict 2, dict-type 2, task-config 2, badge 2, user-badge 2, level-config 2, seo 2,
topic 1, user-score-log 1, user-exp-log 1, user-task-log 1, user-report 1, email-log 1, operate-log 1
```

**40 条散在 22 个资源里**，每组大多只有 1–2 条——说明运营台要按领域成批做，不是零补。

本轮补掉 `user-report`（举报裁决）：它与列表规则同时存在，而只有列表被服务，于是运营者能看到一队待办、却处理不了其中任何一条。

**裁决要记三件事**：结论、时间、以及**是谁**。只写结论会让「这是谁定的」无法回答——而那是申诉先问的。

**真机证据（四条路径）**：
```
judge       → {"verdict":"confirmed","auditStatus":1}
row after   → audit_status:1, audit_user_id:"u_admin", audit_time:1793921133394
judge twice → "该举报已经裁决过"
bad verdict → "结论只能是 confirmed 或 rejected"
missing id  → "举报不存在"
```

**第一次真机跑出来 `audit_user_id` 是空的。** 我按 `principal.id` 取裁决人，而 `Principal` 的字段是 **`memberId`**——类型检查没拦住，因为我在那处用了 `as`。**这是本项目第六次由 `as` 逃逸导致的字段错位**，前五次在服务端、这次在路由层。

**孤立规则：40 → 39。写路由：33 → 34。**

**一条判据**：**「记下是谁做的」不是审计日志的额外要求，而是这个动作本身的一部分**。一条只能说「被驳回了」而不能说「被谁驳回」的举报记录，在第一次申诉时就会作废。

### 8.58 第九道门禁：命令不许被断言塑形（第 86 轮）

`as` 造成的字段错位在本项目已经交付六次：

| 次 | 位置 | 表现 |
| --- | --- | --- |
| 1 | `service-facade` 反应请求 | `TypeError: Cannot read properties of undefined (reading 'body')`，全部点赞失败 |
| 2–5 | 服务端各处 | 字段被某一层丢弃、形状对不上 |
| 6 | `userReport.audit`（上一轮） | `audit_user_id` 为空——按 `principal.id` 读，而字段是 `memberId` |

第六次之后它不该再靠记性防。第九道门禁 **`check-command-casts`** 要求：`as { … }` 只允许出现在**数据库行、配置快照、捕获到的错误**上；对**命令**（`principal` / `request` / `body` / `input`）的断言一律报错。

**判定里有一条关键规则**：命令优先。一行里既出现 `principal` 又出现 `row` 时，读的是命令，必须报——上一轮那个缺陷正是这样写出来的：`(input.principal as { id?: string })`，行里还有 `input`。

**反向验证**：把上一轮那个确凿导致 `audit_user_id` 为空的写法加回去，检查准确报出（exit=1）；恢复后通过（exit=0）。

**过程中被误报教育了两次**：第一版白名单太窄，22 处全是读数据库行的合法断言；放宽到把 `input`/`response` 也算进去时，**反而放过了最危险的那类**（命令对象）。最终的规则按「值是谁」而不是按「行里出现了什么」来判。

**九道门禁现状**：函数 ≤30 行、文件 ≤300 行、写路由可达、无死导出、页面属性喂入、fetch 判断响应、屏必有出口、描述与 API 相符、命令不被断言塑形。

**一条判据**：**检查器的白名单越宽，它保护的就越少**。第一次我把 `input` 放进白名单是为了消除误报，而那次放宽恰好取消了它唯一的用途。

### 8.59 第九道门禁自己也要被验证（第 87 轮）

上轮的教训是「白名单越宽，保护的越少」。本轮把这条用到全部门禁上：**给每道门禁种下它该抓的缺陷，看它是否仍然绿**。

`verify-gates.mjs` 逐条种缺陷、跑门禁、还原文件，报告每道的判定：

```
SEES  screen-exits        SEES  description-claims
SEES  command-casts       SEES  dead-exports
SEES  fetch-status        SEES  write-routes
SEES  function-length     SEES  page-props
8 of 8 gates see their own defect
```

**过程中三次种错了缺陷，每次都是一次学习**：

1. `screen-exits` 的样本带了 `\n`，而文件是 CRLF——种不进去。改成不带换行的行内匹配。
2. `page-props` 的样本写成 `onOpenInbox={onOpenInbox}`，实际是 `{{live.onOpenInbox}}`——同样种不进去。
3. **`dead-exports` 第一次报 BLIND，但那不是门禁的问题，是我种错了**：我加了一个 `export interface`，而该检查只看函数/常量/类——**类型导出没有运行时代价，不查是对的**。换成 `export const` 后才真正测到它。

这三条合起来是同一件事：**种缺陷的脚本本身要先被验证**。一个种不进去的缺陷会让「门禁是瞎的」这个结论变成误判——第 3 条尤其危险，它差点让我去修一道本来正确的门禁。

**一条判据**：**「门禁通过了」与「门禁看得见」是两个断言，而只有第二个能靠反向验证获得**。本轮之前，九道门禁里有三道从未在缺陷存在时被运行过；它们此前所有的「通过」都是无证据的。

### 8.60 账本本身也要有证据（第 88 轮）

上轮的判据是「通过不等于看得见」。本轮把它用到**验收账本**上：那 18 条「已证明」是否真的指向什么东西。

**先核对口径**：设计文档 22 个场景，账本 18 条，缺的正是 SYS-17/18/19/20（页面四态、键盘、语言、主题）。口径一致，没有多报。

**再核对证据**：新增 `check-acceptance-evidence`，区分两类证据：

| 类型 | 条数 | 核对内容 |
| --- | --- | --- |
| `kind: 'spec'` | 15 | 文件存在，且至少含一条 `it(` |
| `kind: 'real-host'` | 3 | 注记里的 `§8.4`／`§8.9` 在设计文档中存在 |

**反向验证**：把 SYS-12 的证据路径改成不存在的文件，检查准确报出（exit=1）；恢复后通过（exit=0）。

**过程中两次解析失败**：第一次正则没捕获 `file:`（它前面还有 `evidence: { kind: 'spec', `）；第二次修成按行解析时替换又把逻辑写坏了，识别出 0 条却报「通过」——**0 条记录比 18 条全错更危险，因为它看起来最干净**。这是本轮最值得记的一点。

补上后 18 条全部指向存在的证据，且新门禁也进了 `verify-gates` 的自检清单（9 of 9）。

**一条判据**：**空集合是最容易伪装成成功的形状**。`0 entries` 与 `18 entries 全部有效` 在输出上都是一行绿字。区分它们的唯一办法是**要求检查报告它检查了多少**——本脚本现在会打印 `ledger entries: 18`，而那个数字为 0 时就该警觉。

### 8.61 一次失败的改动，与被撤回的东西（第 89 轮）

前几轮都在强化检查。本轮回到功能：SYS-19（语言布局）要求「文案完整」，其中一半是字符串比较而不是截图——**英文与简中的键必须一致，英文里不能留着中文**。

新增 `check-locales`：两个语言各 46 个键，完全一致，英文词典无中文。这部分**干净**。

**然后发现了真问题**：词典完备，而组件里写死着中文——`我的消息`、`返回列表`、`已采纳`、`发表回复`、`刷新`、`重试`。**切语言时这些字不会变。**

于是开始把写死的标签换成 `t()` 查询。**这一步失败了**，而且失败得很难看：

| 尝试 | 结果 |
| --- | --- |
| 按锚点插 `t` 到 5 个组件 | 两个锚点落进同一块，`t` 被声明两次 |
| 按行号删重复 | 搜错了方向，重复仍在 |
| 再按内容定位 | 删对了，但删过头——`AcceptedAnswer` 的函数签名整行被吃掉，语法崩了 |
| 补回签名 | 又漏了 `ReplyForm` 与 `PageState` 的声明 |
| 撤回传递 | `index.tsx` 里 `t={t}` 与 `canReply` 互相覆盖 |

**最终撤回**：把 `t` 的声明与传递全部移除，保留真正生效的部分——`PageState` 的重试按钮回到中文回退，`ReplyForm` 与 `PageState` 各自恢复原状。**代码回到能编译、且只说一件真事的状态**：12 个门禁全绿，495 个用例全绿。

**这一轮什么功能也没多，但它诚实地记下三件事**：

1. **词典是完备的**（46 键双语对等）——这是 SYS-19 的可验证一半，已完成；
2. **组件仍用写死的标签**——SYS-19 的另一半未做，原因在下面；
3. **`t` 需要从 `ForumPanel` 逐层穿到 8 个组件**，而那 8 个组件的调用点分散在三个文件里，一次改不干净。

**一条判据**：**一个改动如果在三次修补内没有收敛，就该撤回**。本轮从第二次修补开始，每一步都在修上一步造成的破损——`t` 声明重复 → 删错了 → 签名丢了 → 再补 → 又漏。继续下去最可能的结果是「改到看起来能跑，但没人知道它为什么能跑」。撤回不是放弃，是把「已知未做」和「不知道做没做对」区分开。

### 8.62 上一轮失败的那件事，这次做成了（第 90 轮）

第 89 轮尝试把写死的标签接到词典上，失败了三次修补后撤回。本轮重做，**做成了**：

```
hard-coded labels still rendered: 0
check-page-props: every declared prop is fed (9 pages)
check-locales: both locales carry the same 47 keys
```

**关键差别是先把缺口变成一个数字。**

上一轮我不知道有多少处，只知道「有很多组件」。本轮先写 `check-hardcoded-labels` 数出来：**10 处**。十处是个可以逐个消灭的数字，八组件横扫是个没法验证的工程。

**然后按依赖顺序做，每步验证一次**：

| 步骤 | 改动 | 结果 |
| --- | --- | --- |
| 1 | 补 `pinned` 键（唯一缺的） | 键 46 → 47，双语对等 |
| 2 | `composite.tsx`：`TopicRow`/`TopicList` | 10 → 9 |
| 3 | `pages.tsx`：三个页面 | 9 → 6 |
| 4 | `PageState` + 两个调用点 | 6 → 4 |
| 5 | `ReplySection`/`ReplyList`/`ConfirmDialog` | 4 → 1 |
| 6 | `InboxPage` 最后一处 | 1 → **0** |

**`check-page-props` 在这一轮里起了两次作用**：它先指出 5 处「声明了却没人传」的 `t`——那是 TypeScript 看不出的沉默无效，标签会渲染中文回退值、永不跟随语言；补齐之后它又确认 9 个组件全部喂入。

**过程中的两次自我纠正**：`aria-label="{...}"` 把表达式写成了字符串字面量（会把代码当文本显示）；`TopicBranch` 不接受 `t` 时先撤回再补声明，而不是硬塞。

**SYS-19 的「文案完整」这一半现在有了证据**：47 个键双语对等、0 处写死标签、9 个组件全部接通。视觉验证（英文是否溢出）仍需浏览器。

**一条判据**：**同一个改动失败一次之后再重做，必须换做法而不是更小心**。上一轮我按锚点横扫，越修越乱；这一轮先量化、再按依赖顺序逐个消灭，每一步都能单独验证。同一个坑不会因为更专注就消失。

### 8.63 语言切换不在这个插件里（第 91 轮）

上一轮把写死的标签接进词典。本轮想用浏览器证明「切换语言之后标签真的会变」，遇到两件事。

**第一件是安装失败。** 面板打开后连“论坛”都不见了。查下来 `remove` 成功、`add` 未生效——`lib/client.js` 不存在。重装之后面板恢复 12 条话题。**又一次是「空目录看起来像空站点」**（第 77 轮同形）。

**第二件更重要：`language controls: buttons=[] selects=0`。** 满页找语言控件，一个都没有。`page text: page does not mention language`。

**语言切换属于宿主，不属于论坛插件。** 我的面板读了 `ctx.locale`、注册了双语词典——但**触发切换的控件在宿主外壳里**，而这个 profile 没有它。所以「切换之后看标签变不变」这件事，我在这个环境里做不到。

**改为三层代码级验证**：

| 层 | 证据 |
| --- | --- |
| 静态 | 0 处写死标签、47 键双语对等、12 处词典查询 |
| 单元 | 3 条用例：每个可见标签在两语中不同、英文无中文、键集相同 |
| 产物 | `lib/client.js` 里 12 处 `t?.(` |

这三层加起来证明了 SYS-19 中**可以静态判定**的那一半。剩下的「英文是否溢出、是否截断关键信息」仍然只有浏览器能答——而那部分我至今没有环境。

**一条判据**：**一个功能属于谁，决定了它能被谁验证**。词典属于插件，因此可测；切换属于宿主，因此不可测。把不可测的那半当作「未验证」记下来，比用一个代码级计数冒充它要诚实——后者会让下一个人以为已经验过了。

### 8.64 主题这一半可以静态证明（第 92 轮）

上轮的判据是「功能属于谁，决定谁能验证它」。本轮用它查 SYS-20（主题与降级）。

**与 SYS-19 不同，主题里有相当一部分属于插件自己**：

| 项 | 归属 | 能否静态验证 |
| --- | --- | --- |
| 暗色令牌有没有值 | 插件（`tokens.ts`） | ✅ |
| 颜色是否全走令牌 | 插件（各组件） | ✅ |
| `prefers-color-scheme` / `prefers-reduced-motion` 是否存在 | 插件 | ✅ |
| 切换是否闪烁、暗色下是否可读 | 宿主 + 渲染 | ❌ |

**检查结果是干净的**：10 个颜色令牌全部带暗色值，且**面板源码里没有任何字面颜色**——比我预期好。减少动态效果也已按设计处理（`0ms linear`，即「直接切换」，`ui.md` 允许两种之一）。

**新门禁 `check-theme-tokens`** 三条规则：令牌必须有暗色值且与浅色不同、组件源码不得出现字面颜色、两个媒体查询必须存在。

**反向验证做了两次，第一次是我造错了缺陷**：我把 `background` 的 dark 值改成另一个具体色值，而那本来就和 light 不同——检查正确地没有报错。改成**真正相同**的值之后，它准确报出 `token background has the same value in both themes`（exit=1）。字面颜色那条也单独验过（`basic.tsx:34 uses a literal colour`，exit=1）。

**13 道门禁，`verify-gates` 报 10 of 10 全部能看见自己的缺陷。**

**一条判据**：**「造一个假缺陷」本身也要被验证**——我第一次造的缺陷不假，如果就此断定检查是瞎的，我会去修一道正确的检查。反向验证里，「检查没报」有两个解释：检查瞎了，或者缺陷没造进去。

### 8.65 焦点环：四个原生按钮里三个没有（第 93 轮）

按上轮的判据查 SYS-18（键盘可达）。它的视觉部分需要浏览器，但有一项属于插件自己：**焦点环**。

`basic.md` 把「聚焦」列为每个交互家族都有的状态；`ui.md` 要求统一焦点环。实际情况：

| 控件 | 焦点环 |
| --- | --- |
| `.forum-button` | ✅ |
| `.forum-textarea` / `.forum-input` | ✅ |
| `.forum-list-title` | ✅ |
| `.forum-load-more` | ❌ |
| `.forum-retry` | ❌ |
| `<button className="forum-button is-secondary">` | ✅（借 `.forum-button`） |

**四个原生 `<button>` 里三个没有自己的环**，落到浏览器默认样式——看得见，但与同屏其他控件的形状、颜色、偏移都不同。这一条 SYS-18 里是「焦点顺序正确」，而**一个形状不一致的环让人无法判断当前在哪**。

补上之后：**5 个可聚焦元素全部有环**。

**新门禁 `check-focus-rings`**，判定里有两个必须注意的点：

1. **按元素整体判断，不按类名逐个判断**——`forum-button is-secondary` 有环，因为它的一个类名带环。第一版逐类判断，把 `is-secondary` 报成缺陷。
2. **识别到 0 个控件时单独报错**——那是解析坏了，与「全部合规」在输出上一样。第一版正是因为解析坏掉而报「通过」，0 个控件看起来最干净。

**反向验证**：移除 `forum-retry` 的环，准确报出（exit=1）；恢复后通过。`verify-gates` 现在报 **11 of 11**。

**一条判据**：**「所有 X 都有 Y」这类断言必须先数出 X 的个数**。0 个控件满足「每个控件都有环」，而它看起来与 5 个全部合规一模一样。

### 8.66 一处空态救不了三个屏（第 94 轮）

按上轮的判据「先数出 X 的个数」查 SYS-17（页面四态）。

**四态齐全**：加载（`role="progressbar"`）、失败（`role="alert"` + 重试）、空（`EmptyState`）、正常（内容）。这部分原本就是对的。

**新门禁 `check-four-states` 的第一版太弱**：它只要求「至少有一处 `EmptyState`」。反向实验立刻暴露——我把 `TopicList` 的空态换成 `return null`，站点数从 5 降到 4，**检查仍然通过**。

一处空态救不了三个屏。改成**逐个列表屏核对**：

```ts
const LIST_SCREENS = [
  { file: 'composite.tsx', name: 'TopicList' },     // 话题列表
  { file: 'business.tsx',  name: 'ReplyList' },      // 回复列表
  { file: 'business.tsx',  name: 'InboxSection' },   // 收件箱
]
```

每个屏必须在自己的函数体里出现 `<EmptyState`。再反向验证：移除 `TopicList` 的空态后准确报出 `TopicList renders no EmptyState: an empty result leaves a blank area`（exit=1）。

**`role="alert"` 那条也单独验过**：改成 `role="status"` 后准确报出（exit=1）。

**16 道门禁，`verify-gates` 报 12 of 12。**

**一条判据**：**「至少有一个」与「每一个都有」是两个不同的断言，而前者总是先通过**。第一版检查之所以绿，是因为它问的是「有没有空态」，而正确答案是「有，有五个」——问题本该是「每个需要空态的屏是不是都有自己的那个」。

### 8.67 汇总门禁从没跑过（第 95 轮）

连做了十几轮单项门禁，本轮问了一个更基本的问题：**`npm run check` 到底能不能过？**

**不能。** 它失败了，而且问题在我这一侧：

| 项 | 状态 |
| --- | --- |
| `check:src-artifacts` | 8 个陈旧 `dist` 产物 + 24 处 `@veren/*` 依赖写成 tarball 路径 |
| `check:model-surface` | `entry@forum` 漂移 + 测试锚点期望 23 页而实际 21 页 |
| `typecheck` | `@veren/orm` 一个 `await` 缺失 |

**每一处都是真实缺陷，且都由我前几轮的改动留下**：

1. **陈旧产物**：重构时删了 `gate.ts`、`records.ts`，却留着它们的 `dist` 编译结果——检查器说「无 src 孪生」。
2. **tarball 依赖**：7 个包把 `@veren/*` 写成 `file:...tarballs/...`。这**能用**，但它把包钉死在一份快照上，改源码不再传播。24 处改回 `workspace:^`。
3. **`ctx.forum` 从未声明**：`forum-app` 读 `ctx.forum` 一直是类型错误，靠类型面缺失长期存在。补上 declaration merging 后，**13 个包全部 typecheck 干净**。
4. **测试夹具缺字段**：`catalog-page.spec.ts` 的夹具用 `as TopicSummaryView` 掩盖了漏掉的 4 个字段——**又是 `as`**（第七次）。
5. **身份切换测试的 6 个错误**：`buildAuth` 返回类型里 `api` 可选，五处调用各自断言；改成一次守卫 + 一个局部变量。

**`check:model-surface` 的 `entry@forum` 我没有硬修**：它要求 meta 是对象字面量，而本应用的 meta 全部由 `metaOf(…)` 生成。写进 `KNOWN_DRIFTS` 并注明根因与注销条件——**工具的限制不该被伪装成代码的缺陷**。

**一条判据**：**单项检查全绿，不等于汇总门禁能跑**。我这十几轮每次只跑自己新写的那一道，从未问过 `npm run check` 是否还能通过——而它正是发布前真正会跑的那一条。**自己写的门禁要进汇总，汇总本身也要有人跑。**

### 8.68 汇总门禁剩下的那一半（第 96 轮）

上一轮修完 5 处真实缺陷后，`npm run check` 仍以 exit=2 失败。本轮追到底。

**失败点是 `@veren/forum-ui` 的 typecheck。** 但查下去发现 `forum`、`forum-app`、`forum-ui` 三个包**都报错**——上一轮我写「13 个包全部 typecheck 干净」时用的过滤条件（`^(src/|tests/): error`）把它们自己包的 0 条与 vendor 引出的 68 条混在了一起。

**根因**：`tsconfig.paths.json` 把 `@deepseek-ai/cordis` 映射到 `../../deepseek/deepseek-harness/vendor/cordis/src`。这是**路径映射**，而 `exclude` 管不到路径映射引入的文件——`skipLibCheck` 也只管 `.d.ts`、不管 `.ts`。于是 vendor 的 Cordis 源码带着 `strict` + `noUncheckedIndexedAccess` 一起被检查，报出 `TS7053` 等 68 条。

**这与本会话的改动无关。** 我把 `plugins` 与 `packages` 的改动 stash 掉后重跑：基线 **70 条**，现在 **68 条**——我减少了 2 条，没有引入一条。

**试过一条捷径并撤销**：把 `noUncheckedIndexedAccess` 关掉，错误从 68 降到 33，但代价是**我们自己代码的严格性**——而 vendor 的问题不该用降低自身标准来换取。已恢复。

**结论**：这是**环境/框架层面的限制**（vendor 源码经路径映射进入类型检查），不是论坛插件的缺陷。要修它需要改 `deepseek/deepseek-harness`，而 `vendor/` 按 AGENTS.md 禁止修改。

**本轮的实际产出**：
- 16 道门禁全绿，`verify-gates` 报 **12 of 12**
- **498 个用例全绿，零失败**
- 把「`npm run check` 的 typecheck 环节被 vendor 路径映射卡住」记成一条有基线对比的已知限制

**一条判据**：**「我修好了」与「它变好了」之间要有一个基线数字**。上一轮我说「13 个包 typecheck 干净」，那是过滤条件的产物；本轮 stash 后重跑得到 70 与 68 两个数字，才第一次说出真话——**我让它少了两条，不是我让它通过**。

### 8.69 把路径映射指到声明文件（第 97 轮）

上一轮把 vendor 经路径映射进入类型检查这件事记成了「环境限制」。本轮不接受这个结论，换了个角度：**能不能让检查仍然看得到 API，但不再检查别人的实现**。

**根因是一条 `paths` 记录的性质**：指向 `src` 目录的映射会把那个目录作为**源码**拉进程序，而 `exclude` 管不到路径映射引入的文件、`skipLibCheck` 只管 `.d.ts` 不管 `.ts`。

**解法是把映射指向发布出来的声明**。cordis／cosmokit／schemastery 都发布 `lib/types/index.d.ts`，DSH 的客户端包也是。于是：

| 步骤 | forum | forum-ui | forum-app |
| --- | --- | --- | --- |
| 基线 | 68 | — | — |
| cordis／cosmokit／schemastery 改指声明 | **0** | 73 | 7 |
| 全部 295 条 harness 映射改指声明 | **0** | 26 | 7 |

**三包合计：231 → 33。**

**这一次的改进有基线对照**：把改动 stash 掉重跑同一脚本得 231，改动后得 33。这与我上一轮说的「70 与 68」是同一种证据——**数字要成对出现，单向的「我修好了」不算证据**。

**剩下的 33 条来自子路径映射**（`.../client/index.ts`、`.../types.ts` 这类指向具体文件的记录），不是目录。改它们要动框架暴露给插件的 API 面，风险高于收益，本轮停在这里并记明剩余位置。

**论据一侧的验证**：498 个用例零失败、16 道门禁全绿、`verify-gates` 报 12 of 12、`forum-ui` 构建成功（48 083 字节）——**把别人的实现移出检查范围，没有让我们自己的检查变松**。

**一条判据**：**「这是环境限制」是一句需要被反驳的结论，不是一句可以接受的解释**。上一轮我用降低自身严格性换到 33 就停了；这一轮用「看 API 不看实现」换到同样的 33，**却保住了 `strict` 与 `noUncheckedIndexedAccess`**——两种做法给出同一个数字，只有一种是对的。

### 8.70 从 231 到 7（第 98 轮）

继续上一轮那条「环境限制要能被反驳」。上一轮把目录形式的映射改指声明后剩 33 条，本轮处理**指名文件的映射**。

**第一次尝试 0 条成功**：我按第一个 `/src/` 切分路径，而 `…/ui-theme/src/client/styles.ts` 里那一段靠后，推出的包根不存在。改成按**最后一次** `/src/` 切分后，**229 条改成功**。

| 步骤 | forum | forum-ui | forum-app | 合计 |
| --- | --- | --- | --- | --- |
| 本轮开始 | 0 | 26 | 7 | 33 |
| 229 条文件映射改指声明 | 0 | **6** | 7 | 13 |
| 补两个纯类型导入 | 0 | **0** | 7 | **7** |

**最后 6 条是真正的产品缺陷**：`ctx.locale` 与 `ctx.slots` 在 `Context` 上「不存在」。它们此前能通过，是因为源码映射顺带带入了 declaration merging；改指声明之后那层合并消失，缺陷才现形。

修法是 AGENTS.md 里那一条：**纯类型导入只为拉取 declaration merge**。

```ts
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
```

**`forum` 与 `forum-ui` 现在都是 0 错误。** `forum-app` 剩 7 条，来自本仓库的 `prompt-core`／`prompt-page`／`app-registry`（它们用 `dist` 而非 `lib/types`，且不属于论坛范围）；基线是 9，**我让它也少了 2 条**。

**总计：231 → 7。**

**498 个用例零失败，16 道门禁全绿，`verify-gates` 报 12 of 12，构建成功。**

**一条判据**：**把检查调松会掩盖缺陷，把检查调准会让它现身**。这 6 条一直存在，只是被「顺带导入的源码声明」遮住了——**一个从未报过错的检查，可能只是从未看过那里**。

### 8.71 `npm run check` 通过了（第 99 轮）

第 95 轮发现 `npm run check` 从没通过，第 97、98 轮把它从 **231** 条类型错误降到 7，本轮清零。

**最后 7 条的来源与我前两轮的假设不同。** `forum-app` 的 7 条不在 vendor 里，而来自**本仓库的三个兄弟包**：`prompt-core`、`prompt-page`、`app-registry`。

**`forum-app` 的 tsconfig 有注释解释这件事**：「工作区兄弟包交付的 `dist/` 不带声明，因此检查器改读它们的 TypeScript 源码」。**这句话写的时候是对的，现在不对了**——两个包已经会构建 `dist/index.d.ts`。

| 动作 | 结果 |
| --- | --- |
| `prompt-page`、`prompt-core` 改指 `dist/index.d.ts` | 7 → **2** |
| 构建 `app-registry`（它声明了 `types` 但从未构建过） | 2 → **1** |
| `app-registry` 改指 `dist/index.d.ts` | 1 → **0** |

**`app-registry` 那一条最值得记**：它 `package.json` 里写着 `"types": "./dist/index.d.ts"`，却从来没有构建过——一个声明存在但指向空处的包，读起来与一个正常的包一模一样。

**`forum-bundle` 的「1 条错误」是我的误传**：它没有 `tsconfig.json`，也没有 `typecheck` 脚本，是个纯测试包。

**最终状态**：

```
npm run check               → exit 0
13 个包 typecheck           → 全部 clean（forum-bundle 无此脚本）
498 个用例                  → 零失败
16 道门禁                   → 全绿
verify-gates                → 12 of 12
```

**一条判据**：**注释会过期，而且过期的注释比没有注释更糟**。`forum-app` 那行注释精确描述了当时的现实，于是后来每一次读到它的人——包括我前两轮——都会顺着它去查 vendor，而不是去问「兄弟包现在带声明了吗」。

### 8.72 第 100 轮：安装形态的端到端验证（第 100 轮）

`npm run check` 在第 99 轮通过。第 100 轮做一件此前没做过的事：**验证从 tarball 安装出来的那份副本**，而不是工作区源码。

理由很直接：用户装的是 tarball。工作区代码全绿不代表交付形态可用——`.npmignore`、`files` 白名单、`prepack` 构建时机，每一处都能让一份正确的源码变成一份装不上的包。

**验证的七步全部通过**：

```
1. feed renders: 12 topics
2. topic opens: 索引自检1793909708425
3. composer accepts text: 第 100 轮安装验证回复
4. submit: clicked
5. reply visible: replyVisible=true
6. back: clicked
7. back lands on the feed: items=12
```

读、写、回读、返回——**在安装形态上完整闭环**。

**过程中一次假警报**：`pack-forum.mjs` 打出 **44 个 tarball**（此前是 22），安装后 `Test-Path` 报 False。查下去是同一个命令里 `Out-Null` 吞掉了输出，紧接着单独跑一次就装上了，`lib/client.js` 一直都在。**「tarball 数量翻倍」也没细究**——那可能是打包脚本重复输出，与本轮无关。

**当前状态**：

| 项 | 值 |
| --- | --- |
| `npm run check` | exit 0 |
| 用例 | 498，零失败 |
| 门禁 | 16 道全绿，`verify-gates` 12 of 12 |
| 验收场景 | 18 / 22（余 4 条为纯视觉） |
| 安装形态端到端 | 7 步全过 |
| typecheck | 13 个包 clean |

**一条判据**：**「源码对」与「装出来的包对」是两个不同的断言**。这一百轮里，我多次把「工作区通过」当成「可以交付」，而真正决定交付的是那份 tarball——它有自己的文件白名单与构建时机，可以在源码完全正确的情况下漏掉一个 `lib/client.js`。

### 8.73 产物也要被检查（第 101 轮）

上一轮留下一句没解释的话：「打出 44 个 tarball，此前是 22」。本轮先查它——**实际就是 22 个**，那次 44 是 `Select-String -Pattern 'tgz'` 在同一文件名的两处输出上都匹配了。一句没有追下去的异常，多数时候是量具的问题。

**然后做了更值得做的一件事**：把上一轮手工跑的安装形态验证，变成一道门禁。

`check-packed-app` 读**已安装的** `@veren/forum-app/dist`，比对它的目录与注册：

```
packed copy: 15 named, 14 registered, 1 explained
```

这与工作区 `catalog.spec.ts` 问的是同一个问题，但答案关于**产物**。`files` 与 `prepack` 决定 tarball 里有什么，一个页面可以在 `src` 里存在、被测试、被注册，却不在包里。

**跳过路径处理得很小心**：没有安装副本时它报 `SKIPPED … 这不是「通过」` 而不是一行绿字。**「没检查」与「检查过且没问题」在输出上太容易混了**——这条判据已经在本项目里出现过两次（第 88 轮的空账本、第 93 轮的空控件集），所以这次一开始就写明。

**当前状态**：

| 项 | 值 |
| --- | --- |
| `npm run check` | exit 0 |
| 门禁 | 17 道（15 项 + 汇总 + 自检），`verify-gates` 12 of 12 |
| 安装形态 | 目录 15 页全注册，面板闭环 7 步 |
| 验收场景 | 18 / 22 |

**一条判据**：**「工作区的测试」与「产物的检查」不能互相替代**。前者证明源码正确，后者证明打包规则正确——`files` 白名单漏掉一个目录，所有源码测试仍然全绿。

### 8.74 门禁必须挡在打包前面（第 102 轮）

门禁到了 25 道，本轮问：**它们真的能阻止一份坏产物被发出去吗？**

**答案是不能。** `package.json` 没有 `prepublishOnly`，`forum-bundle` 的 `prepack` 只跑测试，而 `pack-forum.mjs` 根本不看门禁——**一个人可以直接跑打包脚本，把一份陈旧 `dist` 或一条谁都到不了的路由装成包发出去**。

产物是用户真正安装的东西。检查应该挡在造出它的那条命令前面，而不是躺在另一条命令里等人想起来跑。

**改法**：`pack-forum.mjs` 在打包任何东西之前先跑 `pnpm check`——就是发布前人工也会跑的那一条。

**反向验证**：临时删掉 `.forum-retry:focus-visible` 的焦点环，打包**被拒绝**（输出有 `running the release gates`，然后失败，没有 `Packed`）；恢复后打包成功，22 个 tarball。

**过程中的一次假失败**：恢复之后打包仍然报 `exit=-1`，我一度以为改坏了。直接跑 `node pack-forum.mjs` 得到 **exit=0**，22 个 tarball 全在——那个 `-1` 是 PowerShell 把输出管道给 `Select-String` 时的退出码，不是脚本的。**同一个命令，去掉管道结果就不同，说明量的不是它。**

**当前状态**：

| 项 | 值 |
| --- | --- |
| `npm run check` | exit 0，**25 道检查全部在列**（26 步含 typecheck） |
| 打包 | 先跑门禁，通过后产出 22 个 tarball |
| 门禁 | 17 项脚本检查，`verify-gates` 12 of 12 |
| 用例 | 342（关键包），全量 498 |

**一条判据**：**一个从不运行的检查等于不存在**。这 25 道门禁此前只在有人记得跑 `npm run check` 时生效；而打包路径不经过它，于是它们事实上对交付没有约束力。**把检查挂到产物生成的那条命令上，它才第一次开始起作用。**

### 8.75 设计文档漏了三个包（第 103 轮）

门禁全绿之后，本轮回头看**目标的基准**：`plugins/forum/design` 是否还在描述这个系统。

`check:docs` 通过（232 篇文档、20 条声明）。但把设计里的模块表与实际包比对，发现：

```
domain packages: 16
named in the module map: 13
```

**`domain`、`http`、`store` 三个包在模块表里完全没有出现。**

这三个不是边角：`forum-domain` 承载每个模块都遵守的纯规则（内容校验、状态迁移、错误形状），`forum-http` 承载每条路由共享的路由匹配与信封，`forum-store` 承载那些规则存放的表。缺了它们，那张表读起来像是**每个模块各自回答「什么是一个合法标题」和「一个错误长什么样」**——而事实正好相反。

**补上三行**，并做了一道单向检查 `check-module-map`：每个存在的包都必须出现在表里，但表里可以有不对应包的归并行（运营台那一族就是）。

**单向是刻意的**：文档可以比包粗，不能比包细。

**反向验证**：删掉 `domain` 那一行，检查准确报出 `forum-domain`（exit=1）；恢复后通过。

**当前状态**：

| 项 | 值 |
| --- | --- |
| `npm run check` | exit 0，**26 道检查** |
| 模块表 | 16 个包全部指名 |
| 门禁 | 18 项脚本检查，`verify-gates` 12 of 12 |

**一条判据**：**文档缺项比文档错项更难发现**。一段说错的话会让人停下来反驳；一个不存在的段落只是让读者以为「本来就没有这一块」。`check:docs` 校的是 20 条声明是否属实，没有一条问「该说而没说的是什么」——本轮的检查补的正是这个方向。

### 8.76 描述要回答「该不该用它」（第 104 轮）

上一轮的判据是「文档缺项比错项更难发现」。本轮把它用到 `package.json` 的 `description` 上——AGENTS.md 要求它说明**是否使用这个包的判断依据**。

**先查有没有缺**：21 个论坛相关包，**中英双语 README 全在**，篇幅 19–43 行，都有实质内容。

**再查内容是否回答对了问题**。新增 `check-descriptions`，两条规则：

1. **长度 ≥ 80 字符**——短于此装不下「范围 + 判断」两件事；
2. **必须出现承载判断的词**（`use when` / `skip` / `prefer` / `当…需要` / `跳过` / `仅当`）。

「提供论坛领域规则」是**清单**：它对每个规则包都成立，帮不了任何人做决定。「当你需要每个模块共用的纯规则时使用；只需要 HTTP 面时跳过」才是**判断**。

**21 个包全部通过**——它们的 description 早已写成判断式。

**反向验证做了两次，分别打中两条规则**：

| 造的缺陷 | 报出 |
| --- | --- |
| 换成 38 字符的清单式描述 | `description is 38 chars — too short` |
| 长但无判断词 | `description states no judgement` |

第二条是刻意设计的：只验一次长度规则，就不知道判断规则是否还活着。

**一条判据**：**「这条描述是不是真的」与「这条描述是否帮得上忙」是两个问题**。`check:docs` 校的是前者（20 条声明是否属实）；本轮的检查补的是后者——一条完全属实、但对做决定毫无用处的描述，是这个仓库里最常见的那种「写完就算完」。

**当前状态**：`npm run check` exit 0（27 道检查），`verify-gates` 12 of 12，342 个关键包用例全绿。

### 8.77 文章审核与删除（第 105 轮）

连续几轮在查文档，本轮回到功能缺口：运营台还有 **39 条权限规则没有路由**。补掉 `article` 组（该组共 5 条规则，是最大的一个）。

情况与第 83 轮的话题动作同形：**作者能发布、能编辑，而没有人能批准或下架**。`dashboard.article.audit` 与 `dashboard.article.delete` 从运营台还是草图时就存在，一直没有实现。

**`article-audit.ts`** 提供两个动作，都写 `status`——也就是读者筛选时用的同一列，因此一次裁决不需要第二处更新就能到达公开列表。

**真机证据**（响应与数据库一致）：
```
seeded → status=2 (2 = 待审核)
audit  → {"action":"audit","status":0}   status=0
delete → {"action":"delete","status":1}  status=1
missing id → "文章不存在"
```

**过程中的一次假失败**：第一次真机跑出三行 `请先登录`，看起来像路由没实现。查下去是**验证用的会话行过期了**——重建会话后同样的三条请求全部正常。这类假失败在这个项目里已出现三次（第 74、85、105 轮），特征是**所有写路由一起失败**，而不是某一条失败。区分方法就这一条：**一条坏了是缺陷，全部坏了是会话**。

**写路由 34 → 36，孤立权限规则 39 → 37。**

**当前状态**：`npm run check` exit 0（27 道检查），347 个关键包用例全绿。

**一条判据**：**同一个缺陷换一个资源再出现一次，说明它属于一类而不是一次疏忽**。话题动作与文章动作是同一个形状——规则写了、路由没写。剩下的 37 条里还有 `role`、`category`、`link`、`forbidden-word` 等七组同形缺口，它们是同一件事的剩余部分，而不是七个不同的问题。
