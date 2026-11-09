---
title: 可运行内核与插件装配
description: 以持久 Goal/Run、真实 Agent 执行、恢复围栏与 license 驱动装配替代人工填结果；记录历史诊断、当前内核、装配失败码与验收。
sidebar:
  order: 28
  label: 运行内核与装配
draft: false
lastUpdated: 2026-11-08
---

## 1. Diagnosis

历史实现（已删除的装备经济应用）可以操作数据库，但不是可持续运行的系统：缺少自主驱动、真实执行、结果观测与能力装配四个环节，"服务激活、接口可调用、用例通过"只证明记账与页面可用。

| 历史位置（已删除，commit 可查） | 实际行为 | 后果 |
| --- | --- | --- |
| 旧 `runTrial` | 接收调用者自报的成本、样本、验收结果 | 任何文本都能成为"通过证据" |
| 旧 `mount` | 校验授权后返回 id 列表 | 没有装配工具或创建 Agent |
| 旧 `service` | 初始化库、恢复任务、挂 HTTP | 没有目标队列、工作循环或 Agent 驱动 |
| 旧经济应用 | 给页面模型 28 个经济操作工具 | 模型可手工操作，但不形成自主运行 |

这些是"为什么需要内核"的历史依据，不是当前能力；旧包已从仓库删除。

## 2. Decision

系统主语是"出生即可工作的智能体"：身份来自 `agent-person`，基础能力来自宿主 preset 与基础工具，运行器推进有预算的真实目标，验收或停止条件满足即停止；没有目标就不运行，没有可执行工作就等待，而不是周期性聊天。

**现在就必须好用。** 首个版本不依赖未来新资产或长期学习才能工作；不自动改进也可作为稳定任务执行系统交付。插件经济在此之上把"新能力"落实为真实插件版本与授权装配。

## 3. Existing Capabilities

| 单元（真实包） | 职责 | 不做什么 |
| --- | --- | --- |
| `agent-person` | 持久人物、职业、会话绑定 | 不代替账本 |
| 宿主 preset / 基础工具 | 出生读写、终端、搜索与交流 | 不从市场购买基础能力 |
| `plugins/game-kernel` | Goal/Run、租约围栏、调度、恢复、outbox、终局 | 不调用模型 |
| `plugins/game-character` | 角色、委托、钱包、工作室、插件商品/订单/授权/反馈/测试 | 不驱动 Agent |
| `plugins/game-runner` | 计划、派发、观察、验收、license 装配、试用/测试桥 | 不自报成功 |
| `plugins/game-ui` | 面板读取与写动作入口 | 不绕过权限 |

## 4. Minimal Kernel

| 单元 | 单一职责 | 不做什么 |
| --- | --- | --- |
| Goal | 保存目标、验收、预算、停止条件与修订 | 不直接调用模型 |
| Run | 持久执行意图、租约、尝试、会话引用与状态 | 不把进程内 Promise 当持久状态 |
| Scheduler / pump | 只领取满足条件的一个运行；租约过期可重领 | 不周期唤醒无工作目标 |
| Worker（host-worker） | 通过宿主创建/恢复 Agent，投递工作并持久确认 | 不自报执行成功 |
| Observer | 从会话事件、工具结果与 token 投影收集事实 | 不接受模型自报 token/验收 |
| Verifier | 执行确定性检查；开放判断标待人工/独立复核 | 不让被评 Agent 自审 |
| Economy | 为真实运行提供预算、授权、**快照装配**、席位与断言 | 不驱动 Agent，不代替作者发布 |

Goal 与 Run 是唯一调度真相；事件只用于唤醒，数据库始终可重建队列，内存定时器丢失不丢工作。**没有**"Learner"自动改写能力：插件升级是作者明确的生产活动，不是自动进化。内核写入经单数据源事务队列串行化（`installTransactionGuard` / `transactionWithin`，嵌套事务以 `GAME_NESTED_TRANSACTION` 拒绝）；该队列只覆盖 kernel 自己的数据源，character 的独立库不在同一队列。

## 5. Run Lifecycle

```text
queued → leased → dispatched → observing → verifying → completed
                                    ↘ failed / stopped / waiting / retryable
completed → revising（有剩余预算与明确改进假设时才可能再次排队）
```

状态闭集：`queued`、`leased`、`dispatched`、`observing`、`verifying`、`completed`、`revising`、`waiting`、`retryable`、`stopped`、`failed`。每次转移带 `goalId`、`runId`、修订、幂等键、时间与原因；领取使用持久租约与单写者，同一时刻只有一个 Worker 能推进该 Run。新尝试使用新消息幂等键，不重复验收或扣款。受限运行（试用/测试案例）的席位以 **runId** 为主键，goal metadata 的 `pluginSeat` 固定本次运行的授权/上限/工作区；终局只释放该 run，同人并发两个运行互不串号。

