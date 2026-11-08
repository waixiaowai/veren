/**
 * Character state and the surviving economic actions: the public state read, the domain
 * state a settlement needs, attribute/proficiency persistence, the treasury seed and the
 * one-time starter package. The equipment, inventory, learning and crafting paths were
 * removed in Phase C2; their tables stay in existing databases as read-only history.
 *
 * 角色状态与幸存的行动：公开状态读取、结算所需的领域状态、属性/熟练度持久化、金库注资与一次性起步包。
 * 装备、库存、学习与制作路径已在 Phase C2 移除；其表作为只读历史留在既有数据库中。
 *
 * @module @veren/game-character/state-actions
 */

import type { EntityManager } from '@veren/orm'
import type { CharacterState, PersonId, ProfessionId } from '@veren/game-domain'
import { fingerprintOf } from '@veren/game-domain'
import type { IdentityBook, IdentityFacts } from './identity.ts'
import { CharacterSchema, ProficiencySchema, StarterGrantSchema } from './entities.ts'
import { SERVER_CATALOG } from './catalog.ts'
import { refuse } from './errors.ts'
import { proficiencyOf } from './settlement.ts'
import type { AtomicWriter } from './tx.ts'

/** The attributes every character carries. 每个角色携带的属性。 */
export interface CharacterAttributes {
  readonly energy: number
  readonly focus: number
  readonly credit: number
  readonly mood: number
}

/**
 * The public character state. It is deliberately narrower than the domain's `CharacterState`:
 * equipment, inventory and old learned skills were retired with the equipment economy, and the
 * agent's tools/skills are now read from its plugin licenses rather than from the character row.
 * 公开角色状态。它刻意窄于领域 `CharacterState`：装备、库存与旧学习技能已随装备经济退役，agent 的工具/技能
 * 现在从插件授权读取，而不是从角色行读取。
 */
export interface CharacterView {
  readonly personId: PersonId
  readonly names: string
  readonly profession: ProfessionId
  readonly attributes: CharacterAttributes
  readonly proficiency: Readonly<Record<string, number>>
}

/**
 * The character's working profession: its own row, not the person's primary preset. A
 * person may hold several professions and play a character in one of them; the host
 * stays the authority for the name and for which professions are allowed, so a row
 * naming a profession the person does not hold is a data fault.
 * 角色的在岗职业来自角色行自身，而不是这个人的主 preset。一个人可持多种职业并以其中之一扮演角色；名字与
 * "允许哪些职业"仍由宿主裁定，因此角色行写着此人不持有的职业属于数据故障。
 * @param row - the character row.
 * @param facts - the host identity facts, when the caller supplies them.
 * @returns the profession the character works as.
 */
function workingProfession(
  row: { readonly person_id: string; readonly profession: string }, facts?: IdentityFacts,
): ProfessionId {
  const profession = row.profession as ProfessionId
  if (facts !== undefined && !facts.professions.includes(profession)) {
    throw refuse('GAME_RULE_REFUSED', `character ${row.person_id} works as ${profession}, which the person does not hold`, {
      personId: row.person_id, profession,
    })
  }
  return profession
}

/**
 * Read one character's public state inside a transaction. It reads only the character and
 * proficiency rows: no equipment, inventory or old skill table is touched any more.
 * 在事务内读取一个角色的公开状态。它只读角色行与熟练度行：不再触碰装备、库存或旧技能表。
 * @param manager - the transaction/manager.
 * @param personId - the character.
 * @param identity - the host identity book, when the caller has one.
 * @returns the public character state.
 */
