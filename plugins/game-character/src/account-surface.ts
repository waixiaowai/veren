/**
 * Account surface: the reads and writes a player's own character drives — the public
 * people roster, the session view, quest release/take/cancel, character creation with
 * its one-time starter package, delivered works, projects and project cancellation.
 * Every function takes its dependencies explicitly; the service class only delegates,
 * so the business rules never depend on where they are hosted.
 *
 * 角色账户面：玩家自己角色驱动的读写——公开人物名册、会话视图、委托释放/接取/取消、含一次性起步包的角色
 * 创建、已交付作品、项目与项目取消。每个函数都显式接收依赖；服务类只做委托，因此业务规则不依赖被挂在何处。
 *
 * @module @veren/game-character/account-surface
 */

import type { CharacterView } from './state-actions.ts'
import type { EntityManager } from '@veren/orm'
import { SERVER_CATALOG } from './catalog.ts'
import {
  CharacterSchema, ProficiencySchema, ProjectSchema, QuestStateSchema, StarterGrantSchema, WorkSchema,
} from './entities.ts'
import { GameError, refuse } from './errors.ts'
import type { IdentityBook } from './identity.ts'
import type { Principal } from './principal.ts'
import type { CharacterReads } from './read-actions.ts'
import type { ProfessionRoster } from './roster.ts'
import { recordCancellationWithin, settledBusinessWithin } from './settlement.ts'
import { grantStarterPackage, stateWithin } from './state-actions.ts'
import type { AtomicWriter } from './tx.ts'

/** What one character creation needs. 一次角色创建所需的输入。 */
export interface CreateCharacterInput {
  readonly personId: string
  readonly profession: string
  readonly requestId: string
}

/**
 * The dependencies one character creation reads, lazily where the original service
 * was lazy: a recovery never touches the identity or the roster, so those two stay
 * behind getters and an uninitialised service behaves exactly as before.
 * 一次角色创建读取的依赖，在原服务惰性之处同样惰性：补完路径不碰身份与职业名单，因此这两项留在 getter 后，
 * 未初始化的服务行为与之前完全一致。
 */
export interface CreateCharacterDeps {
  readonly writer: AtomicWriter
  readonly identities: () => IdentityBook
  readonly roster: () => ProfessionRoster
  readonly reads: CharacterReads
}

/**
 * The public people roster: identities and professions only. A player picks work
 * partners from it instead of typing internal ids, and no private game state is
 * exposed here.
 * @param identities - the host identity reader.
 * @returns every person in service, with the professions the host grants them.
 */
export async function personsOf(identities: IdentityBook): Promise<readonly {
  readonly id: string; readonly name: string; readonly profession: string
  readonly professions: readonly string[]; readonly departed: boolean
}[]> {
  const rows = await identities.list()
  return rows.map(row => ({
    id: String(row.id), name: row.name, profession: row.primaryProfession,
    professions: row.professions, departed: row.departedAt !== undefined,
  })).sort((left, right) => left.name.localeCompare(right.name))
}

/**
 * What the browser tab is: the authenticated principal and, when it already has a
 * character, that character's state. The panel needs this instead of a manual
 * identity field, and it never invents an identity the host did not authenticate.
 * @param writer - the atomic writer over the character database.
 * @param reads - the character read side.
 * @param principal - the authenticated principal of the request.
 * @returns the principal facts plus the character row, or null when none exists.
 */
export async function sessionViewOf(writer: AtomicWriter, reads: CharacterReads, principal: Principal): Promise<{
  readonly principal: { readonly source: string; readonly personId: string; readonly canActForAny: boolean }
  readonly character: CharacterView | null
}> {
  const personId = principal.personId
  const row = personId === '' ? undefined : await writer.source.manager.getRepository(CharacterSchema).findOneBy({ person_id: personId })
  return {
    principal: { source: principal.source, personId, canActForAny: principal.canActForAny },
    character: row === undefined ? null : await reads.state(personId),
  }
}

