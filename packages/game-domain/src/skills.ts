/**
 * The skill rules: what one learned skill level really changes about a run — the
 * method steps the run must take, the model budget it may spend, and the
 * content-level acceptance it unlocks. The table is public, integer-based and
 * deterministic, so a test pins each level tier (none, level 1, level 3).
 *
 * 技能规则：一项已学技能的真实等级到底改变一次运行的什么——运行必须采取的方法步骤、可花费的模型预算，以及它解锁的
 * 内容级验收项。规则表公开、整数化、确定性，测试可以钉住每一档（无技能、1 级、3 级）。
 *
 * @module @veren/game-domain/skills
 */

import type { LearnedSkill } from './types.ts'

/** How one skill-unlocked acceptance item is measured. 一个技能解锁的验收项如何度量。 */
export type SkillCheckKind = 'https-link' | 'markdown-heading' | 'test-line' | 'materials-line'

/** One content-level acceptance a skill unlocks. 一项技能解锁的内容级验收。 */
export interface SkillCheck {
  /** Stable id, used in plan check items. 稳定 id，用于计划检查项。 */
  readonly id: string
  /** Human-and-model readable statement of the requirement. 人与模型都能读懂的要求陈述。 */
  readonly description: string
  readonly kind: SkillCheckKind
  /** The exact substring a delivered artifact must contain; the verifier's `contains:` rule. 交付物必须包含的确切子串，即验收器的 `contains:` 规则。 */
  readonly requires: string
}

/** Every content check the skill table can unlock, keyed by id. 技能表能解锁的全部内容检查，按 id 索引。 */
export const SKILL_CHECKS: Readonly<Record<string, SkillCheck>> = {
  cite: { id: 'cite', kind: 'https-link', description: 'contains at least one http(s) source link', requires: 'http' },
  headings: { id: 'headings', kind: 'markdown-heading', description: 'contains at least one Markdown heading line', requires: '# ' },
  'test-evidence': { id: 'test-evidence', kind: 'test-line', description: 'contains a "tests:" line naming what was checked', requires: 'tests:' },
  'materials-listed': { id: 'materials-listed', kind: 'materials-line', description: 'contains a "materials:" line listing the inputs used', requires: 'materials:' },
}

/** One tier of one skill: the level it starts at and what it changes. 一项技能的一档：起始等级与它改变的内容。 */
export interface SkillRule {
  readonly skillId: string
  /** The tier applies from this level upward. 该档从这一等级起生效。 */
  readonly minLevel: number
  /** Method steps this tier adds to the plan. 该档为计划追加的方法步骤。 */
  readonly addedSteps?: readonly string[]
  /** The model budget in basis points of the base budget; the highest tier wins. 该档的模型预算（基点，占基础预算比例）；取最高档。 */
  readonly budgetBp?: number
  /** The id of the content check this tier unlocks. 该档解锁的内容检查 id。 */
  readonly check?: string
}

/** The base budget in basis points, i.e. exactly the focus-derived budget. 基础预算基点，即完全由专注推导的预算。 */
export const BASE_BUDGET_BP = 10_000

/**
 * The tier table of the starter catalog's skills. A skill missing from this table
 * still enters the plan, but changes neither steps, budget nor acceptance.
 * 初始目录技能的分档表。不在表中的技能仍进入计划，但不改变步骤、预算或验收。
 */
export const SKILL_RULES: readonly SkillRule[] = [
  { skillId: 'note-taking', minLevel: 1, addedSteps: ['outline'] },
  { skillId: 'note-taking', minLevel: 2, budgetBp: 12_500 },
  { skillId: 'note-taking', minLevel: 3, check: 'cite' },
  { skillId: 'editing', minLevel: 1, addedSteps: ['revise'] },
  { skillId: 'editing', minLevel: 2, budgetBp: 13_000 },
  { skillId: 'editing', minLevel: 3, check: 'headings' },
  { skillId: 'testing', minLevel: 1, addedSteps: ['test-plan'] },
  { skillId: 'testing', minLevel: 2, budgetBp: 15_000 },
  { skillId: 'testing', minLevel: 3, check: 'test-evidence' },
  { skillId: 'basic-carpentry', minLevel: 1, addedSteps: ['measure'] },
  { skillId: 'basic-carpentry', minLevel: 2, budgetBp: 12_000 },
  { skillId: 'basic-carpentry', minLevel: 3, check: 'materials-listed' },
  { skillId: 'woodworking', minLevel: 1, addedSteps: ['finish'] },
  { skillId: 'woodworking', minLevel: 2, budgetBp: 12_000 },
  { skillId: 'woodworking', minLevel: 3, check: 'materials-listed' },
  { skillId: 'operations', minLevel: 1, addedSteps: ['checklist'] },
  { skillId: 'operations', minLevel: 2, budgetBp: 12_000 },
  { skillId: 'operations', minLevel: 3, check: 'headings' },
]

