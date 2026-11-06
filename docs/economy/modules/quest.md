---
title: Quest 任务交易
description: 连接有预算的需求、执行接取、交付证据与验收，不直接修改资金。
sidebar:
  order: 4
  label: Quest 任务
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Quest 为既有任务中心补充发布者、预算、验收标准和资金关联。执行租约与完成幂等继续归任务中心，Quest 不复制一份相互漂移的状态。

## 2. Contract

```ts
interface QuestDraft {
  readonly publisherId: string
  readonly title: string
  readonly requirements: readonly string[]
  readonly acceptance: readonly string[]
  readonly reward: number
  readonly requiredAssets: readonly string[]
  readonly expiresAt: number
  readonly idempotencyKey: string
}
interface Delivery {
  readonly taskId: string
  readonly claimantId: string
  readonly summary: string
  readonly artifacts: readonly string[]
  readonly evidence: readonly string[]
}
abstract class Quests {
  abstract publish(draft: QuestDraft): Promise<{ taskId: string; holdId: string }>
  abstract submit(delivery: Delivery): Promise<void>
  abstract requestReview(taskId: string, reviewerId: string): Promise<void>
}
```

## 3. Flow

```ts
async function publishQuest(q: QuestDraft, deps: Dependencies): Promise<Published> {
  validateAcceptance(q.acceptance)
  await authorizePublisher(q.publisherId)
  const held = await deps.ledger.hold(toHold(q))
  try {
    const task = await deps.tasks.send(toTaskDraft(q, held))
    await deps.quests.link(task.id, held.transactionId)
    return { taskId: task.id, holdId: held.transactionId }
  } catch (cause) {
    await deps.ledger.release(held.transactionId, `release:${q.idempotencyKey}`)
    throw error('ECON_QUEST_PUBLISH_FAILED', { cause })
  }
}
```

接取时校验权限与能力，但不预扣接取者资金。基础能力和发布者提供的任务期借用许可使新主体不必先购买才能工作；无偿私有不创建 VC 托管。交付必须关联本次 `compositionId`、逐项验收与实际资源证据；缺项标未知，不能补零。

交付只能来自当前租约持有者；证据不足、租约过期或任务已终态均拒绝。拒收必须指出未满足的验收项，验收无响应进入自动机检或独立复核，不允许无限冻结。发布者修改奖励只在无人接取且未验收时允许，差额走新冻结或解冻流水。

## 4. Acceptance

1. 无余额任务不公开，冻结失败无孤儿任务。
2. 重复发布返回同一任务与托管，不产生两个工作单。
3. 非接取者提交被拒，过期租约不能靠重试恢复。
4. 验收标准为空或无法观察时拒绝发布。
5. 奖励修改产生新流水，接取后的既有报价不被单方改变。
