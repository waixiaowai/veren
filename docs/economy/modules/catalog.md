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

普通下架只阻止新购买与新授权，不抹除历史订单，也不使已有合法固定版本失效；安全风险隔离可以阻止运行，但必须记录具体原因和恢复条件。目录展示维护状态、兼容约束与真实使用证据。

检索只产生候选，不宣告优胜。任务环境、权限、接口和预算先过滤，再按该生态位的验收证据选择；小样本表示不确定，不表示低质量。不能用热销、声望或成交额替代适用性，也不能让历史赢家占据全部探索机会。

## 3. Acceptance

1. 未发布版本不能进入可售目录。
2. 下架商品不能新购，但历史订单仍可审计。
3. 搜索可按道具或技能及依赖准确筛选。
4. 无成交商品明确显示“尚无成交参考”。