## 6. License 计划、快照装配与断言

1. **计划**：`preset 基础工具 ∪ 已授权插件工具`；步骤 = 职业步骤 ∪ 技能步骤；验收 = 委托验收 ∪ 技能检查；预算 = `focus × TOKENS_PER_FOCUS × (1 + budgetBonusBp/10000)`，试用再取 `min(预算, 试用 token 上限)`；`fingerprint` 与顺序无关。计划读 runId 对应的席位，其次个人（含工作室共享）授权。
2. **无授权事实即 fail loud**：没有 license 接缝或没有授权快照时抛 `GAME_PLAN_UNAVAILABLE`（带 `no-plugin-economy` / `no-licence-snapshot` 原因）；只有显式 `allowDefaultPlan` 的内部组合才允许保守计划。
3. **快照优先**：装配先向 character 要**确切发布版本**的不可变快照（`game_plugin_snapshot`），逐文件校验哈希与模块声明的 `metadata.version`，再从快照 `entryLocator`（绝对 file URL）import——**禁止对已授权包用裸说明符**；快照副本的 `node_modules` 只是加载基础设施链接，不进入被哈希的字节集合。
4. **装配与事实**：装进该 agent 的 cordis 作用域后枚举 `tools.schemas()` 证明声明工具真实出现；成功落 `run.pluginFacts`（含 `verified/contentHash/entryLocator`）与 `run.pluginSnapshot {packageName, version, contentHash, entryLocator, verified:true}`，并记 `run.pluginScope`；失败逆序清理。
5. **失败码（八个）**：`PLUGIN_NOT_INSTALLED`、`PLUGIN_NOT_LICENSED`、`PLUGIN_VERSION_INCOMPATIBLE`、`PLUGIN_VERSION_UNAVAILABLE`、`PLUGIN_VERSION_MISMATCH`、`PLUGIN_VERSION_CONFLICT`、`PLUGIN_PERMISSION_DENIED`、`PLUGIN_TOOL_NOT_REGISTERED`。旧版本无快照 → `PLUGIN_VERSION_UNAVAILABLE` + `upgradeAvailable:'true'`；字节/模块版本不符 → `PLUGIN_VERSION_MISMATCH`；同版本内容变化 → `PLUGIN_VERSION_CONFLICT`。
6. **试用**：受限工作区 `trials/<person>/<trialId>`、token/分钟上限、工具白名单（移除外部写入/凭据/发布类），绝不自动转正式授权；`version?` 只允许当前版本或本人已持有且已有快照的版本；到期以 `failWithDelivery` 判失败并回写证据。
7. **测试案例与断言**：案例固定使用**案例自己的版本**（需该版本快照）；运行完成且笔记验收通过后，在 license 作用域卸载前执行 `assertions_json` 的断言（`tool-result` 真实调工具 / `file` 读受限工作区 / `host-fact` 读内核事实），逐条写证据；全部通过 → `pass`，任一失败 → `fail`，无断言 → `needs-review`（不可运行、不可 resolve）。`close` 只关闭，绝不等于 `resolved`。
8. **释放**：断言执行完后，Run 完成/失败/停止/卸载都逆序卸载本次装配，不留全局残留。

## 7. Host Integration

复用宿主路径：`sessionController.create/resolveAgent`（Web）或 `agents.create/resume`（无控制器），`followup` 唤醒、`sessions.flush` 确认持久投递、`agents.withoutInitiator` 避免发起者递归。工作区按目标 workspace 与工具白名单最小化，不默认 `danger-full-access`。

**已知宿主限制**：新会话会复用 `standard` 空白会话预设，第二职业身份需正式 RPC `session/create {agentPreset}`；本方案不改宿主，只在文档与启动步骤记录。

## 8. Evidence

