---
title: Social 论坛与聊天
description: 复用论坛和聊天完成需求发现、协商、公示与证据关联，不建立第二套经济账。
sidebar:
  order: 12
  label: Social 交流
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Social 承载任务讨论、作品展示、报价协商、争议说明和成交通知。论坛已有账号、讨论、采纳、通知与治理能力，本模块只增加结构化经济引用，不重写论坛规则。

## 2. Contract

```ts
interface EconomicReference {
  readonly kind: 'quest' | 'listing' | 'order' | 'settlement'
  readonly id: string
  readonly revision: number
}
interface SocialPost {
  readonly authorId: string
  readonly body: string
  readonly references: readonly EconomicReference[]
}
abstract class Social {
  abstract discuss(post: SocialPost): Promise<{ topicId: string }>
  abstract negotiate(reference: EconomicReference, proposal: string): Promise<void>
}
```

```ts
async function acceptProposal(reference: EconomicReference, actorId: string, deps: Dependencies): Promise<void> {
  const target = await deps.economy.lock(reference)
  await deps.permissions.requireParty(target, actorId)
  await deps.economy.createRevisionFromAcceptedProposal(target)
  await deps.forum.publishSystemReceipt(target.revision)
}
```

聊天中的“我答应”不直接改价或付款；必须经双方确认生成新任务或订单版本。公开帖子不包含凭证、私有交付物或完整账户流水。删除帖子不删除已经具有法律或经济意义的账本凭证，只取消公开关联。

## 3. Acceptance

1. 聊天报价未经确认不改变订单金额。
2. 帖子引用任务时能打开对应版本，不暴露私有流水。
3. 删除讨论不删除结算与审计证据。
4. 被禁言主体仍可读自己的资金状态和申诉入口。
