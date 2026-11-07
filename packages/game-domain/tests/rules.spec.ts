/**
 * The game rules' acceptance: public bounds, energy, proficiency, credit,
 * mood, equipment, recipes and work outcomes. Every case is deterministic, so
 * the same inputs must always give the same integers.
 *
 * 游戏规则的验收：公开上下界、精力、熟练度、信用、心情、装备、配方与工作结果。每个用例都是确定性的，
 * 同样的输入必须永远得到同样的整数。
 *
 * @module @veren/game-domain/tests/rules
 */

import { describe, expect, it } from 'vitest'
import {
  ATTRIBUTE_BOUNDS, canCraft, canEquip, canLearn, canTakeWork, clampAttribute, craft, creditTier,
  efficiencyBps, equip, EQUIPMENT_SLOTS, learnSkill, maintain, proficiencyGain, recordCredit,
  resolveWork, restEnergy, spendEnergy,
} from '../src/index.ts'
import type { CharacterState, Equipment, ProfessionId, Recipe, WorkOffer } from '../src/index.ts'

/** The engineer profession used by the cases. 用例使用的工程职业。 */
const ENGINEER = 'engineer' as ProfessionId

/** One character with public starting numbers. 一个带公开起始数值的角色。 */
const CHARACTER: CharacterState = {
  personId: 'person_1' as never,
  names: 'Ada',
  profession: ENGINEER,
  attributes: { energy: 80, focus: 500, credit: 100, mood: 60 },
  proficiency: { engineer: 10 },
  skills: [],
  equipment: [],
  inventory: { wood: 4, iron: 2 },
}

/** One starter work offer. 一份入门工作。 */
const OFFER: WorkOffer = { id: 'work_1', profession: ENGINEER, difficulty: 2, energyCost: 20, minCredit: 0, rewardVc: 30 }

/** One simple recipe. 一个简单配方。 */
const RECIPE: Recipe = {
  id: 'recipe_1', profession: ENGINEER,
  inputs: { materials: { wood: 2 }, vc: 0, energy: 10, timeMs: 60_000 },
  output: { key: 'plank', amount: 3, asset: false }, requiredSkills: [],
}

/** One installed tool. 一件已安装工具。 */
const TOOL: Equipment = {
  id: 'tool_1', slot: 'tool', label: 'hammer', installRef: 'plugin:hammer', durability: 100,
}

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

describe('proficiency and skills', () => {
  it('gains more from harder work but diminishes near the cap', () => {
    expect(proficiencyGain(10, 1, true)).toBeGreaterThan(0)
    expect(proficiencyGain(10, 5, true)).toBeGreaterThan(proficiencyGain(10, 1, true))
    expect(proficiencyGain(99, 5, true)).toBeLessThan(proficiencyGain(10, 5, true))
    expect(proficiencyGain(100, 5, true)).toBe(0)
  })

  it('refuses a skill outside the profession or without materials', () => {
    expect(canLearn(CHARACTER, {
      skillId: 's1', profession: ENGINEER, minProficiency: 0, materials: { wood: 99 }, maxLevel: 3,
    }).refusal).toBe('missing-materials')
    expect(canLearn(CHARACTER, {
      skillId: 's1', profession: 'artist' as ProfessionId, minProficiency: 0, materials: {}, maxLevel: 3,
    }).refusal).toBe('wrong-profession')
  })

  it('learns a skill by consuming exactly the listed materials', () => {
    const learned = learnSkill(CHARACTER, {
      skillId: 's1', profession: ENGINEER, minProficiency: 5, materials: { wood: 2 }, maxLevel: 3,
    })
    expect(learned.skill?.level).toBe(1)
    expect(learned.state.inventory['wood']).toBe(2)
    expect(learned.state.skills).toHaveLength(1)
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

describe('equipment', () => {
  it('publishes the four slots and equips one item per slot', () => {
    expect(EQUIPMENT_SLOTS).toEqual(['tool', 'method', 'facility', 'connection'])
    const first = equip(CHARACTER, TOOL)
    expect(first.equipped?.id).toBe('tool_1')
    expect(equip(first.state, { ...TOOL, id: 'tool_2' }).refusal).toBe('slot-occupied')
    expect(equip(CHARACTER, { ...TOOL, installRef: '' }).refusal).toBe('not-installed')
  })

  it('lowers efficiency when durability is low and blocks use below the floor', () => {
    const equipped = equip(CHARACTER, { ...TOOL, durability: 50 }).state
    expect(efficiencyBps(equipped)).toBe(500)
    expect(efficiencyBps(equip(CHARACTER, { ...TOOL, durability: 10 }).state)).toBe(0)
    const repaired = maintain(equip(CHARACTER, { ...TOOL, durability: 50 }).state, 'tool_1', 60)
    expect(repaired.equipment[0]?.durability).toBe(100)
  })
})

describe('recipes', () => {
  it('checks materials and profession before consuming anything', () => {
    expect(canCraft(CHARACTER, { ...RECIPE, profession: 'artist' as ProfessionId }).refusal).toBe('wrong-profession')
    expect(canCraft(CHARACTER, { ...RECIPE, inputs: { ...RECIPE.inputs, materials: { wood: 99 } } }).missing).toEqual(['wood'])
    expect(canCraft(CHARACTER, { ...RECIPE, requiredSkills: ['s1'] }).refusal).toBe('missing-skill')
  })

  it('consumes exactly the listed inputs and outputs deterministically on success', () => {
    const result = craft(CHARACTER, RECIPE, true)
    expect('refusal' in result).toBe(false)
    if ('refusal' in result) return
    expect(result.success).toBe(true)
    expect(result.output).toEqual({ key: 'plank', amount: 3, asset: false })
    expect(result.state.inventory['wood']).toBe(2)
    expect(result.state.inventory['plank']).toBe(3)
    expect(result.state.attributes.energy).toBe(70)
  })

  it('still consumes the listed materials when the craft fails', () => {
    const result = craft(CHARACTER, RECIPE, false)
    if ('refusal' in result) throw new Error('unexpected refusal')
    expect(result.success).toBe(false)
    expect(result.output).toBeUndefined()
    expect(result.state.inventory['wood']).toBe(2)
    expect(result.state.inventory['plank']).toBeUndefined()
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
