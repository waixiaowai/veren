/**
 * The character book: the one place that reads and writes a character's durable
 * rows, and the only place that applies `@veren/game-domain` rules to them.
 *
 * Every write is a full-row save inside one transaction, so attribute updates
 * and proficiency gains commit together or not at all.
 *
 * 角色簿：唯一读写角色持久行的地方，也是唯一把 `@veren/game-domain` 规则应用到这些行上的地方。
 *
 * 每次写入都在事务内整行保存，因此属性更新与熟练度收益要么一起提交，要么都不提交。
 *
 * @module @veren/game-character/character
 */

import { randomUUID } from 'node:crypto'
import { access, constants, stat } from 'node:fs/promises'
import { KeyedLock } from './lock.ts'
import type { DataSource } from '@veren/orm'
import {
  canTakeWork, clampAttributes, craft, equip, learnSkill as applyLearn, maintain, resolveWork, restEnergy,
  type CharacterState, type Equipment, type EquipmentSlot, type PersonId, type ProfessionId,
  type Recipe, type SkillGate, type WorkOffer,
} from '@veren/game-domain'
import {
  CharacterSchema, EquipmentSchema, InventorySchema, ProficiencySchema, ProjectSchema, QuestSchema, QuestStateSchema, SkillSchema, WorkSchema,
  type CharacterEntity, type EquipmentEntity, type ProjectEntity, type QuestEntity,
} from './entities.ts'
import type { InstallRegistry } from './install.ts'
import { STARTER_CATALOG } from './content.ts'
import { GameWallet, SYSTEM_ACCOUNTS, type WalletView } from './wallet.ts'

/** The treasury starts with this much VC available to pay starter quests. 金库初始可支付入门委托的 VC。 */
export const TREASURY_SEED = 10_000

/** A quest's public shape. 委托的公开形状。 */
export interface QuestRow {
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
  readonly workspace: string
  readonly ownerPerson: string
}

/** The result of completing one quest. 完成一份委托的结果。 */
export interface QuestCompletion {
  readonly quest: QuestRow
  readonly rewardVc: number
  readonly success: boolean
}

/** One delivered work's public shape. 一件交付作品的公开形状。 */
export interface WorkRow {
  readonly id: string
  readonly owner: string
  readonly goalId: string
  readonly title: string
  readonly workspace: string
  readonly evidence: readonly string[]
}
export interface ProjectRow {
  readonly id: string
  readonly owner: string
  readonly title: string
  readonly kind: 'tidy' | 'study' | 'create'
  readonly workspace: string
  readonly acceptance: readonly string[]
  readonly status: 'open' | 'completed' | 'failed'
}

/** What a caller supplies to create one character. 创建角色时调用方提供的内容。 */
export interface CreateCharacterInput {
  readonly personId: string
  readonly name: string
  readonly profession: string
}

/** One saved work result. 一次保存的工作结果。 */
export interface SavedWork {
  readonly state: CharacterState
  readonly rewardVc: number
  readonly proficiencyGain: number
  readonly success: boolean
}

/** The book over one data source. 建在一个数据源上的角色簿。 */
export class CharacterBook {
  private readonly locks = new KeyedLock()
  private readonly inventoryLocks = new KeyedLock()

  /**
   * @param source - the data source carrying the character tables.
   * @param now - the clock, injectable for tests.
   * @param installs - the optional real-install verifier for equipment.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number = Date.now,
    readonly installs?: InstallRegistry,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {
    this.wallet = new GameWallet(source, now, newId)
  }

  /** The VC wallet over the same data source. 同一数据源上的 VC 钱包。 */
  readonly wallet: GameWallet

  /** Read one character's wallet. 读一个角色的钱包。 */
  async walletOf(personId: string): Promise<WalletView> {
    return await this.wallet.balanceOf(personId)
  }

  /** Fund the reward pool once, idempotently. 幂等地为奖励池注资一次。 */
  async fundTreasury(amount = TREASURY_SEED): Promise<WalletView> {
    return await this.wallet.issue(SYSTEM_ACCOUNTS.treasury, amount, 'treasury:initial', 'treasury')
  }

