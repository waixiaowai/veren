---
title: Settlement 结算
description: 将验收、取消、过期和争议裁决转换为唯一、可恢复的资金终局。
sidebar:
  order: 5
  label: Settlement 结算
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Settlement 是任务资金终局的唯一入口。它根据证据和权限决定支付、退款或进入争议，不能让接取者、发布者或通知监听器各自直接付款。

## 2. Decisions

- 一个任务只有 `quest:{id}:final` 一个终局业务键。
- 先持久化结算决定与资金结果，再发出完成通知。
- 支付只到实际接取者账户，退款只回原发布账户。
- 裁决者不能直接修改金额；金额来自任务快照或预先约定的争议比例。
- 争议期间资金保持冻结，任何一方不能单方面提取。

## 3. Contract

```ts
type Verdict = 'approved' | 'rejected' | 'refund' | 'disputed'
interface SettlementDecision {
  readonly taskId: string
  readonly actorId: string
  readonly verdict: Verdict
  readonly reason: string
  readonly evidence: readonly string[]
}
interface SettlementView {
  readonly taskId: string
  readonly status: 'pending' | 'paid' | 'refunded' | 'disputed'
  readonly transactionId?: string
}
abstract class Settlements {
  abstract decide(input: SettlementDecision): Promise<SettlementView>
  abstract restore(taskId: string): Promise<SettlementView>
}
```

## 4. Flow

```ts
async function settle(input: SettlementDecision, deps: Dependencies): Promise<SettlementView> {
  const prior = await deps.store.finalOf(input.taskId)
  if (prior) return prior
  await authorizeAndCheckConflict(input)
  const quest = await deps.store.lockQuest(input.taskId)
  assertValidSettlementTransition(quest, input.verdict)
  if (input.verdict === 'disputed') return deps.store.markDisputed(quest)
  const receipt = input.verdict === 'approved'
    ? await deps.ledger.settle(quest.holdId, quest.claimantAccount, finalKey(quest.id))
    : await deps.ledger.release(quest.holdId, finalKey(quest.id))
  return deps.store.commitFinal(quest, receipt)
}
```

若数据库提交后通知失败，恢复任务读取终局记录并补通知。若账本成功但本地终局写入失败，`restore` 用同一业务键取回原收据，然后补写，绝不反向制造第二笔交易。

## 5. Acceptance

1. 验收通过只支付一次，重复通知、并发裁决与重启重放结果一致。
2. 有效取消只退回原托管，不给接取者或第三方新增余额。
3. 争议期间普通完成和取消接口均被拒绝。
4. 无权限或存在利益冲突的验收被拒并记录原因。
5. 从“账本成功、终局未写”的故障点恢复后不会重复付款。
