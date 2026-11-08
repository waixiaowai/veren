/**
 * The execution-plan rules of the plugin-author economy: what one real run may do,
 * derived only from the profession, the agent preset's birth tools, the licensed
 * plugin versions and the person's learned skill levels. Tools are the preset's
 * birth tools plus the licensed ones; skills change the method steps, the model
 * budget and the acceptance checks.
 *
 * 插件作者经济的执行计划规则：一次真实运行被允许做什么，只由职业、agent 预设的出生工具、已授权插件版本与
 * 人物已学技能等级推导。工具是预设出生工具加已授权工具；技能改变方法步骤、模型预算与验收检查。
 *
 * @module @veren/game-domain/plugin-plan
 */

import { fingerprintOf } from './hash.ts'
import { baseTools, type SkillSpec, type ToolRef } from './plugin-economy.ts'
import type { LearnedSkill } from './types.ts'

/** Tokens granted per focus point of the character. 每点专注授予的模型 token 数。 */
export const TOKENS_PER_FOCUS = 2_000

/** The profession's baseline steps before any skill adds to them. 技能追加前各职业的基线步骤。 */
export const PROFESSION_STEPS: Readonly<Record<string, readonly string[]>> = {
  /**
   * The default profession's entry method needs only reading, outlining and writing, so a
   * new worker can start with the birth tools alone. Heavier methods (search, shell, jobs)
   * stay behind the other professions.
   * 默认职业的入门方法只需要读、提纲、写，因此新工人只靠出生工具即可开工。更重的方法（搜索、shell、作业）
   * 仍留在其它职业里。
   */
  standard: ['read', 'outline', 'write'],
  researcher: ['read', 'outline', 'write', 'cite'],
  engineer: ['inspect', 'plan', 'build', 'test'],
  artisan: ['sketch', 'carve', 'finish', 'document'],
  operator: ['checklist', 'execute', 'record', 'handover'],
}

/**
 * Today's step list for one profession; an unknown profession falls back to generic steps.
 * 某职业当前的步骤；未知职业用通用步骤。
 * @param profession - the profession the run works as. 本次运行的工作职业。
 * @returns the baseline steps before any skill adds to them. 技能追加前的基线步骤。
 */
export function baseSteps(profession: string): readonly string[] {
  return PROFESSION_STEPS[profession] ?? ['inspect', 'execute', 'record']
}

/** One skill effective in a run and the plugin that ships it. 本次运行生效的一项技能及其来源插件。 */
export interface EffectiveSkill {
  readonly skillId: string
  /** The effective level, 1..3, capped by the learned level. 生效等级（1..3），以已学等级为上限。 */
  readonly level: number
  /** The plugin package that ships this skill. 携带该技能的插件包名。 */
  readonly plugin: string
  readonly name: string
  /** The method steps the skill adds at its effective level. 该技能在生效等级追加的方法步骤。 */
  readonly addedSteps: readonly string[]
}

/** One licensed plugin snapshot the plan may use. 计划可使用的已授权插件快照。 */
export interface LicensedPlugin {
  /** The exact licensed version; a plan never floats to another one. 确切的已授权版本；计划绝不漂移到别的版本。 */
  readonly version: string
  readonly tools: readonly ToolRef[]
  readonly skills: readonly SkillSpec[]
}

/** How one plugin-economy plan is requested. 如何请求一份插件经济计划。 */
export interface PlanInputV2 {
  readonly profession: string
  /** The dsh agent preset the session starts with; it fixes the birth tools. 会话启动所用的 dsh agent 预设；它决定出生工具。 */
  readonly preset: string
  /** The plugins the person is licensed for, at their exact versions. 人物已获授权、带确切版本的插件。 */
  readonly licenses: readonly LicensedPlugin[]
  /** The person's learned skill levels. 人物已学的技能等级。 */
  readonly skills: readonly LearnedSkill[]
  /** The acceptance the work must prove before skill checks add to it. 工作必须证明的验收项（技能检查追加前）。 */
  readonly acceptance: readonly string[]
  /** The person's current focus, 0..1000. 人物当前专注，0..1000。 */
  readonly focus: number
}

