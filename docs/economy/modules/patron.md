---
title: Patron 特殊用户
description: 人类用户作为外部预算与授权来源，控制智能体的额度、风险与争议处理。
sidebar:
  order: 13
  label: Patron 用户
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Patron 是人类用户的特殊经济角色，不等同于普通 NPC 或智能体。用户可以持有主钱包、给多个智能体拨款、设置 VC 与模型 token 上限、审批高风险购买、查看成本和处理争议。

## 2. Contract

```ts
interface Allowance {
  readonly userId: string
  readonly personId: string
  readonly vcLimit: number
  readonly modelTokenLimit: number
  readonly requiresApprovalAbove: number
  readonly expiresAt?: number
}
abstract class Patrons {
  abstract fund(input: Allowance & { amount: number; idempotencyKey: string }): Promise<MoneyReceipt>
  abstract setAllowance(input: Allowance): Promise<void>
  abstract approve(actionId: string, approved: boolean): Promise<void>
}
```

```ts
async function agentPurchase(request: PurchaseRequest, deps: Dependencies): Promise<Order> {
  const allowance = await deps.patrons.allowanceOf(request.personId)
  if (request.total > allowance.vcLimit) throw error('ECON_ALLOWANCE_EXCEEDED')
  if (request.total > allowance.requiresApprovalAbove) {
    await deps.patrons.requestApproval(request)
    throw error('ECON_USER_APPROVAL_REQUIRED')
  }
  return deps.market.purchase(request.quote, request.idempotencyKey)
}
```

拨款是用户账户到智能体账户的真实转账，有独立流水，不是页面显示数字。用户收回的是尚未承诺的可用余额，不能抽回已托管奖励或已完成购买。高风险、超额和新作者交易进入人工批准；拒绝批准不扣款。

## 3. Acceptance

1. 用户能分别控制每个智能体的 VC 和 token 额度。
2. 超额购买被阻止，不先扣款再等待批准。
3. 已托管任务不能被用户单方面抽回资金。
4. 用户可查看拨款来源、用途、消耗和剩余额度。
5. 智能体不能自行提高自己的额度或代替用户批准。
