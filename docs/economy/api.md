---
title: 接口契约
description: game-character 与 game-runner 的真实 HTTP 路由、面板网关调用、幂等约定与错误边界。
sidebar:
  order: 14
  label: 接口契约
draft: false
lastUpdated: 2026-11-08
---

## 1. Protocol

游戏是宿主内 Cordis 服务 + HTTP 面，不新建公共 REST 服务。浏览器面板通过宿主 HTTP 前缀调用真实接口：

| 前缀 | 归属 | 说明 |
| --- | --- | --- |
| `/game/character/api` | `plugins/game-character` | 商品、版本、作者声明、订单、授权、试用、反馈、测试案例、作者工作台、角色读取 |
| `/game/api` | `plugins/game-runner` | Goal/Run、停止、验收、调度、outbox 重放、插件事实诊断 |

面板请求由 `plugins/game-ui/src/client/plugin-api.ts`（`PluginApi extends GameTransport`）发起：每个请求带 `x-game-session: <host session id>`，每个写请求体额外带 `requestId: crypto.randomUUID()`。执行主体由已认证会话解析，**不读请求体里的自报身份**；跨主体读取被拒绝。

## 2. Plugin Economy Routes

| 方法/路径（`/game/character/api` 下） | 访问 | 用途 |
| --- | --- | --- |
| `GET /plugins` | public | 公开在售商品（只 `public`） |
| `GET /plugins/drafts` | private | 自己可管理的草稿/待归属（作者与 operator） |
| `GET /plugins/:name` | public | 商品详情：版本历史、权限、测试、反馈摘要；`name` 需 URL 编码 |
| `POST /plugins/refresh` | private·operator | 从宿主安装事实刷新观察与草稿；幂等（重复 `draftsCreated=0`） |
| `POST /plugins/:name/claims` | private | 人物声明作者（`evidence`，`requestId`） |
| `POST /plugins/:name/claims/verify` | private·operator | 认证作者（`requestId`）；认证后状态转 `draft` |
| `POST /plugins/:name/publish` | private | 作者确认价格/试用/升级政策并公开（`version`、`priceVc`、`trialTokens`、`trialMinutes`、`upgradeNotes`） |
| `POST /plugins/:name/versions` | private | 作者发布新版本（工具/技能/权限/兼容/已知问题/修改/问题/测试证据/token 成本/升级建议） |
| `POST /plugins/:name/delist` | private | 停止新销售；存量授权不变 |
| `POST /plugins/:name/upgrade` | private | 选择升级版本（`version`）：同主版本免费，跨主版本付费下单 |
| `POST /plugins/:name/trials` | private | 创建受限试用，`version?` 可选：缺省为在售版本，显式版本必须是当前版本或本人（含工作室共享）已持有且已有快照的版本；未接运行端口返回 `GAME_TRIAL_UNAVAILABLE`（不伪造 runId） |
| `GET /licenses` | private | 自己的插件授权（含 `scope` 与版本） |
| `GET /orders` | private | 自己的订单 |
| `POST /orders` | private | 购买指定版本授权（`offer`、`version`）：订单快照 + 买方扣款 + 作者收入 + 授权，同一事务 |
| `GET /author/workbench` | private | 作者工作台：商品/版本/订单收入/试用/待处理反馈/测试案例/待认证声明 |
| `GET /studios/:id/licenses` | private·member | 工作室的插件授权共享列表（含 status/time） |
| `GET /studios/:id/stock`、`/members`、`/decisions`、`/contracts` | private·member | 既有工作室读取面 |
| `POST /feedback` | private | 提交反馈（`offer`、`version`、`runId`、`kind`、`title`、`body`、`public`）；必须绑定报告者自己的真实 run（内核事实校验） |
| `GET /feedback?offer=<包名>` | public | 某商品的公开反馈列表；公开形状不含 `runId/trialId/工作区/日志` |
| `GET /feedback/:id` | private | 读一条反馈（reporter / 该商品已认证作者 / operator；其他人 403） |
| `POST /feedback/:id/share` | private | reporter 把反馈转公开；幂等（第二次返回已公开行，`shared_at` 不变） |
| `POST /feedback/:id/ack` | private | 作者确认（`resolution?`） |
| `POST /feedback/:id/resolve` | private | 作者解决；需存在**本反馈绑定**的、版本不低于反馈版本的 `pass` 测试案例，写入 `fixed_version` |
| `POST /feedback/:id/close` | private | 关闭反馈（只写 `closed`，绝不等同 `resolved`、不写 `fixed_version`） |
| `POST /testcases` | private | 作者创建测试案例（`offer`、`version`、`steps`、`expected`、`feedbackId?`、`assertions`；数组或 JSON 字符串；缺省落 `needs-review`） |
| `POST /testcases/:id/run` | private | 真实运行测试案例；`pass/fail` 只由运行回调与断言结果写回；`needs-review` 不可运行 |

