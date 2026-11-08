/**
 * The execution-plan rules: what one real run is allowed to do, derived only from
 * the character's profession, learned skills, equipped usable assets and current
 * focus. The plan is public, integer-based and deterministic, so the same
 * character always produces the same plan and a test can pin it.
 *
 * 执行计划规则：一次真实运行被允许做什么，只由角色的职业、已学技能、已装备可用资产与当前专注推导。
 * 计划公开、整数化、确定性：同一角色永远得到同一份计划，测试可以钉住它。
 *
 * @module @veren/game-domain/plan
 */

import type { CharacterState, LearnedSkill, Recipe } from './types.ts'
import { fingerprintOf } from './hash.ts'
import { BASE_BUDGET_BP, rulesOf, skillEffects, type SkillCheck } from './skills.ts'

/** Tokens granted per focus point of the character. 每点专注授予的模型 token 数。 */
export const TOKENS_PER_FOCUS = 2_000

/** The minimum token budget one plan may run with. 一份计划允许运行的最低 token 预算。 */
export const MIN_PLAN_TOKENS = 5_000

/** The method steps one skill adds at the levels its rules cover. 一项技能在其规则覆盖的等级追加的方法步骤。 */
export interface PlanSkill {
  readonly skillId: string
  readonly level: number
  /** The skill's stable reference; a skill is a method, not an installed package. 技能的稳定引用；技能是方法，不是已安装包。 */
  readonly installRef: string
  /** The risk this skill removes from the plan. 该技能从计划中消除的风险。 */
  readonly removesRisk: string
  /** The method steps this skill adds at its level. 该技能在当前等级追加的方法步骤。 */
  readonly addedSteps: readonly string[]
}

/** One equipped asset the plan may actually use. 计划可实际使用的一件已装备资产。 */
export interface PlanAsset {
  readonly id: string
  readonly slot: string
  readonly label: string
  readonly installRef: string
  readonly durability: number
  /** The capability this asset contributes to the run's tool scope. 该资产为运行工具作用域贡献的能力。 */
  readonly capability?: string
}

/** One refused equipped asset and why. 一件被拒绝的已装备资产及原因。 */
export interface PlanRefusal {
  readonly id: string
  readonly label: string
  readonly reason: 'durability' | 'unknown-install' | 'not-installed'
}

/** The explicit execution plan for one run. 一次运行的明确执行计划。 */
export interface ExecutionPlan {
  /** The profession the run works as. 本次运行的工作职业。 */
  readonly profession: string
  /** The token budget handed to the real session. 交给真实会话的 token 预算。 */
  readonly tokenBudget: number
  /** The energy the work will spend on completion. 完成时消耗的精力。 */
  readonly energyCost: number
  /** The model actions the worker may ask for. 执行者可要求的模型动作。 */
  readonly steps: readonly string[]
  /** The skills that change this run. 改变本次运行的技能。 */
  readonly skills: readonly PlanSkill[]
  /** The assets the run may use. 本次运行可使用的资产。 */
  readonly assets: readonly PlanAsset[]
  /** The equipped assets that were refused. 被拒绝的已装备资产。 */
  readonly refused: readonly PlanRefusal[]
  /** The named risks the plan removes. 计划消除的具名风险。 */
  readonly risksRemoved: readonly string[]
  /** The checks the run must satisfy; every one is observable. 运行必须满足的可观察检查项。 */
  readonly checks: readonly string[]
  /** A stable, order-independent hash of the plan. 计划的稳定、与顺序无关的哈希。 */
  readonly fingerprint: string
}

/** How one plan is requested. 如何请求一份计划。 */
export interface PlanInput {
  readonly state: CharacterState
  /** The quest the run works on, when any. 本次运行对应的委托（如有）。 */
  readonly quest?: Recipe
  /** Installed package names the deployment can see. 部署可见的已安装包名。 */
  readonly installed?: readonly string[]
  /** The capability each equipped item grants, keyed by item label or package name. 各已装备物品授予的能力，按标签或包名索引。 */
  readonly capabilities?: Readonly<Record<string, string>>
}

/** The checks every run carries whatever its skills. 无论技能如何，每次运行都带的检查项。 */
export const BASE_CHECKS = ['files-present', 'content-non-empty', 'written-this-run'] as const

/** The profession's baseline steps before any skill adds to them. 技能追加前各职业的基线步骤。 */
export const PROFESSION_STEPS: Readonly<Record<string, readonly string[]>> = {
  /**
   * The default profession's entry method needs only reading, outlining and writing, so
   * a brand-new worker can afford the one tool it requires (the basic hammer) out of the
   * starter VC. Heavier methods (search, shell, jobs) stay behind the other professions.
   * 默认职业的入门方法只需要读、提纲、写，因此全新工人用起步 VC 就买得起唯一需要的工具（基础锤）。更重的方法
   * （搜索、shell、作业）仍留在其它职业里。
   */
  standard: ['read', 'outline', 'write'],
  researcher: ['read', 'outline', 'write', 'cite'],
  engineer: ['inspect', 'plan', 'build', 'test'],
  artisan: ['sketch', 'carve', 'finish', 'document'],
  operator: ['checklist', 'execute', 'record', 'handover'],
}

/** The risk every profession's baseline steps carry without the matching skill. 无对应技能时基线步骤自带的风险。 */
export const BASELINE_RISKS = ['unsupported-claims', 'unchecked-output'] as const