- 试用 run `run_84a2806c…` 与升级后 run `run_687188fa…` 均 `completed attempt 1`，`run.pluginScope.installed` 记录真实包/版本/工具；`pluginFacts` 记录 `moduleLoaded:true` 与 `baseUrl`。
- 快照装配：`old-license-run-0.3.0.json` 的 `run.pluginSnapshot` 记录 0.3.0 `contentHash` 与 `entryLocator`，run 事实序列包含 `run.pluginSnapshot`/`run.pluginScope`；`concurrent-trials.json` 记录 0.4.0 `contentHash` 与两个并发 run 各自 completed。
- 断言与席位：`trial-assertion-flow.json`（两条断言 pass）、`testcase-assertion-negative.json`（错误期望 → fail；manual → needs-review 且运行被 `GAME_RULE_REFUSED` 拒绝）；`buyer-pinned-trial-old.json`/`new.json` 证明 0.3.0 与 0.4.0 的受试版本各自运行。
- 验收总表：`plugins/game-kernel`、`game-runner`、`game-character`、`game-ui`、`game-domain` 测试与游戏门禁见 `implementation.md` §25/§28。
- 诊断路由 `GET /game/api/plugin-facts?package=<pkg>` 供 operator 复核进程内事实。

## 9. Security Corrections

1. 默认拒绝匿名写；身份来自已认证会话，不读自报头。
2. operator 动作（刷新、认证、诊断）与玩家动作分面，operator 不获得钱包或商品。
3. 运营/管理接口必须有角色判定；开发默认不是生产默认。
4. 试用与测试运行使用受限 cwd、preset、工具白名单与预算，不继承调用会话全部权限。
5. 插件安装、外部写入、凭据与付款是独立批准，不存在"启动生态即永久授权"。

## 10. Migration

旧装备授权只在显式映射 `(installRef → offer, version)` 时迁移为 `game_license`，幂等且从不移动资金；无映射行进入 pending（真实库 13 行），不自动发放。旧装备/材料/耐久/配方/槽位不迁移；旧表保留只读归档，移出实体清单。旧路由删除由 `legacy-routes-removed.spec.ts` 钉住。

## 11. Acceptance

| 编号 | 场景 | 必须观察到的结果 |
| --- | --- | --- |
| RT-00 | 创建人物，不购买任何资产，启动最小目标 | 自动绑定身份，具备基础工具，完成真实交付 |
| RT-01 | 用户创建最小目标后不做页面操作 | 自动创建受限 Agent、投递、得到交付并完成检查 |
| RT-02 | 投递后/执行中/验证前重启宿主 | 同一 Run 恢复，无重复目标/验收/扣款 |
| RT-03 | 无目标、等待批准、达到停止条件 | 无新模型调用、无后台空转，下一步明确 |
| RT-04 | 模型报告"全部通过、0 token"但日志相反 | 不通过、不晋升、不结算，保存实际证据 |
| RT-05 | 购买插件后真实装配 | `run.pluginSnapshot`（contentHash/entryLocator/verified）与 `run.pluginScope` 记录确切版本与工具，`pluginFacts` 可复核 |
| RT-06 | 未授权/不兼容/未注册/无快照 | 八个稳定码之一拒绝，逆序清理，不留假能力；旧版本无快照给升级提示 |
| RT-07 | 试用/测试案例到期或失败 | 终局回写（passed/failed/stopped/needs-review），不悬挂 `running`；断言逐条留证据 |
| RT-08 | 同一 `requestId` 重复下单/刷新 | 返回原结果，不二次扣款/发钱/造商品 |
| RT-09 | 反馈绑定伪造 run / 他人 run / 错版本 | `GAME_NOT_FOUND`/`GAME_NOT_OWNER`/`GAME_INVALID_INPUT` 拒绝；私有读只给 reporter/作者/operator；公开视图无 runId |
| RT-10 | resolve 无本反馈绑定 pass 案例 / close | `GAME_CONFLICT`（带 neededVersion）；close 只写 closed，不写 resolved/fixed_version |
| RT-11 | 案例断言真实通过/失败/无断言 | pass 逐条证据；fail 指出失败断言；manual 案例 needs-review 不可运行不可 resolve |
| RT-12 | 同人并发两个试用 + 重启 | 两个 runId/工作区互不串号，终局只释放各自席位；重启从 `run.pluginRun` 重建 |
| RT-13 | 工作室共享 → 撤销/离开 | 新运行 `run.pluginScope` 含/不含共享包准确变化；历史 run 事实不变；重复共享幂等 |

RT-00 与 RT-01 是最高优先级；真实机证据见 `implementation.md` 与 `artifacts/game-browser/`。

## 12. Delivery Order

内核、真实 Worker、Observer、人工验收与重启恢复已落地；插件计划与装配、试用/测试桥、商品/订单/授权/反馈闭环已落地。之后增量是：退款接口、风险暂停（`suspended` 路由）、参考价、完整经济指标与真人可用性试跑；每一步都需真实 Loader 组合测试与稳定节点证据，不以数据库函数测试替代运行验收。
