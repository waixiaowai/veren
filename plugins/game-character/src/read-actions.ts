/**
 * Character-owned reads: the character itself, its wallet, quests and the license-driven
 * plan. The old inventory/equipment reads and the equipment-derived execution plan were
 * retired in Phase C2; a plan now lists the tools and skills the character's plugin
 * licenses actually grant, plus the host's base tools.
 *
 * 角色侧只读面：角色本体、钱包、委托与授权驱动的计划。旧库存/装备读取与按装备推导的执行计划已在 Phase C2 退役；
 * 计划现在列出角色插件授权真正授予的工具与技能，以及宿主基础工具。
 *
 * @module @veren/game-character/read-actions
 */

import { CharacterSchema, QuestSchema, QuestStateSchema } from './entities.ts'
import { compareSemver } from './plugin-rules.ts'
import { refuse } from './errors.ts'
import { baseTools } from './catalog.ts'
import { stateWithin, type CharacterView } from './state-actions.ts'
import type { LicenseGrant } from './plugin-orders.ts'
import type { AtomicWriter } from './tx.ts'

/** One quest row as the UI reads it. UI 读取的一行委托。 */
export interface QuestView {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly profession: string
  readonly difficulty: number
  readonly energyCost: number
  readonly minCredit: number
  readonly rewardVc: number
  readonly acceptance: readonly string[]
  readonly status: 'open' | 'taken' | 'completed' | 'failed'
}

/** One skill a licensed plugin declares. 一份授权插件声明的技能。 */
export interface PlanSkill {
  readonly id: string
  readonly name: string
  readonly plugin: string
  /** The licensed version this declaration came from. 该声明来自的已授权版本。 */
  readonly version: string
  readonly levelSteps: Readonly<Record<string, readonly string[]>>
  readonly budgetBp?: number
  readonly checks?: readonly string[]
}

/** What the character may run with: base tools plus licensed tools and skills. 角色可用的运行面：基础工具加已授权工具与技能。 */
export interface CharacterPlanView {
  readonly personId: string
  readonly tools: readonly string[]
  readonly skills: readonly PlanSkill[]
  readonly licenses: readonly LicenseGrant[]
}

/** The read side of the character book. 角色簿的只读侧。 */
export class CharacterReads {
  /**
   * @param writer - the atomic writer over the character database.
   * @param licensesOf - reads the effective plugin licenses of one person.
   */
  constructor(
    private readonly writer: AtomicWriter,
    private readonly licensesOf: (personId: string) => Promise<readonly LicenseGrant[]> = async () => [],
  ) {}

  /** Read one character's public state; it no longer carries equipment or inventory. 读一个角色的公开状态；不再含装备或库存。 */
  async state(personId: string): Promise<CharacterView> {
    return await stateWithin(this.writer.source.manager, personId, this.writer.identity)
  }

  /** List every character with its wallet balance. 列出全部角色及其余额。 */
  async summaries(): Promise<readonly (CharacterView & { readonly walletVc: number })[]> {
    const rows = await this.writer.source.manager.getRepository(CharacterSchema).find()
    const result: (CharacterView & { readonly walletVc: number })[] = []
    for (const row of rows) {
      const summary = await this.summaryOf(row.person_id)
      if (summary !== undefined) result.push(summary)
    }
    return result.sort((left, right) => left.personId.localeCompare(right.personId))
  }

  /**
   * Read one character's summary, or nothing when the row or its host identity is
   * gone: a character whose agent-person no longer exists is not readable.
   * @param personId - the character to read.
   * @returns the summary, or undefined when there is no readable character.
   */
  async summaryOf(personId: string): Promise<(CharacterView & { readonly walletVc: number }) | undefined> {
    const row = await this.writer.source.manager.getRepository(CharacterSchema).findOneBy({ person_id: personId })
    if (row === undefined) return undefined
    try {
      const state = await this.state(personId)
      return {
        ...state,
        walletVc: (await this.writer.wallet.balanceOf(personId)).available,
      }
    } catch {
      // The host identity behind a row can be gone; listing must not fail for it.
      // 行背后的宿主身份可能已不存在；列表不应因此整体失败。
      return undefined
    }
  }

  /** Read one character's wallet balance. 读一个角色的钱包余额。 */
  async wallet(personId: string): Promise<{ readonly ownerId: string; readonly available: number }> {
    return await this.writer.wallet.balanceOf(personId)
  }

