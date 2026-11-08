/**
 * Proficiency: repeated successful work in a profession raises its proficiency
 * with diminishing returns, and the level is public. Skill methods themselves come
 * from licensed plugin versions, so this module only owns the numeric growth.
 *
 * 熟练度：在同一职业反复成功工作会提升熟练度但收益递减，且等级公开。技能方法本身来自已授权的插件版本，
 * 因此本模块只负责数值增长。
 *
 * @module @veren/game-domain/proficiency
 */

import type { CharacterState, ProfessionId } from './types.ts'

/** The highest proficiency a profession can reach. 职业熟练度上限。 */
export const PROFICIENCY_MAX = 100

/** How much one successful work raises proficiency before diminishing. 一次成功工作在递减前提升的熟练度。 */
export function proficiencyGain(current: number, difficulty: number, success: boolean): number {
  if (current < 0 || current >= PROFICIENCY_MAX) return 0
  const boundedDifficulty = Math.min(5, Math.max(1, Math.round(difficulty)))
  const base = success ? boundedDifficulty * 2 : 1
  const remaining = (PROFICIENCY_MAX - current) / PROFICIENCY_MAX
  return Math.max(1, Math.round(base * remaining))
}

/** Read one profession's proficiency. 读某个职业的熟练度。 */
export function proficiencyOf(state: CharacterState, profession: ProfessionId): number {
  return state.proficiency[profession] ?? 0
}

/** Raise one profession's proficiency, clamped to the cap. 提升某职业熟练度并截断到上限。 */
export function raiseProficiency(state: CharacterState, profession: ProfessionId, amount: number): CharacterState {
  if (amount <= 0) return state
  const current = proficiencyOf(state, profession)
  const next = Math.min(PROFICIENCY_MAX, current + Math.round(amount))
  return { ...state, proficiency: { ...state.proficiency, [profession]: next } }
}