  /** Create one character with public starting numbers. 用公开起始数值创建一个角色。 */
  async create(input: CreateCharacterInput): Promise<CharacterState> {
    if (input.personId.trim() === '') throw new Error('a character needs a person id')
    const now = this.now()
    const row: CharacterEntity = {
      person_id: input.personId, name: input.name, profession: input.profession,
      energy: 80, focus: 500, credit: 100, mood: 60, create_time: now, update_time: now,
    }
    await this.source.manager.transaction(async manager => {
      await manager.getRepository(CharacterSchema).save(row)
      await manager.getRepository(ProficiencySchema).save({
        person_id: input.personId, profession: input.profession, value: 0,
      })
    })
    return await this.read(input.personId)
  }

  /** Read one character; a missing row is a programming fault. 读一个角色；缺行是编程故障。 */
  async read(personId: string): Promise<CharacterState> {
    const row = await this.row(personId)
    const proficiency = await this.source.manager.getRepository(ProficiencySchema).findBy({ person_id: personId })
    const skills = await this.source.manager.getRepository(SkillSchema).findBy({ person_id: personId })
    const equipment = await this.source.manager.getRepository(EquipmentSchema).findBy({ person_id: personId })
    const inventory = await this.source.manager.getRepository(InventorySchema).findBy({ person_id: personId })
    return {
      personId: row.person_id as PersonId, names: row.name, profession: row.profession as ProfessionId,
      attributes: clampAttributes({
        energy: Number(row.energy), focus: Number(row.focus), credit: Number(row.credit), mood: Number(row.mood),
      }),
      proficiency: Object.fromEntries(proficiency.map(item => [item.profession, Number(item.value)])),
      skills: skills.map(item => ({ skillId: item.skill_id, level: Number(item.level) })),
      equipment: equipment.filter(item => Number(item.equipped) === 1).map(toEquipment),
      inventory: Object.fromEntries(inventory.map(item => [item.item_key, Number(item.amount)])),
    }
  }

  /** Grant materials to the character's stock, refusing to exceed capacity. 给角色库存发放材料，超出容量时拒绝。 */
  async grantItems(personId: string, items: Readonly<Record<string, number>>): Promise<CharacterState> {
    return await this.inventoryLocks.run(`inv:${personId}`, async () => await this.grantItemsLocked(personId, items))
  }

  /** The grant sequence, which only runs while this character's inventory is locked. 仅在角色库存被锁定时执行的发放序列。 */
  private async grantItemsLocked(personId: string, items: Readonly<Record<string, number>>): Promise<CharacterState> {
    await this.row(personId)
    const state = await this.read(personId)
    const added = Object.values(items).reduce((sum, amount) => sum + amount, 0)
    if (totalUnits(state) + added > await this.capacityOf(personId)) {
      throw new Error(`cannot grant ${added} item(s): inventory capacity reached`)
    }
    for (const [key, amount] of Object.entries(items)) {
      const existing = await this.source.manager.getRepository(InventorySchema).findOneBy({ person_id: personId, item_key: key })
      await this.source.manager.getRepository(InventorySchema).save({
        person_id: personId, item_key: key, amount: (existing === undefined ? 0 : Number(existing.amount)) + amount,
      })
    }
    return await this.read(personId)
  }

  /** Read one character's inventory capacity: base 20 plus 10 per equipped facility. 读角色库存容量：基础 20，每个已装备设施 +10。 */
  async capacityOf(personId: string): Promise<number> {
    const equipment = await this.source.manager.getRepository(EquipmentSchema).findBy({ person_id: personId })
    const facilities = equipment.filter(item => Number(item.equipped) === 1 && item.slot === 'facility')
    return 20 + facilities.length * 10
  }

  /** Learn or upgrade one skill, consuming listed materials and optional VC. 学习/升级技能，消耗列出材料与可选 VC。 */
  async learn(personId: string, gate: SkillGate, requestId?: string): Promise<CharacterState> {
    const state = await this.read(personId)
    const result = applyLearn(state, gate)
    if (result.refusal !== undefined) throw new Error(`cannot learn ${gate.skillId}: ${result.refusal}`)
    const cost = gate.vc ?? 0
    if (cost > 0) {
      await this.wallet.payOnce(
        personId, SYSTEM_ACCOUNTS.recycle, cost, `learn:${requestId ?? this.newId('req')}`, gate.skillId,
      )
    }
    await this.save(personId, result.state)
    return await this.read(personId)
  }

