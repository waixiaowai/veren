---
title: 状态模型
description: 商品、版本、试用、订单、反馈、测试案例与授权的真实状态与非法操作。
sidebar:
  order: 17
  label: 状态模型
draft: false
lastUpdated: 2026-11-08
---

## 1. Offer States

商品状态来自宿主安装事实与作者动作，不由页面文案反推：

<details>
<summary>图源码</summary>

```mermaid
stateDiagram-v2
  [*] --> PendingOwner: 观察到的插件，无认证作者
  PendingOwner --> Draft: 作者声明 + operator 认证
  Draft --> Public: 作者 publish（价格/试用/升级政策）
  Public --> Delisted: 作者 delist（停止新销售）
  Delisted --> Public: 重新 publish
  Public --> Suspended: 风险隔离（状态值已定义）
  Suspended --> Public: 处置完成并公开原因
  Delisted --> [*]
  Suspended --> [*]
```

</details>

`pending-owner` 是缺认证作者时的默认状态，**不可销售**；`draft` 需作者本人；只有 `public` 出现在公开商店。`suspended` 值域已在领域与表结构中定义，但**当前未提供**触发路由（风险隔离属待办），不得描述为已可用。下架不改变存量授权。

## 2. Version States

版本行是**不可变**声明：`(offer_name, version)` 唯一。发布即终态，没有"回退到草稿"；修复必须发布新版本。版本字段包括工具、技能、权限、兼容范围、已知问题、修改说明、修复的问题、测试证据、token 成本、升级建议与发布者。

发布时同时抓取 `game_plugin_snapshot`（同一 `(offer_name, version)` 唯一，append-only，触发器拒绝 UPDATE，同内容幂等、内容变化 `GAME_SNAPSHOT_CONFLICT`）；运行从快照 `entryLocator` 加载。快照是"已售字节"的状态，不随宿主当前安装变化；旧版本没有快照即不可运行（`PLUGIN_VERSION_UNAVAILABLE` + 升级提示）。

## 3. Trial States

`created → running → passed | failed | stopped`。

- 创建（`created`）只写行与受限参数；`version` 缺省为在售版本，显式版本必须是当前版本或本人已持有且已有快照的版本（否则 `GAME_RULE_REFUSED` 并带 current/owned 清单）。
- 席位以 **runId** 为主键：goal metadata `pluginSeat` 固定本次运行的授权/上限/工作区；同人并发两个试用互不串号，终局只释放该 run；重启从 `run.pluginRun` 重建。
- `passed` 只在 Run 真实完成时；`failed` 在 Run 失败或到达试用截止时刻；`stopped` 在显式停止。
- 终态不重开；同一 Run 的终局回写去重，不重复回报。
- 试用**不**产生授权、订单或奖励；到期失败走 `failWithDelivery` 回写证据。

## 3.1 Shared Licence States

工作室共享授权 `active → revoked`（撤销只改 status，历史保留）。一个 `(studio, offer, version)` 组合只允许一行；重复共享返回同一行；已 `revoked` 的组合重新共享 → `GAME_CONFLICT`（需新版本）。成员离开/被移除或撤销后，该共享不再进入 `licensesOf` 的下一次运行；历史 `run.pluginScope` 不变。

## 4. Order States

`paid`（含免费升级的 0 VC 订单）与 `refunded` 是订单状态值域；`business_key` 唯一，重复请求返回同一订单。

```mermaid
stateDiagram-v2
  [*] --> Paid: POST /orders（快照 + 扣款 + 作者收入 + 授权，同一事务）
  Paid --> Paid: 同 requestId 重放 / 已拥有版本 reused
  Paid --> Refunded: 合规退款（本版未提供路由）
```

退款接口本版**未实现**；任何界面或文档不得承诺退款按钮。重复购买同版本返回 `alreadyOwned`（不新增授权、不扣费）；跨主版本升级是新的付费订单，同主版本升级是 0 VC 订单。

## 5. License States

授权按 `(person, offer, version)` 唯一，只有"持有的确切版本"这一事实，没有装备经济的次数/期限/耐久语义：

