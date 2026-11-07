/**
 * Proficiency and skill learning: repeated successful work in a profession
 * raises its proficiency with diminishing returns; learning a skill needs the
 * profession, the proficiency floor and the materials the author lists.
 *
 * 熟练度与技能学习：在同一职业反复成功工作会提升熟练度但收益递减；学习技能需要职业、熟练度下限以及
 * 作者列出的材料。
 *
 * @module @veren/game-domain/proficiency
 */

import type { CharacterState, LearnedSkill, ProfessionId } from './types.ts'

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

/** What learning one skill requires. 学习一项技能的前置条件。 */
export interface SkillGate {
  readonly skillId: string
  readonly profession: ProfessionId
  readonly minProficiency: number
  readonly materials: Readonly<Record<string, number>>
  readonly maxLevel: number
  /** Optional VC cost paid to the public account. 可选的 VC 学习费用，支付到公共账户。 */
  readonly vc?: number
}

/** Why a skill cannot be learned now. 现在不能学习技能的原因。 */
export type LearnRefusal =
  | 'wrong-profession'
  | 'proficiency-too-low'
  | 'missing-materials'
  | 'already-maxed'
  | 'already-known'

/** The result of asking whether a skill can be learned. 询问能否学习技能的结果。 */
export interface LearnCheck {
  readonly ok: boolean
  readonly refusal?: LearnRefusal
}

/** Check whether one skill may be learned. 检查某项技能是否可以学习。 */
export function canLearn(state: CharacterState, gate: SkillGate): LearnCheck {
  if (gate.profession !== state.profession) return { ok: false, refusal: 'wrong-profession' }
  if (proficiencyOf(state, gate.profession) < gate.minProficiency) return { ok: false, refusal: 'proficiency-too-low' }
  const known = state.skills.find(skill => skill.skillId === gate.skillId)
  if (known !== undefined && known.level >= gate.maxLevel) return { ok: false, refusal: 'already-maxed' }
  for (const [key, amount] of Object.entries(gate.materials)) {
    if ((state.inventory[key] ?? 0) < amount) return { ok: false, refusal: 'missing-materials' }
  }
  return { ok: true }
}

/**
 * Learn or upgrade one skill, consuming exactly the listed materials.
 * @param state - the learner.
 * @param gate - the skill gate.
 * @returns the next state and the learned skill, or the refusal.
 */
export function learnSkill(
  state: CharacterState,
  gate: SkillGate,
): { readonly state: CharacterState; readonly skill?: LearnedSkill; readonly refusal?: LearnRefusal } {
  const check = canLearn(state, gate)
  if (!check.ok) return { state, ...check.refusal === undefined ? {} : { refusal: check.refusal } }
  const inventory = { ...state.inventory }
  for (const [key, amount] of Object.entries(gate.materials)) inventory[key] = (inventory[key] ?? 0) - amount
  const known = state.skills.find(skill => skill.skillId === gate.skillId)
  const level = Math.min(gate.maxLevel, (known?.level ?? 0) + 1)
  const skills = known === undefined
    ? [...state.skills, { skillId: gate.skillId, level }]
    : state.skills.map(skill => skill.skillId === gate.skillId ? { ...skill, level } : skill)
  return { state: { ...state, inventory, skills }, skill: { skillId: gate.skillId, level } }
}