  /** Consume one recipe and persist its inputs, output and VC cost. 消耗一个配方并保存输入、产出与 VC 成本。 */
  async craftRecipe(
    personId: string, recipe: Recipe, success: boolean, requestId?: string,
  ): Promise<{ readonly state: CharacterState; readonly output?: { readonly key: string; readonly amount: number }; readonly success: boolean }> {
    return await this.inventoryLocks.run(`inv:${personId}`, async () => await this.craftLocked(personId, recipe, success, requestId))
  }

  /** The craft sequence, which only runs while this character's inventory is locked. 仅在角色库存被锁定时执行的制作序列。 */
  private async craftLocked(
    personId: string, recipe: Recipe, success: boolean, requestId?: string,
  ): Promise<{ readonly state: CharacterState; readonly output?: { readonly key: string; readonly amount: number }; readonly success: boolean }> {
    const state = await this.read(personId)
    const result = craft(state, recipe, success)
    if ('refusal' in result) throw new Error(`cannot craft ${recipe.id}: ${result.refusal}`)
    if (result.output !== undefined && totalUnits(result.state) > await this.capacityOf(personId)) {
      throw new Error(`cannot craft ${recipe.id}: inventory capacity reached`)
    }
    if (recipe.inputs.vc > 0) {
      await this.wallet.payOnce(
        personId, SYSTEM_ACCOUNTS.recycle, recipe.inputs.vc,
        `craft:${requestId ?? this.newId('req')}`, recipe.id,
      )
    }
    await this.save(personId, result.state)
    return {
      state: await this.read(personId),
      ...result.output === undefined ? {} : { output: { key: result.output.key, amount: result.output.amount } },
      success: result.success,
    }
  }

  /** Record one delivered work under its owner identity, once per goal. 把一件交付作品记录到拥有者身份下，每个目标只记一次。 */
  async recordWork(owner: string, goalId: string, title: string, workspace: string, evidence: readonly string[]): Promise<void> {
    await this.row(owner)
    const repo = this.source.manager.getRepository(WorkSchema)
    const existing = await repo.findOneBy({ goal_id: goalId })
    if (existing !== undefined) return
    await repo.save({
      id: this.newId('work'), owner, goal_id: goalId, title, workspace,
      evidence_json: evidence, create_time: this.now(),
    })
  }

  /** List one identity's delivered works, newest first. 列出一个身份的交付作品，新作品在前。 */
  async worksOf(owner: string): Promise<readonly WorkRow[]> {
    const rows = await this.source.manager.getRepository(WorkSchema).findBy({ owner })
    return rows.map(row => ({
      id: row.id, owner: row.owner, goalId: row.goal_id, title: row.title,
      workspace: row.workspace, evidence: row.evidence_json,
    })).sort((left, right) => right.id.localeCompare(left.id))
  }

  /** Create one autonomous project (no employer, no VC reward). 创建一个自主项目（无雇主、无 VC 报酬）。 */
  async createProject(input: {
    readonly owner: string; readonly title: string; readonly kind: 'tidy' | 'study' | 'create'
    readonly workspace: string; readonly acceptance: readonly string[]
  }): Promise<ProjectRow> {
    await this.row(input.owner)
    if (input.title.trim() === '') throw new Error('a project needs a title')
    if (input.acceptance.length === 0) throw new Error('a project needs acceptance items')
    const now = this.now()
    const row: ProjectEntity = {
      id: this.newId('project'), owner: input.owner, title: input.title, kind: input.kind,
      workspace: input.workspace, acceptance_json: input.acceptance, status: 'open',
      create_time: now, update_time: now,
    }
    await this.source.manager.getRepository(ProjectSchema).save(row)
    return toProject(row)
  }

  /** List one character's autonomous projects. 列一个角色的自主项目。 */
  async projectsOf(owner: string): Promise<readonly ProjectRow[]> {
    const rows = await this.source.manager.getRepository(ProjectSchema).findBy({ owner })
    return rows.map(toProject).sort((left, right) => right.id.localeCompare(left.id))
  }

