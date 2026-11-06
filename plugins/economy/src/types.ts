/**
 * The small shared types of the economy service.
 *
 * They exist so every module names the same things the same way: which bucket a
 * leg moves, what a receipt reports, and what a guard question needs. Business
 * ids and rules stay in `@veren/economy-domain`; this file adds only the runtime
 * vocabulary the plugin composes.
 *
 * 经济服务的小型共享类型。
 *
 * 它们让每个模块用同样的名字称呼同样的东西：一条分录移动哪个桶、收据报告什么、守卫问题需要
 * 什么。业务 id 与规则留在 `@veren/economy-domain`；本文件只补充插件组合时用的运行时词汇。
 *
 * @module @veren/economy/types
 */

import type { AccountId, Party, TransactionId } from '@veren/economy-domain'

/** Which bucket of one account a leg moves. 一条分录移动账户的哪个桶。 */
export type Bucket = 'available' | 'held'

/** One side of one posting. 一次记账的一条分录。 */
export interface Leg {
  /** The account that moves. 移动的账户。 */
  readonly accountId: AccountId
  /** Which bucket. 哪个桶。 */
  readonly bucket: Bucket
  /** `debit` takes money out, `credit` puts it in. `debit` 取出，`credit` 放入。 */
  readonly direction: 'debit' | 'credit'
  /** The moved amount. 移动金额。 */
  readonly amount: number
}

/** One account as a receipt reports it. 收据报告的一个账户。 */
export interface AccountSnapshot {
  readonly accountId: AccountId
  readonly available: number
  readonly held: number
}

/** What one money movement reports back. 一次资金变动回报的内容。 */
export interface Receipt {
  readonly transactionId: TransactionId
  readonly businessKey: string
  /** The touched accounts after the movement. 变动后被触及的账户。 */
  readonly balances: readonly AccountSnapshot[]
}

/** One actor plus the controller behind it. 一个执行者及其背后的控制主体。 */
export type Actor = Party

/** One account owner description. 一个账户所有者描述。 */
export interface OwnerRef {
  /** `person`, `user` or `system`. 人、用户或系统。 */
  readonly ownerKind: 'person' | 'user' | 'system'
  /** The owner's id. 所有者 id。 */
  readonly ownerId: string
  /** The controlling subject behind the owner. 所有者背后的控制主体。 */
  readonly controllerId: string
}