  /** List every quest as one character sees it. 列出某角色视角下的全部委托。 */
  async quests(personId: string): Promise<readonly QuestView[]> {
    const rows = await this.writer.source.manager.getRepository(QuestSchema).find()
    const states = personId === ''
      ? []
      : await this.writer.source.manager.getRepository(QuestStateSchema).findBy({ person_id: personId })
    const statusOf = new Map(states.map(state => [state.quest_id, state.status]))
    return rows.map(row => ({
      id: row.id, title: row.title, description: row.description, profession: row.profession,
      difficulty: Number(row.difficulty), energyCost: Number(row.energy_cost), minCredit: Number(row.min_credit),
      rewardVc: Number(row.reward_vc), acceptance: row.acceptance_json,
      status: (statusOf.get(row.id) ?? 'open') as QuestView['status'],
    })).sort((left, right) => left.id.localeCompare(right.id))
  }

  /**
   * The plan of one character, driven by its plugin licenses instead of equipped items:
   * the host's base tools plus every tool a license declares, and the skills each license
   * declares. Tools and skills are deduplicated because a buyer may hold several versions
   * of one plugin: a tool appears once by name, and a skill appears once by id using the
   * declaration from the highest licensed version (SemVer, the same rule the domain's
   * upgrade options use). `licenses` keeps every grant, because it is purchase history the
   * UI still shows. A malformed declared skill is skipped rather than trusted.
   * 角色的计划，由插件授权而非已装备物品驱动：宿主基础工具加每份授权声明的工具，以及每份授权声明的技能。
   * 工具与技能会去重，因为买家可能持有同一插件的多个版本：工具按名称只出现一次，技能按 id 只出现一次并采用
   * 最高授权版本（SemVer，与 domain 升级选项同一规则）的声明。`licenses` 保留全部授权，因为那是 UI 仍要展示的
   * 购买历史。声明形状不对的技能会被跳过，而不是被信任。
   * @param personId - the character whose plan to read.
   * @returns the tools, deduplicated skills and all licenses that make up the plan.
   */
  async plan(personId: string): Promise<CharacterPlanView> {
    const licenses = await this.licensesOf(personId)
    const tools = new Set<string>(baseTools())
    const skillsById = new Map<string, PlanSkill>()
    for (const license of licenses) {
      for (const tool of license.scope.tools) tools.add(tool.name)
      for (const declared of license.scope.skills) {
        const skill = plannedSkillOf(declared, license.offerName, license.version)
        if (skill === undefined) continue
        const existing = skillsById.get(skill.id)
        if (existing === undefined || compareSemver(skill.version, existing.version) > 0) skillsById.set(skill.id, skill)
      }
    }
    const skills = [...skillsById.values()].sort((left, right) => left.id.localeCompare(right.id))
    return { personId, tools: [...tools].sort(), skills, licenses }
  }

  /** Refuse a character id that no row carries. 拒绝任何行都没有的角色 id。 */
  async requireExisting(personId: string): Promise<void> {
    const row = await this.writer.source.manager.getRepository(CharacterSchema).findOneBy({ person_id: personId })
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no character ${personId}`, { personId })
  }
}

/**Project one declared license skill onto a plan skill, or skip a malformed one. 把一份声明技能投影为计划技能；形状不对则跳过。 */
function plannedSkillOf(declared: unknown, plugin: string, version: string): PlanSkill | undefined {
  if (typeof declared !== 'object' || declared === null) return undefined
  const record = declared as Readonly<Record<string, unknown>>
  if (typeof record['id'] !== 'string' || typeof record['name'] !== 'string') return undefined
  const steps = record['levelSteps']
  const levelSteps: Record<string, readonly string[]> = {}
  if (typeof steps === 'object' && steps !== null) {
    for (const [level, value] of Object.entries(steps as Readonly<Record<string, unknown>>)) {
      if (Array.isArray(value)) levelSteps[level] = value.map(step => String(step))
    }
  }
  return {
    id: record['id'], name: record['name'], plugin, version, levelSteps,
    ...typeof record['budgetBp'] === 'number' ? { budgetBp: record['budgetBp'] } : {},
    ...Array.isArray(record['checks']) ? { checks: record['checks'].map(check => String(check)) } : {},
  }
}