  /** Finish one project after its run verifies; repeating the same status is a no-op. 运行验收后结束项目；重复同一状态是空操作。 */
  async completeProject(projectId: string, passed: boolean): Promise<ProjectRow> {
    const repo = this.source.manager.getRepository(ProjectSchema)
    const row = await repo.findOneBy({ id: projectId })
    if (row === undefined) throw new Error(`no project ${projectId}`)
    const status = passed ? 'completed' : 'failed'
    if (row.status === status) return toProject(row)
    if (row.status !== 'open') throw new Error(`project ${projectId} is ${row.status}`)
    const next: ProjectEntity = { ...row, status, update_time: this.now() }
    await repo.save(next)
    return toProject(next)
  }
  /** Seed any starter quests that are missing; idempotent per quest id. 补齐缺失的初始委托；按委托 id 幂等。 */
  async seedQuests(): Promise<readonly QuestRow[]> {
    const repo = this.source.manager.getRepository(QuestSchema)
    const now = this.now()
    for (const quest of STARTER_CATALOG.quests) {
      const existing = await repo.findOneBy({ id: quest.id })
      if (existing !== undefined) continue
      await repo.save({
        id: quest.id, title: quest.title, description: quest.description, profession: quest.profession,
        difficulty: quest.difficulty, energy_cost: quest.energyCost, min_credit: quest.minCredit,
        reward_vc: quest.rewardVc, acceptance_json: quest.acceptance, status: 'open', posted_by: 'world',
        workspace: '', owner_person: '', create_time: now, update_time: now,
      })
    }
    return await this.listQuests()
  }

  /** List every character, sorted by id. 列出全部角色，按 id 排序。 */
  async listCharacters(): Promise<readonly CharacterState[]> {
    const rows = await this.source.manager.getRepository(CharacterSchema).find()
    const states: CharacterState[] = []
    for (const row of rows) states.push(await this.read(row.person_id))
    return states.sort((left, right) => left.personId.localeCompare(right.personId))
  }

  /** Check that a planned workspace is an existing writable directory. 检查计划中的工作区是否是存在且可写的目录。 */
  async validateWorkspace(path: string): Promise<{ readonly ok: boolean; readonly reason?: string }> {
    try {
      const info = await stat(path)
      if (!info.isDirectory()) return { ok: false, reason: 'not-a-directory' }
      await access(path, constants.W_OK)
      return { ok: true }
    } catch {
      return { ok: false, reason: 'missing-or-unwritable' }
    }
  }

