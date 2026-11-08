/**
 * The surviving game rules' acceptance: public attribute bounds, energy, proficiency
 * growth, credit facts and work outcomes. Every case is deterministic, so the same
 * inputs must always give the same integers.
 *
 * 仍成立的游戏规则验收：公开属性上下界、精力、熟练度增长、信用事实与工作结果。每个用例都是确定性的，
 * 同样的输入必须永远得到同样的整数。
 *
 * @module @veren/game-domain/tests/rules
 */

import { describe, expect, it } from 'vitest'
import {
  ATTRIBUTE_BOUNDS, canTakeWork, clampAttribute, creditTier, proficiencyGain, recordCredit,
  resolveWork, restEnergy, spendEnergy,
} from '../src/index.ts'
import type { CharacterState, PersonId, ProfessionId, WorkOffer } from '../src/index.ts'

/** The engineer profession used by the cases. 用例使用的工程职业。 */
const ENGINEER = 'engineer' as ProfessionId

/** One character with public starting numbers. 一个带公开起始数值的角色。 */
const CHARACTER: CharacterState = {
  personId: 'person_1' as PersonId,
  names: 'Ada',
  profession: ENGINEER,
  attributes: { energy: 80, focus: 500, credit: 100, mood: 60 },
  proficiency: { engineer: 10 },
  skills: [],
}

/** One starter work offer. 一份入门工作。 */
const OFFER: WorkOffer = { id: 'work_1', profession: ENGINEER, difficulty: 2, energyCost: 20, minCredit: 0, rewardVc: 30 }

describe('attributes', () => {
  it('clamps every attribute into its public bounds', () => {
    expect(clampAttribute('energy', 150)).toBe(ATTRIBUTE_BOUNDS.energy.max)
    expect(clampAttribute('energy', -5)).toBe(0)
    expect(clampAttribute('credit', 5_000)).toBe(1_000)
  })

  it('spends energy without going below zero and rest restores 8 per hour', () => {
    const spent = spendEnergy(CHARACTER, 30)
    expect(spent.attributes.energy).toBe(50)
    expect(spendEnergy(CHARACTER, 200).attributes.energy).toBe(0)
    expect(restEnergy(CHARACTER, 1).attributes.energy).toBe(88)
  })
})

describe('proficiency', () => {
  it('gains more from harder work but diminishes near the cap', () => {
    expect(proficiencyGain(10, 1, true)).toBeGreaterThan(0)
    expect(proficiencyGain(10, 5, true)).toBeGreaterThan(proficiencyGain(10, 1, true))
    expect(proficiencyGain(99, 5, true)).toBeLessThan(proficiencyGain(10, 5, true))
    expect(proficiencyGain(100, 5, true)).toBe(0)
  })
})

describe('credit', () => {
  it('records concrete facts and never buys them', () => {
    expect(recordCredit(CHARACTER, 'on-time').attributes.credit).toBe(112)
    expect(recordCredit(CHARACTER, 'breach').attributes.credit).toBe(70)
    expect(creditTier(750)).toBe('trusted')
    expect(creditTier(50)).toBe('new')
  })
})

describe('work', () => {
  it('refuses work without energy or the required credit', () => {
    expect(canTakeWork({ ...CHARACTER, attributes: { ...CHARACTER.attributes, energy: 5 } }, OFFER).refusal).toBe('not-enough-energy')
    expect(canTakeWork(CHARACTER, { ...OFFER, minCredit: 500 }).refusal).toBe('credit-too-low')
  })

  it('pays the fixed reward, spends energy and raises proficiency only on success', () => {
    const won = resolveWork(CHARACTER, OFFER, true)
    expect(won.rewardVc).toBe(30)
    expect(won.state.attributes.energy).toBe(60)
    expect(won.proficiencyGain).toBeGreaterThan(0)
    const lost = resolveWork(CHARACTER, OFFER, false)
    expect(lost.rewardVc).toBe(0)
    expect(lost.proficiencyGain).toBe(0)
    expect(lost.state.attributes.mood).toBeLessThan(CHARACTER.attributes.mood)
  })
})
