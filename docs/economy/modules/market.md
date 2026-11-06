---
title: Market 市场交易
description: 将商品快照、付款、版税与固定版本授权收进同一订单事务。
sidebar:
  order: 6
  label: Market 市场
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Market 管理购买订单与交易资金。它不把“安装插件”“拥有授权”“模型已加载”混为一谈，也不接受模型口头修改价格。

## 2. Decisions

- 下单快照商品、版本、单价、手续费、买家与作者，之后改价不影响旧订单。
- 支付、作者收入、系统费用和授权发放原子生效；失败订单可恢复，不重复扣款。
- 授权不可转售，首版不引入二手交易和炒作稀缺性。
- 同主体控制的角色之间购买标为关联交易，不进入价格参考与公共激励。
- 道具是执行行动的能力，技能是使用一个或多个道具完成任务的程序化知识，二者分商品类型。

## 3. Contract

```ts
interface OrderQuote {
  readonly listingId: string
  readonly versionId: string
  readonly buyerId: string
  readonly price: number
  readonly fee: number
  readonly total: number
  readonly expiresAt: number
}
interface Order {
  readonly id: string
  readonly quote: OrderQuote
  readonly status: 'quoted' | 'paid' | 'granted' | 'refunded' | 'recovery'
}
abstract class Market {
  abstract quote(listingId: string, buyerId: string): Promise<OrderQuote>
  abstract purchase(quote: OrderQuote, idempotencyKey: string): Promise<Order>
  abstract refund(orderId: string, reason: string): Promise<Order>
}
```

## 4. Flow

```ts
async function purchase(quote: OrderQuote, key: string, deps: Dependencies): Promise<Order> {
  const old = await deps.orders.byKey(quote.buyerId, key)
  if (old) return old
  const listing = await deps.catalog.lockSellableVersion(quote)
  await authorizeBuyer(quote.buyerId, listing)
  return deps.orders.transaction(async tx => {
    await tx.pay(quote, key)
    await tx.grantImmutableLicense(quote)
    return tx.commitGrantedOrder(quote)
  })
}
```

授权尚未生效时用户看到的是“待恢复”，而不是重新购买按钮。退款必须基于缺陷、重复购买或裁决，最多退实付；已消耗的道具使用次数不自动退款，作者与系统费用按原分录反向冲正。

## 5. Acceptance

1. 商品改价后旧报价过期，买方必须确认新总价。
2. 并发购买和刷新重试只扣一次款并返回同一授权。
3. 授权写入失败进入可恢复订单，恢复不再收款。
4. 无授权、已下架版本和越权购买均拒绝且余额不变。
5. 关联交易被标记且不能操纵市场参考价。