  /** Read every quest for one character, or the templates when no person is given. 读一个角色的全部委托；未给角色时返回模板。 */
  async listQuests(personId?: string): Promise<readonly QuestRow[]> {
    const rows = await this.source.manager.getRepository(QuestSchema).find()
    const states = personId === undefined
      ? []
      : await this.source.manager.getRepository(QuestStateSchema).findBy({ person_id: personId })
    const statusOf = new Map(states.map(state => [state.quest_id, state.status]))
    return rows.map(row => toQuest({ ...row, status: statusOf.get(row.id) ?? 'open' }))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  /** Take one quest as one character; each character has its own state and profession must match. 角色接取委托；每个角色独立状态且职业必须匹配。 */
  async takeQuest(personId: string, questId: string): Promise<QuestRow> {
    return await this.locks.run(`quest:${personId}:${questId}`, async () => await this.takeQuestLocked(personId, questId))
  }

  /** The take sequence, which only runs while this character/quest pair is locked. 仅在角色/委托对被锁定时执行的接取序列。 */
  private async takeQuestLocked(personId: string, questId: string): Promise<QuestRow> {
    const repo = this.source.manager.getRepository(QuestSchema)
    const row = await repo.findOneBy({ id: questId })
    if (row === undefined) throw new Error(`no quest ${questId}`)
    const state = await this.read(personId)
    if (state.profession !== row.profession) {
      throw new Error(`cannot take quest ${questId}: profession-mismatch (${state.profession} != ${row.profession})`)
    }
    const states = this.source.manager.getRepository(QuestStateSchema)
    const existing = await states.findOneBy({ person_id: personId, quest_id: questId })
    if (existing?.status === 'completed') throw new Error(`quest ${questId} is already completed by ${personId}`)
    if (existing?.status === 'taken') throw new Error(`quest ${questId} is already taken by ${personId}`)
    const check = canTakeWork(state, offerOfQuest(row))
    if (!check.ok) throw new Error(`cannot take quest ${questId}: ${check.refusal ?? 'unknown'}`)
    await states.save({ person_id: personId, quest_id: questId, status: 'taken', update_time: this.now() })
    return toQuest({ ...row, status: 'taken' })
  }

  /** Complete one quest for its owner and apply the work outcome once. 为接取者完成委托并只应用一次工作结果。 */
  async completeQuest(personId: string, questId: string, success: boolean): Promise<QuestCompletion> {
    return await this.locks.run(`quest:${personId}:${questId}`, async () => await this.completeQuestLocked(personId, questId, success))
  }

  /** The completion sequence, which only runs while this character/quest pair is locked. 仅在角色/委托对被锁定时执行的完成序列。 */
  private async completeQuestLocked(personId: string, questId: string, success: boolean): Promise<QuestCompletion> {
    const repo = this.source.manager.getRepository(QuestSchema)
    const row = await repo.findOneBy({ id: questId })
    if (row === undefined) throw new Error(`no quest ${questId}`)
    const states = this.source.manager.getRepository(QuestStateSchema)
    const state = await states.findOneBy({ person_id: personId, quest_id: questId })
    if (state?.status !== 'taken') throw new Error(`quest ${questId} is not taken by ${personId}`)
    const outcome = await this.applyWork(personId, offerOfQuest(row), success)
    if (success && Number(row.reward_vc) > 0) {
      await this.fundTreasury()
      await this.wallet.payOnce(
        SYSTEM_ACCOUNTS.treasury, personId, Number(row.reward_vc), `quest:${personId}:${questId}:reward`, questId,
      )
    }
    const status = success ? 'completed' : 'failed'
    await states.save({ ...state, status, update_time: this.now() })
    return { quest: toQuest({ ...row, status }), rewardVc: outcome.rewardVc, success: outcome.success }
  }

  /** Buy store materials with VC, idempotently per request. 用 VC 购买商店材料，按请求幂等。 */
  async buy(personId: string, itemKey: string, quantity: number, requestId: string): Promise<{
    readonly state: CharacterState; readonly available: number; readonly applied: boolean
  }> {
    return await this.inventoryLocks.run(`inv:${personId}`, async () => await this.buyLocked(personId, itemKey, quantity, requestId))
  }

  /** The buy sequence, which only runs while this character's inventory is locked. 仅在角色库存被锁定时执行的购买序列。 */
  private async buyLocked(personId: string, itemKey: string, quantity: number, requestId: string): Promise<{
    readonly state: CharacterState; readonly available: number; readonly applied: boolean
  }> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('quantity must be a positive integer')
    if (requestId.trim() === '') throw new Error('a request id is required')
    const item = STARTER_CATALOG.store.find(entry => entry.key === itemKey)
    if (item === undefined) throw new Error(`no store item ${itemKey}`)
    if (item.kind !== 'material') throw new Error(`store item ${itemKey} is not a material`)
    const before = await this.read(personId)
    if (totalUnits(before) + quantity > await this.capacityOf(personId)) {
      throw new Error(`cannot buy ${quantity} ${itemKey}: inventory capacity reached`)
    }
    const paid = await this.wallet.payOnce(
      personId, SYSTEM_ACCOUNTS.treasury, item.priceVc * quantity, `buy:${requestId}`, itemKey,
    )
    if (paid.applied) await this.grantItemsLocked(personId, { [itemKey]: quantity })
    const available = (await this.wallet.balanceOf(personId)).available
    return { state: await this.read(personId), available, applied: paid.applied }
  }

  /** Rest for a duration and persist the recovered energy. 休息一段时间并保存恢复的精力。 */
  async rest(personId: string, hours: number): Promise<CharacterState> {
    const state = await this.read(personId)
    return await this.save(personId, restEnergy(state, hours))
  }

