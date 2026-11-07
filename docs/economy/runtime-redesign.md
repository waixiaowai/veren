---
title: 可运行内核重构方案
description: 针对现有实现的审查结论，以持久目标、真实 Agent 执行、可恢复队列和证据驱动修订替代人工填结果的经济数据库。
sidebar:
  order: 28
  label: 运行内核重构
draft: false
lastUpdated: 2026-11-07
---

## 1. Diagnosis

现有实现可以操作数据库，但不能被称为可持续运行的生态系统。它缺少自主驱动、真实执行、结果观测和进化产物装配四个必要环节。此前“服务激活、接口可调用、用例通过”只证明记账与页面可用，不证明系统自己工作。

| 已核实位置 | 实际行为 | 后果 |
| --- | --- | --- |
| `plugins/economy/src/evolution.ts` 的 `runTrial` | 接收调用者自报的成本、样本、验收结果后保存 | 没有执行，任何文本都可成为“通过证据” |
| `connector.ts` | 登记、批准和完成探索请求 | 没有外部协议执行器 |
| `mount.ts` | 校验授权与依赖后返回 id 列表 | 没有装配工具或创建 Agent |
| `service.ts` | 初始化数据库、恢复 funded 任务、挂 HTTP 与 token 监听 | 没有目标队列、工作循环或 Agent 驱动 |
| `economy-app/src/tools.ts` | 给页面 Agent 28 个经济操作工具 | 模型可以手工操作，但不形成自主运行 |
| `http-actors.ts` 与 HTTP handlers | 默认信任自报身份头；若干公共读和运营写无角色约束 | 不能作为可部署权限边界 |

## 2. Decision

不再围绕现有页面或表结构补一个定时器。系统主语从“经济”改为“出生即可工作的智能体”：身份来自 `agent-person`，基础能力来自宿主 preset 和已安装插件，运行器推进有预算的真实目标；验收或停止条件满足即停止。没有目标就不运行，目标没有可执行工作就等待，而不是周期性聊天。

**现在就必须好用，进化是增量而不是交付借口。** 首个版本不依赖未来新资产、市场交易或长期学习才能工作；它不自动改进也可作为稳定的任务执行系统交付。

保留账本、托管、幂等结算和 SQLite 运行时的可复用部分。暂停继续扩展市场、职业、榜单、全生态面板与手工候选管理，直到一个未购买任何资产的人能完成真实任务并稳定恢复。

## 3. Existing Capabilities

不能用一个新的 `economy` 服务吞掉现有生态。组合包通过现有 Cordis 服务和 Agent 作用域组合能力，不重造身份、工具注册、会话、笔记、论坛或连接协议。

| 已有单元 | 在运行生态中的职责 | 当前误用与修正 |
| --- | --- | --- |
| `agent-person` | 持久人、职业集合、首回合前会话绑定 | 经济另造 person 字符串，改为以真实 person id 关联钱包 |
| 宿主 preset / tools / skills | 出生时读写、终端、搜索与任务方法 | 不再要求从市场购买基础能力；Worker 必须选择有效 preset |
| `startup-autostart` 驱动路径 | `agents.create/resume`、followup、flush、withoutInitiator | 复用宿主接缝，不复制一套不同的会话规则 |
| `dsh-superagent` 实践 | 持久队列、并发槽、退避、事件观测与恢复 | 提取适用机制，不搬入整个超级 Agent |
| `notebook` | 私有持久笔记与经验卡片 | 作为可选技能与工具装配，不另建经验数据库 |
| `forum` / IM | 讨论、协作、通知 | 复用其主体和事件，不在 economy 重造聊天 |
| `crawler` 等连接器 | 特定外部世界的授权访问 | 目录展示实际安装与可用能力，不把 artifactRef 当插件 |

市场只负责后来新增的可安装 DSH 插件、技能或组合资产。内置基础工具与宿主能力不出售、不消耗次数，也不因市场为空而无法出生。