/**
 * Derive the execution plan for one run.
 * @param input - the character, the optional quest and the installed packages.
 * @returns the plan, including its steps, budget, skill checks and refused assets.
 */
export function executionPlan(input: PlanInput): ExecutionPlan {
  const state = input.state
  const installed = new Set(input.installed ?? [])
  const skills = planSkills(state)
  const effects = skillEffects(state.skills)
  const { assets, refused } = usableAssets(state, installed, input.capabilities)
  const steps = mergeSteps(baseSteps(state.profession), effects.addedSteps)
  const tokenBudget = budgetWith(Math.max(MIN_PLAN_TOKENS, state.attributes.focus * TOKENS_PER_FOCUS), effects.budgetBp)
  return {
    profession: state.profession,
    tokenBudget,
    energyCost: input.quest === undefined ? 0 : input.quest.inputs.energy,
    steps,
    skills,
    assets,
    refused,
    risksRemoved: uniqueOf(skills.map(skill => skill.removesRisk)),
    checks: checkItems(effects.checks),
    fingerprint: fingerprintOf([
      state.profession, String(tokenBudget), steps.join(','), checkItems(effects.checks).join(','),
      ...skills.map(skill => `${skill.installRef}@${String(skill.level)}`),
    ]),
  }
}

/** Append the skill steps to the baseline and deduplicate, keeping first occurrence. 把技能步骤追加到基线并去重，保留首次出现。 */
function mergeSteps(baseline: readonly string[], added: readonly string[]): readonly string[] {
  return [...new Set([...baseline, ...added])]
}

/** Apply one budget tier in basis points to the base budget, floored to whole tokens. 按预算基点把基础预算折算为整数 token。 */
function budgetWith(base: number, budgetBp: number): number {
  return Math.floor(base * budgetBp / BASE_BUDGET_BP)
}

/** Render the checks, including each skill-unlocked content check as `check:<id>`. 渲染检查项，技能解锁的内容检查写成 `check:<id>`。 */
function checkItems(checks: readonly SkillCheck[]): readonly string[] {
  return [...BASE_CHECKS, ...checks.map(check => `check:${check.id}`)]
}

/** Split the equipped items into the ones this plan may use and the ones it refuses. 把已装备物品分成可用与被拒两组。 */
function usableAssets(
  state: CharacterState, installed: ReadonlySet<string>, capabilities: Readonly<Record<string, string>> | undefined,
): { readonly assets: readonly PlanAsset[]; readonly refused: readonly PlanRefusal[] } {
  const assets: PlanAsset[] = []
  const refused: PlanRefusal[] = []
  for (const item of state.equipment) {
    const refusal = refusalOf(item.id, item.label, item.durability, item.installRef, installed)
    if (refusal !== undefined) { refused.push(refusal); continue }
    const capability = capabilityOf(capabilities, item.label, item.installRef)
    assets.push({
      id: item.id, slot: item.slot, label: item.label, installRef: item.installRef, durability: item.durability,
      ...capability === undefined ? {} : { capability },
    })
  }
  return { assets, refused }
}

/** Today's step list for one profession; unknown professions fall back to generic steps. 某职业当前的步骤；未知职业用通用步骤。 */
export function baseSteps(profession: string): readonly string[] {
  return PROFESSION_STEPS[profession] ?? ['inspect', 'execute', 'record']
}

/** Collect the learned skills that resolve to at least one rule tier. 收集至少命中一档规则的已学技能。 */
export function planSkills(state: CharacterState): readonly PlanSkill[] {
  return state.skills
    .filter(skill => skill.level > 0 && rulesOf(skill).length > 0)
    .map(skill => toPlanSkill(skill))
}

/** Map one learned skill onto the plan shape. 把一项已学技能映射为计划形状。 */
function toPlanSkill(skill: LearnedSkill): PlanSkill {
  const rules = rulesOf(skill)
  const addedSteps = mergeSteps([], rules.flatMap(rule => rule.addedSteps ?? []))
  return {
    skillId: skill.skillId,
    level: skill.level,
    installRef: `skill:${skill.skillId}`,
    removesRisk: skill.skillId === 'testing' ? 'unchecked-output' : 'unsupported-claims',
    addedSteps,
  }
}

/** Read the capability of one item, by label first and by package second. 读取一件物品的能力：先按标签，再按包名。 */
function capabilityOf(map: Readonly<Record<string, string>> | undefined, label: string, installRef: string): string | undefined {
  if (map === undefined) return undefined
  return map[label] ?? map[installRef]
}

/** Decide whether one equipped item may be used by this plan. 判断一件已装备物品能否被本计划使用。 */
function refusalOf(
  id: string, label: string, durability: number, installRef: string, installed: ReadonlySet<string>,
): PlanRefusal | undefined {
  if (durability < 30) return { id, label, reason: 'durability' }
  if (installRef.trim() === '') return { id, label, reason: 'unknown-install' }
  if (installed.size > 0 && !installed.has(installRef)) return { id, label, reason: 'not-installed' }
  return undefined
}

/** Deduplicate while keeping the first occurrence. 去重并保留首次出现顺序。 */
function uniqueOf(values: readonly string[]): readonly string[] {
  return [...new Set(values.filter(value => value !== ''))]
}

/** Whether one planned skill triggers at least one rule tier. 某项计划技能是否至少命中一档规则。 */
export function skillIsEffective(skill: PlanSkill): boolean {
  return skill.addedSteps.length > 0 || rulesOf(skill).length > 0
}