  /** Apply one finished job to the character and persist every changed row. 把一次完成的工作应用到角色并保存所有变更行。 */
  async applyWork(personId: string, offer: WorkOffer, success: boolean): Promise<SavedWork> {
    const state = await this.read(personId)
    const outcome = resolveWork(state, offer, success)
    await this.save(personId, outcome.state)
    await this.wearEquipped(personId)
    return { state: outcome.state, rewardVc: outcome.rewardVc, proficiencyGain: outcome.proficiencyGain, success }
  }

  /** Buy one store equipment item, verifying the real install reference, idempotently per request. 购买商店装备，校验真实安装引用并按请求幂等。 */
  async buyEquipment(
    personId: string, itemKey: string, installRef: string, requestId: string,
  ): Promise<{ readonly state: CharacterState; readonly available: number; readonly applied: boolean; readonly owned?: Equipment }> {
    if (requestId.trim() === '') throw new Error('a request id is required')
    const item = STARTER_CATALOG.store.find(entry => entry.key === itemKey)
    if (item === undefined) throw new Error(`no store item ${itemKey}`)
    if (item.kind !== 'equipment') throw new Error(`store item ${itemKey} is not equipment`)
    if (this.installs !== undefined && !this.installs.isInstalled(installRef)) {
      throw new Error(`cannot buy ${itemKey}: not-installed`)
    }
    const paid = await this.wallet.payOnce(
      personId, SYSTEM_ACCOUNTS.treasury, item.priceVc, `buy-equip:${requestId}`, itemKey,
    )
    let owned: Equipment | undefined
    if (paid.applied) {
      const row = await this.checkoutRow(personId, item.label, installRef, item.slot ?? 'tool')
      await this.source.manager.getRepository(EquipmentSchema).save(row)
      owned = toEquipment(row)
    }
    return {
      state: await this.read(personId),
      available: (await this.wallet.balanceOf(personId)).available, applied: paid.applied,
      ...owned === undefined ? {} : { owned },
    }
  }

  /** Build one owned-but-not-equipped equipment row. 构造一行已拥有但未装备的装备。 */
  private async checkoutRow(personId: string, label: string, installRef: string, slot: EquipmentSlot): Promise<EquipmentEntity> {
    await this.row(personId)
    return {
      id: this.newId('item'), person_id: personId, slot, label,
      install_ref: installRef, durability: 100, equipped: 0,
    }
  }

  /** Wear every equipped item by 5 durability after one job. 一次工作后每件已装备物品磨损 5 点耐久。 */
  private async wearEquipped(personId: string): Promise<void> {
    const repo = this.source.manager.getRepository(EquipmentSchema)
    for (const row of await repo.findBy({ person_id: personId })) {
      if (Number(row.equipped) !== 1) continue
      const durability = Math.max(0, Number(row.durability) - 5)
      if (durability !== Number(row.durability)) await repo.save({ ...row, durability })
    }
  }

  /** Equip one owned item, persisting it when the slot is free and the asset is installed. 装备一件已拥有物品；槽位空闲且资产已安装时保存。 */
  async equipItem(personId: string, item: Equipment): Promise<CharacterState> {
    if (this.installs !== undefined && !this.installs.isInstalled(item.installRef)) {
      throw new Error(`cannot equip ${item.id}: not-installed`)
    }
    const state = await this.read(personId)
    const result = equip(state, item)
    if (result.refusal !== undefined) throw new Error(`cannot equip ${item.id}: ${result.refusal}`)
    const repo = this.source.manager.getRepository(EquipmentSchema)
    const existing = await repo.findOneBy({ id: item.id, person_id: personId })
    await repo.save(existing === undefined
      ? { id: item.id, person_id: personId, slot: item.slot, label: item.label, install_ref: item.installRef, durability: item.durability, equipped: 1 }
      : { ...existing, equipped: 1 })
    return await this.read(personId)
  }

  /** List every owned item, equipped or not. 列出全部已拥有物品（含未装备）。 */
  async ownedEquipment(personId: string): Promise<readonly Equipment[]> {
    const rows = await this.source.manager.getRepository(EquipmentSchema).findBy({ person_id: personId })
    return rows.map(toEquipment)
  }

