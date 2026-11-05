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
| R4 | 建 `forum-store`、`forum-media`、`forum-publish` | publish §6 与 media §6 验收逐条可跑，事务与回滚有测试 | `forum-store`（16 用例，37 张表）与 `forum-publish`（33 用例）完成；media 未开始 |
| R5 | 建 `forum-engage`、`forum-growth`、`forum-discuss` | 采纳结算幂等、任务发奖幂等、点赞唯一键各自的验收项 | 完成：growth（21）、discuss（30）、engage（17） |
| R6 | 建 `forum-notify`、`forum-discover`、`forum-console` | 通知节流与失败隔离、索引重建并发保护、列表协议截断 | 完成：media（22）、notify（18）、discover（21）、console（17） |
| R7 | 建 `forum-bootstrap`、`forum-http` | SYS-01、SYS-02 与安装闸门全路径 | 完成：bootstrap（26）、http（20） |
| R8 | 重建 `@veren/forum` 公共面与 Remote 命名空间 | 装配单入口，卸载逆序清理无泄漏 | 进行中：根包已重建（config/database/service/index/meta + 装配用例），Remote 命名空间与 HTTP 路由仍待接 |
| R9 | 重建 `forum-app` 路由与 `forum-ui` 组件与页面 | 设计 pages 清单逐个落地，四态齐全 | 未开始 |
| R10 | 组装 `forum-bundle`，版本线统一升位，README 双语 | 测试节点启动、三服务激活、页面可开 | 未开始 |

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