export async function stateWithin(
  manager: EntityManager, personId: string, identity?: IdentityBook,
): Promise<CharacterView> {
  const row = await manager.getRepository(CharacterSchema).findOneBy({ person_id: personId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no character ${personId}`, { personId })
  const facts = identity === undefined ? undefined : await identity.read(personId, true)
  return {
    personId: row.person_id as PersonId, names: facts?.name ?? row.person_id,
    profession: workingProfession(row, facts),
    attributes: {
      energy: Number(row.energy), focus: Number(row.focus), credit: Number(row.credit), mood: Number(row.mood),
    },
    proficiency: await proficiencyOf(manager, personId),
  }
}

/**
 * Build the domain state one settlement or rest needs. Learned skills are empty by
 * construction: a skill's method and effects come from its licensed plugin version, not
 * from a character row, so no table is read to fill them. The equipment and inventory
 * sections the domain used to declare were removed in Phase C3 together with the
 * equipment economy, so this shape is now exactly the domain's `CharacterState`.
 * 构造一次结算或休息所需的领域状态。学习技能按构造即为空：技能的方法与效果来自其已授权的插件版本，而不是角色行，
 * 因此不读任何表去填充。领域曾声明的装备与库存部分已随装备经济在 Phase C3 移除，因此该形状现在恰好是 domain 的
 * `CharacterState`。
 * @param manager - the transaction/manager.
 * @param personId - the character.
 * @param identity - the host identity book, when the caller has one.
 * @returns the domain character state.
 */
export async function workStateWithin(
  manager: EntityManager, personId: string, identity?: IdentityBook,
): Promise<CharacterState> {
  const view = await stateWithin(manager, personId, identity)
  return { ...view, skills: [] }
}

/**
 * Persist attributes and every changed proficiency row. Inventory and learned-skill writes
 * were removed with the equipment economy, so this writes exactly the two live tables.
 * 持久化属性与每个变化的熟练度行。库存与学习技能写入已随装备经济移除，因此这里只写两张活表。
 * @param manager - the transaction/manager.
 * @param state - the domain state carrying the new attributes and proficiency.
 */
export async function saveStateWithin(manager: EntityManager, state: CharacterState): Promise<void> {
  const repo = manager.getRepository(CharacterSchema)
  const row = await repo.findOneBy({ person_id: state.personId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no character ${state.personId}`)
  await repo.save({
    ...row, profession: state.profession, energy: state.attributes.energy, focus: state.attributes.focus,
    credit: state.attributes.credit, mood: state.attributes.mood, update_time: Date.now(),
  })
  for (const [profession, value] of Object.entries(state.proficiency)) {
    await manager.getRepository(ProficiencySchema).save({ person_id: state.personId, profession, value })
  }
}

/** 金库初始可支付入门委托的 VC。The treasury starts with this much VC available to pay starter quests. */
export const TREASURY_SEED = 10_000

/**
 * 幂等地为奖励池注资一次：金库是奖励来源，没有它奖励支付会因余额不足失败。
 * Fund the reward pool once, idempotently: the treasury is where rewards come from,
 * and without it a reward payment fails for insufficient funds.
 * @param writer - the atomic writer over the character wallet.
 */
export async function fundTreasury(writer: AtomicWriter): Promise<void> {
  await writer.wallet.issue('system:treasury', TREASURY_SEED, 'treasury:initial', 'treasury')
}

/**
 * 给全新角色发放一次性起步包（Phase C2 起只发 VC；起步材料是历史配置，不再读取）。唯一性由数据库主键
 * `game_starter_grants.person_id` 表达：换 requestId 重放不会铸造第二份，并发双发时输掉插入的一方整笔事务回滚。
 * Grant the one-time starter package to a brand-new character. It is VC only since Phase C2:
 * the starter materials are historical configuration and are never read. Uniqueness is a
 * database fact (`game_starter_grants.person_id`): replaying with another request id mints
 * nothing, and a concurrent double grant loses the insert and rolls its payment back.
 * @param writer - the atomic writer.
 * @param personId - the character receiving the package.
 * @param requestId - the idempotency key.
 * @returns the character state after the grant.
 */
export async function grantStarterPackage(writer: AtomicWriter, personId: string, requestId: string): Promise<CharacterView> {
  await fundTreasury(writer)
  const result = await writer.run({
    businessKey: requestId, kind: 'starter', parts: [personId], scope: `person:${personId}`,
  }, async manager => {
    const grants = manager.getRepository(StarterGrantSchema)
    if (await grants.findOneBy({ person_id: personId }) !== undefined) {
      throw refuse('GAME_CONFLICT', `starter package already granted to ${personId}`, { personId })
    }
    try {
      await grants.save({ person_id: personId, create_time: writer.now() })
    } catch (error) {
      if (error instanceof Error && /UNIQUE|PRIMARY KEY|constraint/i.test(error.message)) {
        throw refuse('GAME_CONFLICT', `starter package already granted to ${personId}`, { personId })
      }
      throw error
    }
    await writer.payWithin(manager, 'system:issuance', personId, SERVER_CATALOG.starterVc, `starter:${personId}:${requestId}`, personId)
    return await stateWithin(manager, personId, writer.identity)
  })
  return result.value
}

/** 角色行与规则的指纹，用于发现漂移。The fingerprint of one character row plus its rules, used to detect drift. */
export function stateFingerprint(state: CharacterView): string {
  return fingerprintOf([
    state.personId, state.profession, String(state.attributes.energy), String(state.attributes.focus),
    String(state.attributes.credit), String(state.attributes.mood),
  ])
}
