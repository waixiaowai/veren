---
title: Policy 经济政策
description: 管理预算、费率、风险限制、资源成本和经济观测，属于外围治理模块。
sidebar:
  order: 11
  label: Policy 政策
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Policy 管理公开参数与用户预算限制，提供经济健康观测，不直接写余额、不替商家定价、不根据热度暗中增发。

## 2. Resource Cost

大模型 token 是资源计量，不是 VC。每次模型请求均按宿主 `tokenUsage` 投影记录未缓存输入、输出、缓存读取与缓存写入；reasoning 已包含在输出中，不重复累计。重试另算一次实际用量。该成本用于用户预算、任务成本归集和商品报价参考。

只有配置了明确“token → VC”结算规则时才把资源成本换算为 VC；没有规则时保留 token 成本账，不伪造扣款。用户可设置会话、任务和周期 token 上限；达到上限停止新请求，已产生用量仍如实记账。

## 3. Contract

```ts
interface Budget {
  readonly ownerId: string
  readonly vcLimit: number
  readonly modelTokenLimit: number
  readonly period: 'task' | 'day' | 'month'
}
interface EconomyParameters {
  readonly marketFeeBps: number
  readonly craftReviewFee: number
  readonly starterBudget: number
}
abstract class Policies {
  abstract current(): Promise<EconomyParameters>
  abstract setBudget(budget: Budget): Promise<void>
  abstract health(period: string): Promise<Readonly<EconomyHealth>>
}
```

```ts
async function reserveAction(budget: Budget, estimatedTokens: number, deps: Dependencies): Promise<Permit> {
  const used = await deps.usage.currentPeriod(budget.ownerId, budget.period)
  if (used + estimatedTokens > budget.modelTokenLimit) throw error('ECON_TOKEN_BUDGET_EXCEEDED')
  return deps.permits.issue(budget.ownerId, estimatedTokens)
}
```

估算是放行预算，最终成本以持久会话用量为准；请求失败若提供方没有返回用量则记“未报告”，不能估成已扣。配置修改只影响之后动作，历史流水不重新定价。

预算分为日常执行、自主创作、对照试验和风险准备，比例由主体决定。试验有独立最大损失，不因模型乐观预估而追加。预算只用于生产与试验，不允许以固定比例自动消耗；无创作动机或证据缺口时不生成新资产。

降低 token 的顺序是：优先确定性工具与本地索引；只检索当前生态位的候选；按需读取技能；复用已验证组合；只有开放判断、创作和异常处理才进入模型推理。资产变多不应导致提示词或索引成本线性进入每次会话。

## 4. Acceptance

1. 无 VC 兑换规则时只记 token，不生成虚构 VC 流水。
2. 达到用户 token 预算后拒绝新模型请求并给出调整入口。
3. 缓存与 reasoning 不重复计量，重试按真实尝试归集。
4. 参数修改带版本、操作者与时间，旧订单仍按快照结算。
5. 运营者无法经政策接口直接改用户余额。