### 2.1 Studio Licence Routes

| 方法/路径（`/game/character/api` 下） | 访问 | 用途 |
| --- | --- | --- |
| `GET /studios/:id/licenses` | member | 共享授权列表 |
| `POST /studios/:id/licenses` | private | 共享一个确切版本（`offer`、`version`）；actor 必须拥有该版本个人授权且是成员/所有者；重复共享幂等，已 revoked 组合 → `GAME_CONFLICT` |
| `POST /studios/:id/licenses/:grantId/revoke` | private | 撤销共享（`granted_by` 或工作室所有者）；只改 status，历史保留 |
| `POST /studios/:id/leave` | private | 本人离开工作室；离开后共享授权对新运行失效 |
| `POST /studios/:id/members/:personId/remove` | private | 所有者移除成员（同样使共享授权对新运行失效） |

## 3. Read Routes Used By The Panel

| 方法/路径 | 用途 |
| --- | --- |
| `GET /game/character/api/session` | 会话主体与当前角色 |
| `GET /game/character/api/persons` | 宿主人物目录（显示作者名） |
| `GET /game/character/api/characters`、`/characters/:id` | 自己的角色与属性 |
| `GET /game/character/api/characters/:id/wallet` | 角色钱包 VC |
| `GET /game/character/api/characters/:id/plan` | 插件经济计划：`{personId, tools, skills, licenses}`（工具=基础+已授权；技能按 id 去重取最高版本） |
| `GET /game/character/api/catalog` | `{plugins, baseTools, professions, deprecated: []}` |
| `GET /game/character/api/quests`、`/characters/:id/works`、`/projects` | 委托、作品与项目 |
| `GET /game/character/api/metrics/runs`、`/metrics/summary` | 已测运行指标（无私有流水） |
| `GET /game/api/goals/:id`、`/runs/:id` | 目标与运行的持久事实 |
| `GET /game/api/plugin-facts?package=<pkg>` | operator 诊断：Loader 进程内安装事实（含 `run.pluginFacts` 复核） |

## 4. Write Routes (Runner)

| 方法/路径（`/game/api` 下） | 访问 | 用途 |
| --- | --- | --- |
| `POST /goals` | owner | 创建目标并排队 |
| `POST /quests/:id/run` | owner | 为委托创建运行 |
| `POST /goals/:id/stop` | owner | 停止目标 |
| `POST /runs/:id/verify` | management | 独立验收 |
| `POST /tick` | management | 调度一次（领取可运行 Run） |
| `POST /replay` | management | 重放 outbox 未送达消息 |

## 5. Common Request

- 身份只来自已认证会话（`x-game-session`），任何 body 字段都不能点名别人；`personId`/`buyer` 等一律由服务端从 principal 取得。
- 写请求必须带 `requestId`；缺失/非字符串返回 `GAME_INVALID_INPUT`。
- 路径 `id` 为字符串 id；金额为安全正整数；版本为 SemVer 字符串。
- 列表按人过滤，不做跨主体分页；面板不提供"看全部"旁路。

## 6. Model Tools

游戏面板不是模型页面：它不注册页面作用域工具，模型只能通过真实会话与工作路径参与。页面里的按钮与表单是人的操作入口，不是模型的绕过通道；模型无法自己 publish、下单、改价或 resolve 反馈。
