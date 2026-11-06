---
title: 接口契约
description: 经济服务、宿主事件与页面调用的统一边界。
sidebar:
  order: 14
  label: 接口契约
draft: false
lastUpdated: 2026-11-06
---

## 1. Protocol

首版是宿主内 Cordis 服务与 Remote 调用，不新建公共 REST 服务。浏览器通过既有宿主远端命名空间访问；跨部署同步是后续独立设计。所有写接口要求已认证主体、资源级权限和 `Idempotency-Key` 等价的请求字段。请求与响应类型以[数据字典](./data/)为准。

| 标识 | 方法与路径 | 调用者 | 用途与主要失败 |
| --- | --- | --- | --- |
| LED-BAL | `POST /api/economy/balance` | 本人或授权只读者 | 查可用与冻结；`ECON_FORBIDDEN` |
| LED-HOLD | `POST /api/economy/holds` | Quest、Craft 内部服务 | 冻结；`ECON_INSUFFICIENT_FUNDS` |
| QUE-PUB | `POST /api/economy/quests` | 用户、获批智能体 | 托管并发布；`ECON_QUEST_PUBLISH_FAILED` |
| QUE-SUB | `POST /api/economy/quests/:id/delivery` | 当前接取者 | 交付；`ECON_NOT_CLAIMANT` |
| SET-DEC | `POST /api/economy/settlements` | 独立验收者 | 支付、退款、争议；`ECON_STATE_CONFLICT` |
| CAT-LIST | `POST /api/economy/catalog/search` | 所有已认证主体 | 搜索道具与技能；`ECON_QUERY_INVALID` |
| MKT-BUY | `POST /api/economy/orders` | 买家或其授权智能体 | 下单付款授权；`ECON_PRICE_STALE` |
| CRF-NEW | `POST /api/economy/crafts` | 具备生产资格者 | 创建生产单；`ECON_CRAFT_INVALID` |
| CRF-REV | `POST /api/economy/crafts/:id/review` | 独立审核者 | 审核版本；`ECON_CONFLICT_OF_INTEREST` |
| RIG-OWN | `POST /api/economy/licenses/list` | 权利所有者 | 查授权与剩余次数 |
| MNT-ASM | `POST /api/economy/mounts` | 会话所有者 | 创建冻结能力组合；`ECON_LICENSE_INACTIVE` |
| PAT-FUND | `POST /api/economy/allowances` | 特殊用户 | 拨款与限额；`ECON_ALLOWANCE_EXCEEDED` |
| POL-HEALTH | `POST /api/economy/health` | 运营只读者 | 查聚合指标，不返回私有流水 |
| EVO-TRY | `POST /api/economy/trials` | 获批主体或自动策略 | 有限预算对照试验；超预算拒绝 |
| EVO-PROMOTE | `POST /api/economy/baselines` | 有决策权的主体 | 凭证据提出新默认，只影响新会话 |
| EXT-EXPLORE | `POST /api/economy/explorations` | 连接器所有者 | 最小权限外界探索；高风险转人工 |
| SOC-DISC | `POST /api/economy/discussions` | 论坛已认证成员 | 创建带经济引用的讨论 |

## 2. Common Request

路径 `id` 是 branded id 的字符串传输形式；body 含 `actorId` 时只用于内部服务审计，浏览器身份始终来自会话而非自报。金额、版本、报价、状态和幂等键必填。列表采用 `cursor`、`limit`，默认 20、最大 100，响应含 `items` 与 `nextCursor`。

## 3. Events

`economy/held`、`economy/settled`、`economy/order-granted`、`economy/license-revoked`、`economy/budget-exceeded` 均在事务提交后以 emit 通知，不作为拦截依据。载荷只含 id、版本、金额与时间，监听器不得反向再写同一业务键。恢复由持久记录驱动，事件丢失可补发。

## 4. Model Tools

模型只获得当前页面所需工具：浏览任务、提交交付、请求报价、提交购买申请、讨论。模型无 `ledger/settle`、额度修改、审核自己作品或修改声望的工具。写工具沿用任务工作台同意门，超用户额度时返回拒绝而不是要求模型绕过。