/** Everything the learned skills change about one run. 已学技能对一次运行改变的全部内容。 */
export interface SkillEffects {
  /** Method steps added in rule-table order, deduplicated. 按规则表顺序追加并去重的方法步骤。 */
  readonly addedSteps: readonly string[]
  /** The highest tier's budget in basis points. 最高档的预算基点。 */
  readonly budgetBp: number
  /** The unlocked content checks in rule-table order, deduplicated. 按规则表顺序解锁并去重的内容检查。 */
  readonly checks: readonly SkillCheck[]
}

/** Read one check by id, or undefined for an id no rule names. 按 id 读一项检查；没有规则点名时为空。 */
export function skillCheckOf(id: string): SkillCheck | undefined {
  return Object.hasOwn(SKILL_CHECKS, id) ? SKILL_CHECKS[id] : undefined
}

/** The rules one learned skill triggers at its level. 一项已学技能在其等级触发的规则。 */
export function rulesOf(skill: LearnedSkill): readonly SkillRule[] {
  return SKILL_RULES.filter(rule => rule.skillId === skill.skillId && skill.level >= rule.minLevel)
}

/**
 * Gather what the learned skills change: added steps, the strongest budget tier
 * and the unlocked checks, all in rule-table order.
 * @param skills - the character's learned skills.
 * @returns the effects; every field is empty or the base value when no rule applies.
 */
export function skillEffects(skills: readonly LearnedSkill[]): SkillEffects {
  const addedSteps: string[] = []
  const checkIds: string[] = []
  let budgetBp = BASE_BUDGET_BP
  for (const skill of skills) {
    for (const rule of rulesOf(skill)) {
      if (rule.addedSteps !== undefined) addedSteps.push(...rule.addedSteps)
      if (rule.budgetBp !== undefined) budgetBp = Math.max(budgetBp, rule.budgetBp)
      if (rule.check !== undefined) checkIds.push(rule.check)
    }
  }
  return { addedSteps: uniqueOf(addedSteps), budgetBp, checks: checksOf(checkIds) }
}

/** The unlocked checks of a plan's skills, for the planner and the verifier. 计划技能的解锁检查，供计划者与验收器使用。 */
export function skillChecksOf(skills: readonly { readonly skillId: string; readonly level: number }[]): readonly SkillCheck[] {
  const ids: string[] = []
  for (const skill of skills) {
    for (const rule of rulesOf(skill)) if (rule.check !== undefined) ids.push(rule.check)
  }
  return checksOf(ids)
}

/**
 * Turn the unlocked checks into the verifier's own acceptance grammar
 * (`file:<path> | contains:<text>`) for every delivered file, so the verifier
 * performs the content check instead of trusting "the file changed".
 * 把解锁的检查转成验收器自己的验收文法（`file:<path> | contains:<text>`），逐文件声明，
 * 让验收器真正做内容检查，而不是相信「文件变了」。
 * @param skills - the plan's skills.
 * @param files - the relative paths the run must deliver.
 * @returns the acceptance items; a check with no file stays a bare rule a human must judge.
 */
export function skillAcceptanceOf(
  skills: readonly { readonly skillId: string; readonly level: number }[], files: readonly string[],
): readonly string[] {
  const items: string[] = []
  for (const check of skillChecksOf(skills)) {
    if (files.length === 0) items.push(`contains:${check.requires}`)
    else for (const file of files) items.push(`file:${file} | contains:${check.requires}`)
  }
  return [...new Set(items)]
}

/** Resolve check ids to checks, dropping unknown ids and duplicates. 把检查 id 解析为检查，丢弃未知 id 与重复项。 */
function checksOf(ids: readonly string[]): readonly SkillCheck[] {
  const checks: SkillCheck[] = []
  for (const id of uniqueOf(ids)) {
    const check = skillCheckOf(id)
    if (check !== undefined) checks.push(check)
  }
  return checks
}

/** Deduplicate strings while keeping first-occurrence order. 去重并保留首次出现顺序。 */
function uniqueOf(values: readonly string[]): readonly string[] {
  return [...new Set(values.filter(value => value !== ''))]
}
