/**
 * Work: eligibility and the outcome of one completed job. Eligibility is
 * public (energy and the credit floor); the outcome spends energy, records the
 * proficiency gain and returns the fixed reward — the model cannot raise it.
 *
 * 工作：资格与一次完成工作的结果。资格公开（精力与信用下限）；结果消耗精力、记录熟练度收益并返回固定
 * 报酬——模型不能自行提高它。
 *
 * @module @veren/game-domain/work
 */

import { adjustMood, spendEnergy } from './attributes.ts'
import { meetsCreditFloor, recordCredit } from './credit.ts'
import { proficiencyGain, proficiencyOf, raiseProficiency } from './proficiency.ts'
import type { CharacterState, WorkOffer } from './types.ts'

/** Why an offer is not takeable now. 现在不能接某工作的原因。 */
export type WorkRefusal = 'not-enough-energy' | 'credit-too-low'

/** The result of asking whether one offer is takeable. 询问某工作能否接取的结果。 */
export interface WorkCheck {
  readonly ok: boolean
  readonly refusal?: WorkRefusal
}

/** Check whether a character may take one offer. 检查角色能否接一份工作。 */
export function canTakeWork(state: CharacterState, offer: WorkOffer): WorkCheck {
  if (state.attributes.energy < offer.energyCost) return { ok: false, refusal: 'not-enough-energy' }
  if (!meetsCreditFloor(state, offer)) return { ok: false, refusal: 'credit-too-low' }
  return { ok: true }
}

/** What one completed job paid and changed. 一次完成工作支付与改变了什么。 */
export interface WorkOutcome {
  readonly state: CharacterState
  /** VC paid; 0 when the work failed. 支付的 VC；失败为 0。 */
  readonly rewardVc: number
  /** Proficiency points gained in the offer's profession. 在报价职业上获得的熟练度。 */
  readonly proficiencyGain: number
  readonly success: boolean
}

/**
 * Resolve one finished job: spend the energy, record credit/mood and raise
 * proficiency only on success, and return the fixed reward.
 * @param state - the worker.
 * @param offer - the accepted offer.
 * @param success - whether verification passed.
 * @returns the next state and what was paid.
 */
export function resolveWork(state: CharacterState, offer: WorkOffer, success: boolean): WorkOutcome {
  const check = canTakeWork(state, offer)
  if (!check.ok) throw new Error(`work ${offer.id} is not takeable: ${check.refusal ?? 'unknown'}`)
  const spent = spendEnergy(state, offer.energyCost)
  const proficiency = success ? proficiencyGain(proficiencyOf(spent, offer.profession), offer.difficulty, true) : 0
  const gained = success ? raiseProficiency(spent, offer.profession, proficiency) : spent
  const credited = recordCredit(gained, success ? 'accepted' : 'late')
  const mood = adjustMood(credited, success ? 3 : -2)
  return { state: mood, rewardVc: success ? offer.rewardVc : 0, proficiencyGain: proficiency, success }
}

/** Whether a character can afford one recipe's energy and materials. 角色是否付得起一个配方的精力与材料。 */
export function canPay(state: CharacterState, cost: { readonly energy: number; readonly materials: Readonly<Record<string, number>> }): boolean {
  if (state.attributes.energy < cost.energy) return false
  return Object.entries(cost.materials).every(([key, amount]) => (state.inventory[key] ?? 0) >= amount)
}