/**
 * Release one taken quest back to the open state, used when dispatching its work
 * fails so a failed attempt does not lock a character out of the quest.
 * @param writer - the atomic writer over the character database.
 * @param actor - the character that took it.
 * @param questId - the quest to release.
 */
export async function releaseQuestWithin(writer: AtomicWriter, actor: string, questId: string): Promise<void> {
  const repo = writer.source.manager.getRepository(QuestStateSchema)
  const row = await repo.findOneBy({ person_id: actor, quest_id: questId })
  if (row === undefined || row.status !== 'taken') return
  await repo.save({ ...row, status: 'open', update_time: Date.now() })
}

/**
 * Create one character for one real agent-person and grant the one-time starter package;
 * a retry after the row committed but the package failed is completed by
 * {@link resumeCharacterWith}. The identity must exist and be in service, and its primary
 * profession must be a preset the host registers.
 * 为一个真实 agent-person 创建角色并发放一次性起步包；角色行已提交但起步包失败时由 {@link resumeCharacterWith}
 * 补完。身份必须存在且在岗，其主职业必须是宿主注册的 preset。
 * @param deps - the writer, lazy identity/roster readers and the read side.
 * @param input - who to create and for which request.
 * @returns the created character's state.
 */
export async function createCharacterWith(
  deps: CreateCharacterDeps, input: CreateCharacterInput,
): Promise<CharacterView> {
  const existing = await deps.writer.source.manager.getRepository(CharacterSchema).findOneBy({ person_id: input.personId })
  if (existing !== undefined) return await resumeCharacterWith(deps.writer, deps.reads, input)
  const facts = await deps.identities().read(input.personId)
  const profession = input.profession.trim() === '' ? facts.profession : input.profession.trim()
  await deps.roster().require(profession)
  if (profession !== facts.profession) await deps.identities().grantProfession(input.personId, profession)
  await deps.writer.source.manager.transaction(async manager => {
    const now = Date.now()
    await manager.getRepository(CharacterSchema).save({
      person_id: input.personId, name: facts.name, profession,
      energy: 80, focus: 500, credit: 100, mood: 60, create_time: now, update_time: now,
    })
    await manager.getRepository(ProficiencySchema).save({ person_id: input.personId, profession, value: 0 })
  })
  await grantStarterPackage(deps.writer, input.personId, `starter:${input.requestId}`)
  return await deps.reads.state(input.personId)
}

/**
 * Recover a creation attempt that committed the row but failed before the starter
 * package: the grant table is the authority, so a missing grant is granted once under its
 * primary key and a present grant means there is nothing to do.
 * 恢复"已提交角色行、但在起步包之前失败"的创建尝试：授予表是权威，缺授予行就在其主键保护下补发一次，
 * 已有授予行即无事可做；发放次数绝不由 requestId 决定。
 * @param writer - the atomic writer over the character database.
 * @param reads - the character read side.
 * @param input - the person to recover.
 * @returns the recovered character's state.
 */
export async function resumeCharacterWith(
  writer: AtomicWriter, reads: CharacterReads, input: CreateCharacterInput,
): Promise<CharacterView> {
  const granted = await writer.source.manager.getRepository(StarterGrantSchema).findOneBy({ person_id: input.personId })
  if (granted === undefined) {
    try {
      await grantStarterPackage(writer, input.personId, `starter:${input.personId}`)
    } catch (error) {
      if (!(error instanceof GameError) || error.code !== 'GAME_CONFLICT') throw error
    }
  }
  return await reads.state(input.personId)
}

/**
 * Take one quest as one character, refusing a quest another attempt already holds,
 * a profession mismatch and an exhausted attribute.
 * 以一个角色接取一份委托；拒绝已被其它尝试持有的委托、职业不匹配与属性不足。
 * @param writer - the atomic writer over the character database.
 * @param identities - the host identity reader.
 * @param actor - the character taking the quest.
 * @param questId - the quest to take.
 * @returns the new quest state row.
 */
