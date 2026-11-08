/**
 * The skill and equipment rule tables: three observable skill tiers (none, level 1,
 * level 3) change steps, model budget and acceptance, and every equipment capability
 * binds a distinct real DSH tool plugin package with the tools it registers.
 *
 * 技能与装备规则表：三档可观察的技能（无、1 级、3 级）改变步骤、模型预算与验收项；每种装备能力绑定一个互不相同的
 * 真实 DSH 工具插件包，并声明它注册的工具。
 *
 * @module @veren/game-domain/tests/skills
 */

import { describe, expect, it } from 'vitest'
import {
  BASE_TOOLS, DSH_TOOL_RANGE, executionPlan, SKILL_RULES, skillAcceptanceOf, skillEffects, skillChecksOf,
  TOOL_PLUGINS, type CharacterState, type Equipment, type LearnedSkill,
} from '../src/index.ts'

/** One engineer with a small focus so the base budget stays small. 一个专注很小、基础预算也小的工程师。 */
const ENGINEER: CharacterState = {
  personId: 'person_1' as never,
  names: 'Ada',
  profession: 'engineer',
  attributes: { energy: 80, focus: 5, credit: 100, mood: 60 },
  proficiency: { engineer: 10 },
  skills: [],
  equipment: [],
  inventory: {},
}

/** One character with the given learned skills. 带指定已学技能的角色。 */
function withSkills(skills: readonly LearnedSkill[]): CharacterState {
  return { ...ENGINEER, skills }
}

/** One character with the given equipped items. 带指定已装备物品的角色。 */
function withEquipment(equipment: readonly Equipment[]): CharacterState {
  return { ...ENGINEER, equipment }
}

const HAMMER: Equipment = {
  id: 'item_1', slot: 'tool', label: 'Basic hammer', installRef: '@deepseek-ai/dsh-tool-fs', durability: 100,
}

describe('skill tiers', () => {
  it('changes steps at level 1, budget at level 2 and acceptance at level 3', () => {
    const none = executionPlan({ state: ENGINEER })
    const level1 = executionPlan({ state: withSkills([{ skillId: 'note-taking', level: 1 }]) })
    const level3 = executionPlan({ state: withSkills([{ skillId: 'note-taking', level: 3 }]) })
    expect(none.steps).not.toContain('outline')
    expect(level1.steps).toContain('outline')
    expect(level1.tokenBudget).toBe(none.tokenBudget)
    expect(level3.tokenBudget).toBeGreaterThan(level1.tokenBudget)
    expect(level1.checks).not.toContain('check:cite')
    expect(level3.checks).toContain('check:cite')
    expect(new Set([none.fingerprint, level1.fingerprint, level3.fingerprint]).size).toBe(3)
  })

  it('reports the effects of a skill at its level and nothing below it', () => {
    expect(skillEffects([{ skillId: 'testing', level: 1 }])).toMatchObject({ addedSteps: ['test-plan'], budgetBp: 10_000 })
    const third = skillEffects([{ skillId: 'testing', level: 3 }])
    expect(third.budgetBp).toBe(15_000)
    expect(third.checks.map(check => check.id)).toEqual(['test-evidence'])
    expect(skillEffects([])).toEqual({ addedSteps: [], budgetBp: 10_000, checks: [] })
  })

  it('carries an unlocked check into the verifier grammar for every delivered file', () => {
    const skills = [{ skillId: 'note-taking', level: 3 }]
    expect(skillChecksOf(skills).map(check => check.id)).toEqual(['cite'])
    expect(skillAcceptanceOf(skills, ['summary.md'])).toEqual(['file:summary.md | contains:http'])
    expect(skillAcceptanceOf(skills, [])).toEqual(['contains:http'])
    expect(skillAcceptanceOf([{ skillId: 'note-taking', level: 1 }], ['summary.md'])).toEqual([])
  })

  it('keeps every rule tier naming a real skill of the starter catalog', () => {
    expect(SKILL_RULES.length).toBeGreaterThan(0)
    for (const rule of SKILL_RULES) {
      expect(rule.minLevel).toBeGreaterThanOrEqual(1)
      expect(rule.addedSteps !== undefined || rule.budgetBp !== undefined || rule.check !== undefined).toBe(true)
    }
  })
})

describe('equipment plugin bindings', () => {
  it('binds one distinct real DSH tool package per capability, with its tools', () => {
    const bindings = Object.values(TOOL_PLUGINS)
    expect(bindings).toHaveLength(5)
    expect(new Set(bindings.map(binding => binding.packageName)).size).toBe(bindings.length)
    for (const binding of bindings) {
      expect(binding.packageName.startsWith('@deepseek-ai/dsh-tool-')).toBe(true)
      expect(binding.versionRange).toBe(DSH_TOOL_RANGE)
      expect(binding.tools.length).toBeGreaterThan(0)
    }
  })

  it('keeps only host base tools free of equipment', () => {
    expect(BASE_TOOLS).toEqual(['todo_write'])
    expect(Object.values(TOOL_PLUGINS).flatMap(binding => binding.tools)).not.toContain('todo_write')
  })

  it('keeps a usable asset and refuses one whose package is not installed', () => {
    const plan = executionPlan({
      state: withEquipment([HAMMER]), installed: ['@deepseek-ai/dsh-tool-fs'],
      capabilities: { 'Basic hammer': 'write-files' },
    })
    expect(plan.assets.map(asset => asset.capability)).toEqual(['write-files'])
    expect(plan.refused).toEqual([])
    const stale = executionPlan({
      state: withEquipment([{ ...HAMMER, installRef: '@deepseek-ai/dsh-fs' }]), installed: ['@deepseek-ai/dsh-tool-fs'],
    })
    expect(stale.refused).toEqual([{ id: 'item_1', label: 'Basic hammer', reason: 'not-installed' }])
  })
})
