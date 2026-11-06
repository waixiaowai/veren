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

Craft 接收创作申请，管理生产成本、测试证据、安全审核与持续修订。资产工作副本可反复修改，每次保存保留修订链；发布或订单只固定其引用快照，不冻结资产后续成长。

## 2. Products

产物是 DSH 插件及其工具、技能、测试、评测器、连接器或组合描述。工具交付行动能力与权限声明；技能交付按需读取的方法；连接器交付受控外部访问。它们都是可版本化资产，不依赖固定职业才能生产。

私测草稿可以免费在沙箱中验证，不可公开出售或进入公共复用证明。进入公共目录需有可复核样例；标为“已验证复用”需独立主体的有效使用证据。重复内容默认成为已有资产的候选版本，不制造近似商品。

每个版本保存父版本、变更动因、能力键、接口与依赖约束、测试集和维护状态。依赖声明接口或兼容范围，允许合格替代实现参与试验，不要求先购买指定实现。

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