export async function takeQuestWithin(
  writer: AtomicWriter, identities: IdentityBook, actor: string, questId: string,
): Promise<{ readonly personId: string; readonly questId: string; readonly status: 'taken' }> {
  const state = await stateWithin(writer.source.manager, actor, identities)
  const quest = SERVER_CATALOG.quests.find(item => item.id === questId)
  if (quest === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId}`, { questId })
  const current = await writer.source.manager.getRepository(QuestStateSchema).findOneBy({ person_id: actor, quest_id: questId })
  if (current !== undefined && current.status !== 'open') {
    throw refuse('GAME_CONFLICT', `quest ${questId} is already ${current.status} for ${actor}`, { questId, status: current.status })
  }
  if (quest.profession !== state.profession) {
    throw refuse('GAME_RULE_REFUSED', `cannot take ${questId}: profession-mismatch (${state.profession} != ${quest.profession})`)
  }
  if (state.attributes.energy < quest.energyCost) throw refuse('GAME_RULE_REFUSED', 'not-enough-energy')
  if (state.attributes.credit < quest.minCredit) throw refuse('GAME_RULE_REFUSED', 'credit-too-low')
  await writer.source.manager.getRepository(QuestStateSchema).save({
    person_id: actor, quest_id: questId, status: 'taken', update_time: Date.now(),
  })
  return { personId: actor, questId, status: 'taken' }
}

/** List one character's delivered works. 列一个角色的交付作品。 */
export async function worksOf(writer: AtomicWriter, owner: string) {
  const rows = await writer.source.manager.getRepository(WorkSchema).findBy({ owner })
  return rows.map(row => ({ id: row.id, goalId: row.goal_id, title: row.title, workspace: row.workspace, evidence: row.evidence_json }))
}

/** List one character's projects. 列一个角色的项目。 */
export async function projectsOf(writer: AtomicWriter, owner: string) {
  const rows = await writer.source.manager.getRepository(ProjectSchema).findBy({ owner })
  return rows.map(row => ({ id: row.id, title: row.title, kind: row.kind, workspace: row.workspace, status: row.status }))
}

/** What one cancellation command released. 一次取消命令释放了什么。 */
export interface CancellationOutcome {
  /** The business state after the call: a cancelled quest returns to `open`. 调用后的业务状态：被取消的委托回到 `open`。 */
  readonly status: string
  /** Whether this call really released the claim (false means it was already released). 本次调用是否真的释放了认领（false 表示此前已释放）。 */
  readonly cancelled: boolean
}

/**
 * Whether a refusal only means the business cannot be released right now — already
 * delivered, already terminal, or not owned by the actor. A goal stop treats those as
 * "leave the real delivery alone", never as a failure of the stop itself.
 * 该拒绝是否只表示业务当前不可释放——已交付、已终局或非属主。目标停止把它们当作"保留真实交付"，
 * 而不是停止本身失败。
 * @param error - the thrown value.
 * @returns true when the caller should keep the business unchanged.
 */
export function isCancellationSkip(error: unknown): boolean {
  return error instanceof GameError
    && ['GAME_CONFLICT', 'GAME_NOT_FOUND', 'GAME_NOT_OWNER', 'GAME_ALREADY_SETTLED'].includes(error.code)
}

/**
 * Cancel one taken quest back to `open` so the character may take it again; a quest with
 * a settlement fact is refused, because delivered work is never deleted.
 * 取消一份已接委托回到 `open` 以便再次接取；已有结算事实的委托被拒绝，已交付工作绝不删除。
 * @param writer - the atomic writer; @param actor - the character; @param questId - the quest.
 * @param reason - why the player cancelled; @param goalId - the goal it came from.
 * @returns the released status; a repeated cancel is a no-op.
 */
export async function cancelQuestWithin(
  writer: AtomicWriter, actor: string, questId: string, reason: string, goalId = '',
): Promise<CancellationOutcome> {
  const current = await writer.source.manager.getRepository(QuestStateSchema).findOneBy({ person_id: actor, quest_id: questId })
  if (current === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId} taken by ${actor}`, { questId, actor })
  if (current.status === 'open') return { status: 'open', cancelled: false }
  if (current.status !== 'taken') throw refuse('GAME_CONFLICT', `quest ${questId} is ${current.status} for ${actor}`, { questId })
  const result = await writer.run({
    businessKey: `cancel-quest:${questId}@${actor}:${String(current.update_time)}`,
    kind: 'cancel-quest', parts: [questId, actor, String(current.update_time)], scope: `person:${actor}`,
  }, async manager => await cancelQuestCore(manager, actor, questId, reason, goalId))
  return result.value
}