## 4. Minimal Kernel

| 单元 | 单一职责 | 不做什么 |
| --- | --- | --- |
| `Goal` | 保存目标、验收、预算、停止条件与当前修订 | 不直接调用模型 |
| `Run` | 持久执行意图、租约、尝试、会话引用和状态 | 不把进程内 Promise 当持久状态 |
| `Scheduler` | 只领取满足条件的一个运行，租约过期可重领 | 不周期唤醒无工作目标 |
| `Worker` | 通过宿主创建或恢复 Agent，投递工作并持久确认 | 不自报执行成功 |
| `Observer` | 从会话日志、工具结果和 token 投影收集事实 | 不接受模型自报 token 或验收 |
| `Verifier` | 执行确定性检查；开放判断标待人工或独立复核 | 不让被评 Agent 自审 |
| `Learner` | 从失败和成功生成工作资产修订与对照运行 | 不自动安装或扩大权限 |
| `Economy` | 为真实运行提供预算、授权与结算 | 不驱动 Agent，不代替进化 |

Goal 和 Run 是唯一调度真相。事件仅用于唤醒，数据库始终可重建队列；内存定时器丢失不丢工作。

## 5. Run Lifecycle

```text
draft → queued → leased → dispatched → observing
  → verifying → completed
  → revising → queued（有剩余预算与明确改进假设）
  → waiting（需要输入、授权或外部依赖）
  → retryable（基础设施失败，受次数与退避约束）
  → stopped（预算、停止条件或用户停止）
  → failed（不可恢复且证据完整）
```

每次状态转移带 `goalId`、`runId`、`revision`、幂等键、时间与原因。领取运行使用持久租约和单写者；同一时刻只有一个 Worker 能推进该 Run。Agent 会话可复用，但新尝试使用新消息幂等键，不重复验收或扣款。

## 6. Autonomous Loop

```ts
async function tick(engine: Engine): Promise<TickResult> {
  const run = await engine.runs.claimNextEligible()
  if (run === undefined) return { kind: 'idle' }
  const goal = await engine.goals.requireActive(run.goalId)
  const budget = await engine.budgets.reserve(run, goal)
  const session = await engine.worker.ensureSession(run)
  await engine.runs.markDispatched(run, session.id)
  await engine.worker.deliverOnce(run, session)
  return { kind: 'observing', runId: run.id }
}
```

`tick` 只启动和确认工作，不在调度事务中等待模型完成。真实 `session/event` 唤醒 Observer；Observer 识别终态后进入 Verifier。宿主启动、会话事件、外部连接事件、人工批准与租约恢复只负责触发 `tick`，没有统一永不停止的 while 循环。

同一 Goal 的后续修订必须有证据缺口、剩余预算和未达停止条件。连续相同失败、无新假设或预算不足时停止，禁止“为了持续进化”无限重试。

## 7. Host Integration

复用现有 `startup-autostart` 已验证的宿主路径：Web profile 使用 `sessionController.create/resolveAgent`，无控制器环境使用 `agents.create/resume`；通过 `followup` 唤醒、`sessions.flush` 确认持久投递、`agents.withoutInitiator` 避免发起者递归。只提取通用驱动接口，不依赖 startup 的一次性 latch 或它的业务表。

Worker 所需的 `agents`、`sessions` 与持久化能力显式声明；Web 专属 `sessionController` 用能力适配器，不让 headless 部署永久等待。身份通过 `AgentPersonToken` 创建、读取和绑定，钱包只保存该真实 id 的关联。首个可运行版本使用宿主已有 `standard` preset，继承它的读写、终端与搜索工具；权限按目标 workspace 和工具白名单最小化，不能默认 `danger-full-access`。

在 `agent/created` 之后、首条工作消息之前检查实际工具面与 person 绑定；缺基础读写、身份、模型或工作区时 Run 进入明确的配置失败，不创建一个“活着但不能工作”的假人。市场目录读取实际插件/工具注册与能力清单，不把未安装的 `artifact://` 文本展示为可购买能力。