  /** Maintain one item, charging its VC cost and persisting durability. 维护一件装备，扣 VC 成本并保存耐久。 */
  async maintainItem(personId: string, itemId: string, amount = 25, cost = 0, requestId?: string): Promise<CharacterState> {
    const state = await this.read(personId)
    const next = maintain(state, itemId, amount)
    const row = await this.source.manager.getRepository(EquipmentSchema).findOneBy({ id: itemId, person_id: personId })
    if (row === undefined) throw new Error(`no owned equipment ${itemId}`)
    const changed = next.equipment.find(item => item.id === itemId)
    if (changed === undefined) throw new Error(`equipment ${itemId} disappeared`)
    if (cost > 0) {
      await this.wallet.payOnce(
        personId, SYSTEM_ACCOUNTS.recycle, cost, `maintain:${requestId ?? this.newId('req')}`, itemId,
      )
    }
    await this.source.manager.getRepository(EquipmentSchema).save({ ...row, durability: changed.durability })
    return await this.read(personId)
  }

  /** Persist the character row plus every changed proficiency row. 保存角色行与所有变化的熟练度行。 */
  private async save(personId: string, state: CharacterState): Promise<CharacterState> {
    const row = await this.row(personId)
    await this.source.manager.transaction(async manager => {
      await manager.getRepository(CharacterSchema).save({
        ...row,
        energy: state.attributes.energy, focus: state.attributes.focus,
        credit: state.attributes.credit, mood: state.attributes.mood, update_time: this.now(),
      })
      for (const [profession, value] of Object.entries(state.proficiency)) {
        await manager.getRepository(ProficiencySchema).save({ person_id: personId, profession, value })
      }
      for (const skill of state.skills) {
        await manager.getRepository(SkillSchema).save({ person_id: personId, skill_id: skill.skillId, level: skill.level })
      }
      for (const [key, amount] of Object.entries(state.inventory)) {
        await manager.getRepository(InventorySchema).save({ person_id: personId, item_key: key, amount })
      }
    })
    return await this.read(personId)
  }

  /** Read the raw character row. 读原始角色行。 */
  private async row(personId: string): Promise<CharacterEntity> {
    const row = await this.source.manager.getRepository(CharacterSchema).findOneBy({ person_id: personId })
    if (row === undefined) throw new Error(`no character ${personId}`)
    return row
  }
}

/** Map one equipment row onto the domain shape. 把装备行映射为领域形状。 */
function toEquipment(row: EquipmentEntity): Equipment {
  return {
    id: row.id, slot: row.slot as EquipmentSlot, label: row.label,
    installRef: row.install_ref, durability: Number(row.durability),
  }
}

/** Map one quest row onto the public shape. 把委托行映射为公开形状。 */
function toQuest(row: QuestEntity): QuestRow {
  return {
    id: row.id, title: row.title, description: row.description, profession: row.profession,
    difficulty: Number(row.difficulty), energyCost: Number(row.energy_cost), minCredit: Number(row.min_credit),
    rewardVc: Number(row.reward_vc), acceptance: row.acceptance_json,
    status: row.status as QuestRow['status'], workspace: row.workspace, ownerPerson: row.owner_person,
  }
}

/** Build the work offer behind one quest. 由委托构造它背后的工作。 */
function offerOfQuest(row: QuestEntity): WorkOffer {
  return {
    id: `quest:${row.id}`, profession: row.profession as ProfessionId, difficulty: Number(row.difficulty),
    energyCost: Number(row.energy_cost), minCredit: Number(row.min_credit), rewardVc: Number(row.reward_vc),
  }
}

/** Total units in one character's inventory. 一个角色库存里的总件数。 */
function totalUnits(state: CharacterState): number {
  return Object.values(state.inventory).reduce((sum, amount) => sum + amount, 0)
}

/** Map one project row onto the public shape. 把项目行映射为公开形状。 */
function toProject(row: ProjectEntity): ProjectRow {
  return {
    id: row.id, owner: row.owner, title: row.title, kind: row.kind as ProjectRow['kind'],
    workspace: row.workspace, acceptance: row.acceptance_json, status: row.status as ProjectRow['status'],
  }
}
