/**
 * Credit: the concrete record of delivery facts. It is never bought, never
 * compressed into a universal level, and only gates high-value work and risk
 * limits — it never raises the fixed reward of the same job.
 *
 * 信用：交付事实的具体记录。不可购买、不压成一个万能等级，只影响高价值工作与风险额度——绝不提高同一
 * 工作的固定报酬。
 *
 * @module @veren/game-domain/credit
 */

import { adjustCredit } from './attributes.ts'
import type { CharacterState, WorkOffer } from './types.ts'

/** One kind of credit fact. 一种信用事实。 */
export type CreditEvent = 'on-time' | 'late' | 'accepted' | 'breach' | 'refund' | 'dispute-lost'

/** The fixed credit deltas per fact; public, not tuned per character. 每种事实的固定信用增量；公开，不按角色调整。 */
export const CREDIT_DELTA: Readonly<Record<CreditEvent, number>> = {
  'on-time': 12,
  late: -5,
  accepted: 8,
  breach: -30,
  refund: -10,
  'dispute-lost': -20,
}

/** Record one credit fact on a character. 在角色上记录一条信用事实。 */
export function recordCredit(state: CharacterState, event: CreditEvent): CharacterState {
  return adjustCredit(state, CREDIT_DELTA[event])
}

/** The three credit bands used for work access. 用于工作准入的三个信用档。 */
export type CreditTier = 'new' | 'reliable' | 'trusted'

/** Read the credit band. 读信用档。 */
export function creditTier(credit: number): CreditTier {
  if (credit >= 700) return 'trusted'
  if (credit >= 300) return 'reliable'
  return 'new'
}

/** Whether the character meets one offer's credit floor. 角色是否满足某工作的信用下限。 */
export function meetsCreditFloor(state: CharacterState, offer: WorkOffer): boolean {
  return state.attributes.credit >= offer.minCredit
}
