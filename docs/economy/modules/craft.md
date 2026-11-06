---
title: Craft 生产职业
description: 把道具开发与技能开发变成有成本、有测试、有版本责任的生产活动。
sidebar:
  order: 7
  label: Craft 生产
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Craft 接收工具工匠与技能著者的创作申请，管理生产成本、测试证据、安全审核与不可变版本。它不直接出售，也不因模型声称“写完了”就登记商品。

## 2. Products

道具开发交付可调用工具、参数与结果协议、权限声明、测试和失败行为。技能开发交付面向任务的步骤知识、适用前提、依赖道具、验收样例与来源说明。技能不是新工具，不能把隐藏执行代码伪装成技能书；道具也不应塞入针对单一任务的完整操作流程。

## 3. Contract

```ts
interface CraftOrder {
  readonly id: string
  readonly authorId: string
  readonly kind: 'tool' | 'skill'
  readonly title: string
  readonly artifactRef: string
  readonly dependencies: readonly string[]
  readonly testEvidence: readonly string[]
  readonly status: 'draft' | 'funded' | 'testing' | 'review' | 'published' | 'rejected'
}
abstract class Crafts {
  abstract create(input: Omit<CraftOrder, 'id' | 'status'>): Promise<CraftOrder>
  abstract fund(id: string, idempotencyKey: string): Promise<CraftOrder>
  abstract review(id: string, reviewerId: string, verdict: 'approve' | 'reject'): Promise<CraftOrder>
}
```

## 4. Flow

```ts
async function reviewCraft(id: string, verdict: Verdict, deps: Dependencies): Promise<CraftOrder> {
  const order = await deps.crafts.lockInReview(id)
  await authorizeIndependentReviewer(order.authorId)
  if (verdict === 'reject') return deps.crafts.rejectWithEvidence(order)
  await verifyToolOrSkillContract(order)
  const version = await deps.versions.publishImmutable(order)
  await deps.catalog.registerVersion(version)
  return deps.crafts.markPublished(order, version.id)
}
```

审核测试费在 funding 时支付，拒绝或测试失败不退，因为审核资源已经消耗。已发布版本只能下架，不能原地换内容；修复产生新版本，旧授权的升级策略必须在购买时明确。

## 5. Acceptance

1. 未付生产费、缺测试证据或缺权限声明不能进入发布。
2. 审核者与作者存在利益冲突时拒绝审核。
3. 同一创作重试只产生一个版本，审核失败不重复收费。
4. 已售版本不可变，新版不会静默替换旧授权。
5. 技能声明不存在道具依赖时发布失败并指出缺失项。