/** The transaction body of one quest cancellation. 一次委托取消的事务体。 */
async function cancelQuestCore(
  manager: EntityManager, actor: string, questId: string, reason: string, goalId: string,
): Promise<CancellationOutcome> {
  const repo = manager.getRepository(QuestStateSchema)
  const row = await repo.findOneBy({ person_id: actor, quest_id: questId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId} taken by ${actor}`, { questId, actor })
  if (row.status === 'open') return { status: 'open', cancelled: false }
  if (row.status !== 'taken') throw refuse('GAME_CONFLICT', `quest ${questId} is ${row.status} for ${actor}`, { questId })
  if (await settledBusinessWithin(manager, 'quest', `${questId}@${actor}`)) {
    throw refuse('GAME_CONFLICT', `quest ${questId} already has a delivery`, { questId, actor })
  }
  const update = await manager.update(QuestStateSchema, { person_id: actor, quest_id: questId, status: 'taken' }, {
    status: 'open', update_time: Date.now(),
  })
  if (update.affected !== 1) throw refuse('GAME_CONFLICT', `quest ${questId} changed by another writer`, { questId })
  await recordCancellationWithin(manager, { kind: 'quest', businessId: `${questId}@${actor}`, actor, reason, goalId })
  return { status: 'open', cancelled: true }
}

/**
 * Record a project cancellation without closing it: an open project stays open and the
 * fact only releases the claim; a project with a settlement fact is refused.
 * 记录项目取消但不关闭项目：开放项目保持开放、事实只释放认领；已有结算事实的项目被拒绝。
 * @param writer - the atomic writer; @param actor - the owner; @param projectId - the project.
 * @param reason - why the player cancelled; @param goalId - the goal it came from.
 * @returns the unchanged status; a repeated cancel replays.
 */
export async function cancelProjectWithin(
  writer: AtomicWriter, actor: string, projectId: string, reason: string, goalId = '',
): Promise<CancellationOutcome> {
  const result = await writer.run({
    businessKey: `cancel-project:${projectId}:${actor}`, kind: 'cancel-project', parts: [projectId, actor], scope: `person:${actor}`,
  }, async manager => await cancelProjectCore(manager, actor, projectId, reason, goalId))
  return result.value
}

/** The transaction body of one project cancellation. 一次项目取消的事务体。 */
async function cancelProjectCore(
  manager: EntityManager, actor: string, projectId: string, reason: string, goalId: string,
): Promise<CancellationOutcome> {
  const row = await manager.getRepository(ProjectSchema).findOneBy({ id: projectId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no project ${projectId}`, { projectId })
  if (row.owner !== actor) throw refuse('GAME_NOT_OWNER', `project ${projectId} belongs to ${row.owner}`, { projectId, actor })
  if (row.status !== 'open') throw refuse('GAME_CONFLICT', `project ${projectId} is ${row.status}`, { projectId })
  if (await settledBusinessWithin(manager, 'project', projectId)) {
    throw refuse('GAME_CONFLICT', `project ${projectId} already has a delivery`, { projectId })
  }
  await recordCancellationWithin(manager, { kind: 'project', businessId: projectId, actor, reason, goalId })
  return { status: row.status, cancelled: true }
}