- 同一插件可同时持有多个版本（购买历史），计划按技能 id 去重取最高授权版本；
- 下架与暂停销售不影响已持有授权；
- 装配是**每次运行**的动作，失败逆序清理；授权存在不等于本次运行装配成功；
- 旧装备授权迁移：只有显式映射能落到真实 `(package, version)` 的行才发放，其余进入 pending 清单，**不自动发放**（真实库 13 行 pending）。

## 6. Feedback States

`open → acked → resolved`，任意阶段可 `closed`；`resolved` 只有作者可执行，且必须存在**本反馈绑定**的 `pass` 测试案例（`feedback_id` 相同、同商品、版本不低于反馈版本），并把该案例版本写入 `fixed_version`。

- `close` 只写 `closed`/resolution，绝不等于 `resolved`、不写 `fixed_version`。
- 默认 `private`（仅 reporter、已认证作者、operator 可读）；`public` 可由报告时显式选择，或 reporter 事后 `POST /feedback/:id/share`（幂等，`shared_at` 不变）；公开视图不含 `runId/trialId/工作区/日志`。
- `game_feedback_run_uq (offer_name, version, reporter, run_id)`：同一 run 同一人只有一条反馈。

## 7. Test Case States

`draft | needs-review → running → pass | fail`。

- 创建是作者专属：带合法 `assertions` → `draft`/`manual=0`；不带断言 → `needs-review`/`manual=1`；断言非法 → `GAME_INVALID_INPUT`。
- `needs-review` **不可启动运行**（`GAME_RULE_REFUSED`）也**不可用于 resolve**（人工复核出口）。
- 运行固定使用**案例自己的版本**（需该版本快照），不因在售版本前进而改写案例版本。
- `running` 由真实运行开始；`pass/fail` 只来自运行回调 + 断言结果，不接受模型自报；无断言 → `needs-review`；停止/不可判 → `draft`。
- 断言逐条写证据（`actual.evidence`），任一失败即 `fail`；作用域已释放即失败，绝不静默通过。
- 与反馈通过 `feedback_id` 关联；部分唯一 `(feedback_id, version)`，新版本修复用新案例，旧案例结论不可变。

## 8. Run States

运行由内核持久化管理：`draft → queued → leased → dispatched → observing → verifying → completed`，另有 `waiting`（需输入/授权）、`retryable`（基础设施失败，受退避约束）、`stopped`（预算/停止条件/用户停止）与 `failed`（不可恢复）。每次转移带 `goalId`、`runId`、租约/围栏与幂等键；同一时刻只有一个 Worker 能推进同一 Run。

## 9. Illegal Operations

| 操作 | 结果 |
| --- | --- |
| 未认证作者 publish | `GAME_FORBIDDEN` / `GAME_RULE_REFUSED`（不公开） |
| 非作者发布版本或 delist | `GAME_NOT_OWNER` / `GAME_FORBIDDEN` |
| 已拥有版本重复购买 | 返回原授权，`alreadyOwned`，不扣费 |
| 改已售版本内容 | 拒绝；只能发新版本 |
| 无 pass 测试案例 resolve 反馈 | `GAME_CONFLICT`（带 `neededVersion`） |
| 用别的反馈的 pass 案例 resolve | 拒绝（只认本反馈绑定） |
| `close` 后宣称已修复 | 状态只到 `closed`，无 `fixed_version` |
| 运行 `needs-review` 案例 | `GAME_RULE_REFUSED`（人工复核） |
| 改写已存快照 | 触发器拒绝 UPDATE；运行哈希校验失败 `PLUGIN_VERSION_MISMATCH` |
| 旧版本无快照仍装配当前版本 | 拒绝 `PLUGIN_VERSION_UNAVAILABLE` + 升级提示 |
| 撤销后重新共享同一组合 | `GAME_CONFLICT`（历史保留，需新版本） |
| 下架后装配存量授权 | 允许（下架不撤权） |
| 试用中装配未授权工具 | `PLUGIN_NOT_LICENSED` / `PLUGIN_PERMISSION_DENIED` |