/** The explicit execution plan of one plugin-economy run. 一次插件经济运行的明确执行计划。 */
export interface ExecutionPlanV2 {
  /** The profession the run works as. 本次运行的工作职业。 */
  readonly profession: string
  /** The token budget handed to the real session. 交给真实会话的 token 预算。 */
  readonly tokenBudget: number
  /** The method steps, profession baseline first. 方法步骤，职业基线在前。 */
  readonly steps: readonly string[]
  /** The tool names the run may use: birth tools plus licensed tools. 运行可用的工具名：出生工具加已授权工具。 */
  readonly tools: readonly string[]
  /** The skills that change this run, sorted by skill id. 改变本次运行的技能，按技能 id 排序。 */
  readonly skills: readonly EffectiveSkill[]
  /** The checks the run must satisfy: acceptance plus skill checks. 运行必须满足的检查：验收加技能检查。 */
  readonly checks: readonly string[]
  /** The method risks the effective skills remove, one `risk:<skillId>` each. 生效技能消除的方法风险，各为 `risk:<skillId>`。 */
  readonly risksRemoved: readonly string[]
  /** A stable, order-independent hash of the plan. 计划的稳定、与顺序无关的哈希。 */
  readonly fingerprint: string
}

/** One licensed skill resolved against the learned levels. 按已学等级解析后的一项授权技能。 */
interface ResolvedSkill {
  readonly spec: SkillSpec
  readonly level: number
  readonly addedSteps: readonly string[]
}

/** The parts a plan's fingerprint covers. 计划指纹覆盖的组成部分。 */
interface FingerprintInput {
  readonly profession: string
  readonly tokenBudget: number
  readonly steps: readonly string[]
  readonly tools: readonly string[]
  readonly skills: readonly EffectiveSkill[]
  readonly checks: readonly string[]
}

/**
 * Derive the execution plan of one run. Input order never matters: the skills,
 * tools and checks are normalized, so the same facts always give the same plan.
 * 推导一次运行的执行计划。输入顺序无关紧要：技能、工具与检查都会归一化，因此同样的事实永远得到同一份计划。
 * @param input - the profession, preset, licences, learned skills, acceptance and focus. 职业、预设、授权、已学技能、验收与专注。
 * @returns the plan, including its tools, steps, budget, checks and fingerprint. 计划，含工具、步骤、预算、检查与指纹。
 */
export function planFor(input: PlanInputV2): ExecutionPlanV2 {
  const resolved = resolveSkills(input.licenses, input.skills)
  const skills = resolved.map(toEffectiveSkill)
  const steps = uniqueOf([...baseSteps(input.profession), ...skills.flatMap(skill => skill.addedSteps)])
  const tools = [...uniqueOf([...baseTools(input.preset), ...licensedToolsOf(input.licenses)])].sort()
  const checks = uniqueOf([...input.acceptance, ...resolved.flatMap(skill => skill.spec.checks ?? [])])
  const tokenBudget = budgetOf(input.focus, budgetBpOf(resolved))
  return {
    profession: input.profession,
    tokenBudget,
    steps,
    tools,
    skills,
    checks,
    risksRemoved: skills.map(skill => `risk:${skill.skillId}`),
    fingerprint: fingerprintOfPlan({ profession: input.profession, tokenBudget, steps, tools, skills, checks }),
  }
}

/** Resolve the licensed skills against the learned levels, sorted by skill id. 按已学等级解析授权技能，按技能 id 排序。 */
function resolveSkills(licenses: readonly LicensedPlugin[], learned: readonly LearnedSkill[]): readonly ResolvedSkill[] {
  const levels = new Map(learned.map(skill => [skill.skillId, skill.level]))
  const resolved: ResolvedSkill[] = []
  for (const spec of licensedSkillsOf(licenses)) {
    const level = levels.get(spec.id) ?? 0
    if (level < 1) continue
    resolved.push({ spec, level, addedSteps: stepsUpTo(spec.levelSteps, level) })
  }
  return resolved.sort((left, right) => compareIds(left.spec.id, right.spec.id))
}

