/**
 * The attribute rules: public integer bounds, clamping and the two actions that
 * move an attribute over time (labour spends energy, rest restores it).
 *
 * 属性规则：公开整数上下界、截断，以及随时间移动属性的两个动作（劳动消耗精力、休息恢复精力）。
 *
 * @module @veren/game-domain/attributes
 */

import type { Attributes, CharacterState } from './types.ts'

/** The inclusive bounds of every public attribute. 每个公开属性的闭区间。 */
export const ATTRIBUTE_BOUNDS = {
  energy: { min: 0, max: 100 },
  focus: { min: 0, max: 1_000 },
  credit: { min: 0, max: 1_000 },
  mood: { min: 0, max: 100 },
} as const

/** One attribute name. 一个属性名。 */
export type AttributeName = keyof typeof ATTRIBUTE_BOUNDS

/** Clamp one integer into an attribute's bounds. 把整数截断到某属性上下界内。 */
export function clampAttribute(name: AttributeName, value: number): number {
  const bound = ATTRIBUTE_BOUNDS[name]
  const rounded = Math.round(value)
  return Math.min(bound.max, Math.max(bound.min, rounded))
}

/** Clamp every attribute. 截断所有属性。 */
export function clampAttributes(attributes: Attributes): Attributes {
  return {
    energy: clampAttribute('energy', attributes.energy),
    focus: clampAttribute('focus', attributes.focus),
    credit: clampAttribute('credit', attributes.credit),
    mood: clampAttribute('mood', attributes.mood),
  }
}

/** Spend energy for labour; never below zero. 劳动消耗精力；不会低于零。 */
export function spendEnergy(state: CharacterState, amount: number): CharacterState {
  if (amount < 0) throw new Error('energy cost must not be negative')
  return { ...state, attributes: clampAttributes({ ...state.attributes, energy: state.attributes.energy - amount }) }
}

/** Rest for a duration; energy recovers 8 per hour by default. 休息一段时间；默认每小时恢复 8 点精力。 */
export function restEnergy(state: CharacterState, hours: number, perHour = 8): CharacterState {
  if (hours < 0) throw new Error('rest duration must not be negative')
  return { ...state, attributes: clampAttributes({ ...state.attributes, energy: state.attributes.energy + perHour * hours }) }
}

/** Adjust mood by a signed delta, clamped. 按带符号增量调整心情并截断。 */
export function adjustMood(state: CharacterState, delta: number): CharacterState {
  return { ...state, attributes: clampAttributes({ ...state.attributes, mood: state.attributes.mood + delta }) }
}

/** Adjust credit by a signed delta, clamped between 0 and 1000. 调整信用并截断到 0..1000。 */
export function adjustCredit(state: CharacterState, delta: number): CharacterState {
  return { ...state, attributes: clampAttributes({ ...state.attributes, credit: state.attributes.credit + delta }) }
}
