---
title: 权限与多主体
description: 人物、作者、买家、operator 与运行时的权限边界、作者认证、隔离与已知宿主限制。
sidebar:
  order: 15
  label: 权限与多主体
draft: false
lastUpdated: 2026-11-08
---

## 1. Principals

权限主体是已认证的宿主会话对应的 **agent-person 人物**。面板从宿主会话拿到 `sessionId`，服务端据此解析 principal；`personId` 是长期经济身份，会话只是执行载体。请求体里的任何身份字段都不被信任：`buyer`、`personId`、`author_person` 一律由服务端从 principal 取得。

另有一类 `operator` 主体（部署管理者），只能用于明确的管理动作：刷新安装事实、认证作者、读取进程内插件诊断。operator 不是"超级玩家"，不参与买卖。

## 2. Roles

| 角色 | 资源 | 允许的动作 | 判定与条件 |
| --- | --- | --- | --- |
| 任意人物 | 公开商店 | 浏览 `public` 商品与详情 | 无需登录也可读公开面；写操作必须已认证 |
| 买家 | 自己的钱包 | 下单、试用、提交反馈 | 已认证；余额足够；`requestId` 幂等 |
| 作者（已认证） | 自己声明的商品 | 发布版本、publish 政策、delist、处理反馈、写测试案例 | `game_author_claim.status=verified`；非作者返回 `GAME_NOT_OWNER`/`GAME_FORBIDDEN` |
| 声明人（未认证） | 自己的声明 | 提交作者声明 | 认证前不能 publish；商品保持 `pending-owner` |
| operator | 部署管理 | `POST /plugins/refresh`、`claims/verify`、`GET /game/api/plugin-facts` | 仅管理面；不获得钱包或商品所有权 |
| 运行时 | 本次 Run | 按授权装配、枚举工具、记录 `pluginScope` | 只装已授权且兼容的版本；失败逆序清理 |

## 3. Isolation

- 私有读默认附加 principal：`GET /licenses`、`GET /orders`、`GET /author/workbench`、`GET /plugins/drafts` 只返回调用者自己的行；作者工作台只聚合属于自己的商品/订单/试用/反馈。
- 反馈读：`GET /feedback/:id` 仅 reporter、该商品已认证作者与 operator；`POST /feedback/:id/share` 仅 reporter（幂等）。公开列表 `GET /feedback?offer=<包名>` 使用不含 `runId/trialId/工作区/日志` 的公开形状。
- 反馈写：上报前必须由内核事实证明 reporter 拥有该 run（`RunFactPort` 的 run/goal.createdBy/`run.pluginRun`/`run.pluginScope`）；伪造他人 run 一律拒绝。
- 公开面只有 `GET /plugins`、`GET /plugins/:name`、`GET /catalog` 等只读投影；草稿绝不会出现在公开目录。
- 越权统一返回 `GAME_FORBIDDEN`/`GAME_NOT_OWNER`，不泄漏目标是否存在。
- 面板不提供"一个身份看所有账本"的旁路；跨主体统计若要做，必须另立只读聚合接口（当前未实现）。

## 4. Author Binding

作者身份**只**来自 `game_author_claim`：

1. 人物对包名提交声明（`evidence`，`requestId`）。
2. `package.json` 的 author 文本、安装者身份都只是线索，不构成归属。
3. operator 调用 `claims/verify` 后，声明转 `verified`，商品从 `pending-owner` 转 `draft`。
4. 安装他人插件不会把安装者写成作者；无认证作者的商品不可售。

## 5. Operator Surface

`POST /plugins/refresh` 从宿主 Loader 真实事实刷新观察行与草稿；重复调用幂等（`draftsCreated=0`）。`GET /game/api/plugin-facts?package=<pkg>` 返回进程内安装事实（入口、`baseUrl`、版本、模块是否加载），用于复核 `run.pluginFacts`。两者都不改余额、不改订单、不改授权。

## 6. Session And Identity Limits

- 面板通过 `sessionId` 读取"我是谁"；没有会话就没有面板动作（与 Conversation 面板一致的 Session 可选外壳）。
- **已知宿主限制**：新会话会复用 `standard` 空白会话的预设，因此同一浏览器里创建第二个职业身份（如 artisan 买家）需要走宿主正式 RPC `session/create {agentPreset:"artisan"}`；不能用"再点一次新建会话"得到不同职业。这是宿主行为，本方案不改宿主，只在启动步骤里记录。
- 身份不可伪造：绑定的是 agent-person 的持久 person id，不是自报字符串。

## 7. Delegation

面板授予的是"以当前人物身份操作"的权限，不是把宿主账号密码交给模型或页面。模型不能转授权限、提升额度、给自己 publish 或 resolve 反馈；写动作只能由人在面板点击（或宿主 RPC 的显式管理动作）触发。

## 8. Runtime Permissions

试用的工具白名单移除外部写入、凭据与发布类工具，工作区限制在 `trials/<person>/<trialId>`，token 与分钟有上限；正式运行按授权版本装配，权限声明与实际注册面不一致时拒绝（`PLUGIN_PERMISSION_DENIED`/`PLUGIN_TOOL_NOT_REGISTERED`）。插件安装、外部写入、凭据与付款是彼此独立的动作，不存在"启动生态即永久授权"。
