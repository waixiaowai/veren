---
title: Catalog 商品目录
description: 管理道具与技能的可发现信息、报价、版本与下架，属于外围模块。
sidebar:
  order: 9
  label: Catalog 目录
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Catalog 维护商品说明、依赖、报价和可见性；订单成交价格归 Market，授权归 Rights，生产审核归 Craft。

## 2. Contract

```ts
interface Listing {
  readonly id: string
  readonly kind: 'tool' | 'skill'
  readonly authorId: string
  readonly versionId: string
  readonly title: string
  readonly summary: string
  readonly dependencies: readonly string[]
  readonly price: number
  readonly status: 'visible' | 'hidden' | 'delisted'
}
abstract class Catalog {
  abstract publish(listing: Listing): Promise<void>
  abstract search(query: { kind?: 'tool' | 'skill'; text?: string }): Promise<readonly Listing[]>
  abstract delist(id: string, reason: string): Promise<void>
}
```

```ts
async function delistUnsafe(listing: Listing, reason: string, deps: Dependencies): Promise<void> {
  if (reason.trim() === '') throw error('ECON_REASON_REQUIRED')
  await deps.catalog.markDelisted(listing.id, reason)
  await deps.mount.preventNewAssemblies(listing.versionId)
}
```

下架只阻止新购买和新装配，不抹除历史订单。搜索排序优先匹配任务所需道具与技能，再展示真实成交与质量证据；没有用“热销”标签掩盖无成交商品。

## 3. Acceptance

1. 未发布版本不能进入可售目录。
2. 下架商品不能新购，但历史订单仍可审计。
3. 搜索可按道具或技能及依赖准确筛选。
4. 无成交商品明确显示“尚无成交参考”。