## 8. Evidence And Learning

每次 Run 记录 `goalRevision`、资产修订、模型选择、会话 id、投递消息 id、逐项验收、真实 token 投影与工具结果。未知字段保持未知。模型写出的总结是待验证材料，不是事实来源。

首个版本只实现两种检查：确定性文件/命令检查，以及独立人工验收。之后才增加独立评审 Agent；它也不能单独修改账本或授予权限。Learner 修改同一工作资产的草稿，保留修订链；新默认只在后续 Run 使用，当前会话不热替换。

“更好”只在相同目标和检查下比较，保留质量、成本与人工干预各维度。没有真实新证据时允许不进化，不能从手工填写 trial 进入晋升。

## 9. Security Corrections

1. 默认拒绝匿名写操作；身份来自宿主认证会话，而不是任意自报请求头。
2. 本地可信头模式必须显式配置为开发适配器，生产没有认证适配器则服务拒绝暴露 HTTP。
3. 运营视图、身份目录、参数修改、拨款和验收均有资源或角色授权；开发默认不是生产默认。
4. 插件创建的执行会话使用受限 cwd、preset、工具白名单和每目标预算，不继承调用会话全部权限。
5. 插件安装、外部写入、凭据和付款是独立批准，不以一次“启动生态”永久授权。

## 10. Migration

保留 `packages/economy-domain` 的 id、金额、用量、状态谓词与可复用账本函数。新增独立 Goal/Run 持久模型，不把调度职责散入 Quest、Trial 和 Candidate。旧 evolution 表降级为只读历史导入来源，不再接受自报 Trial 写入。

已有 Quest 可作为 Goal 的一种有偿类型，但不强制所有目标经过 VC。Mount 被真实 Worker 的能力解析取代，返回“已授权 id 列表”不再被称为已装配。Connector 必须绑定具体协议执行器，否则只显示未配置，不展示可探索假象。

## 11. Acceptance

| 编号 | 场景 | 必须观察到的结果 |
| --- | --- | --- |
| RT-00 | 创建 agent-person，不购买任何资产，启动最小目标 | 自动绑定真实身份，具备宿主基础读写、Shell 与交流能力，完成真实交付 |
| RT-01 | 用户创建一个最小目标后不做任何页面操作 | 自动创建受限 Agent、投递工作、得到真实交付并完成检查 |
| RT-02 | 投递后、执行中和验证前分别重启宿主 | 同一 Run 恢复，无重复目标、重复验收或重复扣款 |
| RT-03 | 无目标、等待批准、达到停止条件 | 无新模型调用、无后台空转，状态与下一步明确 |
| RT-04 | 模型报告“全部通过、0 token”但日志或检查相反 | 不通过、不晋升、不结算，保存实际证据 |
| RT-05 | 一个修订连续失败、预算耗尽或无新假设 | 停止后续运行，保留资产和失败原因 |
| RT-06 | 伪造身份、越权读取、匿名运营写 | 默认拒绝；开发适配器需显式开启且有显著标识 |
| RT-07 | 一个真实目标需要改进技能 | 工作资产被修订，下一 Run 使用新修订，旧运行仍可复现 |
| RT-08 | 运行同类型第二个目标 | 实际复用既有资产；成本和质量来自真实运行对比 |

RT-00 与 RT-01 是最高优先级。没有它们，市场、进化表、面板数量和大量单元测试都不代表可用。

## 12. Delivery Order

先组合 `agent-person` 与宿主 standard preset，实现 Goal/Run、真实 Worker、Observer、人工验收和重启恢复，跑通一个无 VC、无购买目标。再接确定性 Verifier 和真实插件目录。预算结算、单资产修订、更多生态位和外部连接器均为之后增量。每一步都必须有真实 Loader 组合测试和稳定节点手工运行证据，不以数据库函数测试替代运行验收。
