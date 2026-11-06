---
title: Ledger 经济账本
description: 唯一资金真相，提供正整数余额、托管、转账、回收、幂等和审计。
sidebar:
  order: 3
  label: Ledger 账本
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Ledger 只负责“钱在哪里、为什么变化”，不理解任务质量、商品好坏或模型行为。任何模块都不能另存可消费余额。

## 2. Decisions

- 每笔资金事务至少包含业务凭证、借方、贷方、金额、业务键与时间。
- 同一事务的分录总和为零；系统回收账户是显式对手方。
- 余额与分录原子提交，失败整笔回滚；不存在先扣款后补流水。
- 业务键 `(actorId, operation, idempotencyKey)` 唯一，重复请求返回原收据。
- 金额是 `1..MAX_SAFE_INTEGER` 的整数，可用余额与冻结余额均不得为负。

## 3. Contract

```ts
type AccountId = string & { readonly __accountId: unique symbol }
type Amount = number
interface MoneyReceipt {
  readonly transactionId: string
  readonly idempotencyKey: string
  readonly available: Amount
  readonly held: Amount
  readonly committedAt: number
}
interface HoldInput {
  readonly accountId: AccountId
  readonly amount: Amount
  readonly purpose: 'quest' | 'craft' | 'order'
  readonly referenceId: string
  readonly idempotencyKey: string
}
abstract class Ledger {
  abstract balance(accountId: AccountId): Promise<{ available: Amount; held: Amount }>
  abstract hold(input: HoldInput): Promise<MoneyReceipt>
  abstract settle(holdId: string, payee: AccountId, idempotencyKey: string): Promise<MoneyReceipt>
  abstract release(holdId: string, idempotencyKey: string): Promise<MoneyReceipt>
}
```

## 4. Flow

```ts
async function holdFunds(ledger: Ledger, input: HoldInput): Promise<MoneyReceipt> {
  validatePositiveInteger(input.amount)
  const existing = await ledger.findByBusinessKey(input)
  if (existing) return existing.receipt
  return ledger.transaction(async tx => {
    const account = await tx.lockAccount(input.accountId)
    if (account.available < input.amount) throw error('ECON_INSUFFICIENT_FUNDS')
    await tx.appendBalancedEntries(input)
    await tx.updateBalances(input)
    return tx.commitReceipt()
  })
}
```

结算要求托管仍存在且金额一致；已释放、已结算或金额不符返回 `ECON_HOLD_CONFLICT`。进程恢复后按业务键查询，不根据“客户端没收到响应”重扣。

## 5. Acceptance

1. 余额不足时发布和购买均被拒绝，余额与流水均不变。
2. 同一请求并发提交一百次，只产生一组平衡分录和相同收据。
3. 冻结后部分失败可恢复原余额，恢复重放不二次退款。
4. 任意非法负数、零额、小数或溢出金额在写库前拒绝。
5. 重启后余额可由持久化流水和快照核对一致，快照损坏时拒绝写面。