/** Every licensed skill spec, one per id; the plugin name breaks ties deterministically. 每 id 一项授权技能；插件名确定性打破平局。 */
function licensedSkillsOf(licenses: readonly LicensedPlugin[]): readonly SkillSpec[] {
  const byId = new Map<string, SkillSpec>()
  for (const license of licenses) {
    for (const spec of license.skills) {
      const known = byId.get(spec.id)
      if (known === undefined || spec.plugin < known.plugin) byId.set(spec.id, spec)
    }
  }
  return [...byId.values()]
}

/** The steps a skill adds up to and including one level, deduplicated. 技能到某等级（含）为止追加的步骤，去重。 */
function stepsUpTo(levelSteps: Readonly<Record<number, readonly string[]>>, level: number): readonly string[] {
  const steps: string[] = []
  for (const key of Object.keys(levelSteps).map(Number).sort((left, right) => left - right)) {
    if (key >= 1 && key <= level) steps.push(...(levelSteps[key] ?? []))
  }
  return uniqueOf(steps)
}

/** Project one resolved skill onto the public plan shape. 把一项解析后的技能投影为公开计划形状。 */
function toEffectiveSkill(skill: ResolvedSkill): EffectiveSkill {
  return {
    skillId: skill.spec.id, level: skill.level, plugin: skill.spec.plugin,
    name: skill.spec.name, addedSteps: skill.addedSteps,
  }
}

/** Every tool name the licensed versions declare, deduplicated. 已授权版本声明的全部工具名，去重。 */
function licensedToolsOf(licenses: readonly LicensedPlugin[]): readonly string[] {
  return uniqueOf(licenses.flatMap(license => license.tools.map(tool => tool.name)))
}

/** The summed budget bonus of the effective skills, in basis points. 生效技能的预算加成总和（基点）。 */
function budgetBpOf(resolved: readonly ResolvedSkill[]): number {
  return resolved.reduce((sum, skill) => sum + (skill.spec.budgetBonusBp ?? 0), 0)
}

/** Apply the skills' budget bonus to the focus-derived budget, floored to whole tokens. 把技能预算加成应用到专注推导的预算，向下取整为整数 token。 */
function budgetOf(focus: number, budgetBonusBp: number): number {
  const base = Math.max(0, focus) * TOKENS_PER_FOCUS
  return Math.max(0, Math.floor(base * (10_000 + budgetBonusBp) / 10_000))
}

/** Hash the plan's parts after sorting them, so input order never changes the fingerprint. 先排序再哈希计划的组成部分，因此输入顺序绝不改变指纹。 */
function fingerprintOfPlan(plan: FingerprintInput): string {
  return fingerprintOf([
    plan.profession, String(plan.tokenBudget), sortedJoin(plan.steps), sortedJoin(plan.tools),
    sortedJoin(plan.skills.map(skill => `${skill.plugin}@${skill.skillId}:${String(skill.level)}`)),
    sortedJoin(plan.checks),
  ])
}

/** Sort a copy of the values and join them, for an order-independent hash part. 排序副本后连接，作为与顺序无关的哈希分量。 */
function sortedJoin(values: readonly string[]): string {
  return [...values].sort().join(',')
}

/** Compare two ids in code-unit order, for a locale-independent sort. 按码元顺序比较两个 id，得到与语言环境无关的排序。 */
function compareIds(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

/** Deduplicate strings while keeping first-occurrence order. 去重并保留首次出现顺序。 */
function uniqueOf(values: readonly string[]): readonly string[] {
  return [...new Set(values.filter(value => value !== ''))]
}
