/**
 * Studio membership commands: a member leaves by their own act, and the studio owner may
 * remove somebody else. Both are idempotent and journaled, so a retried request neither
 * fails on an already-left member nor removes a member twice. The studio owner cannot leave:
 * an owner-less studio would strand every shared licence and escrowed contract it holds.
 *
 * 工作室成员命令：成员可自行离开，工作室所有者可移除他人。两者都幂等并记入 journal，因此重试既不会因"已离开"
 * 失败，也不会重复移除。所有者不能离开：没有所有者的工作室会让它持有的共享授权与托管合同全部悬空。
 *
 * @module @veren/game-character/studio-membership
 */

import type { EntityManager } from '@veren/orm'
import { StudioMemberSchema, StudioSchema, type StudioEntity, type StudioMemberEntity } from './entities.ts'
import { refuse } from './errors.ts'
import type { AtomicWriter } from './tx.ts'

/** What one membership command needs. 一次成员命令所需的依赖。 */
export interface StudioMembershipDeps {
  readonly writer: AtomicWriter
  /** The clock, injectable for tests. 时钟，可注入以便测试。 */
  readonly now?: () => number
}

/** Read the studio row, refusing an unknown studio. 读工作室行；未知工作室即拒绝。 */
export async function requireStudioIn(manager: EntityManager, studioId: string): Promise<StudioEntity> {
  const row = await manager.getRepository(StudioSchema).findOneBy({ id: studioId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no studio ${studioId}`, { studioId })
  return row
}

/** Read one membership row, or undefined when the person does not belong. 读一行成员关系；此人不属于时为空。 */
export async function memberIn(manager: EntityManager, studioId: string, personId: string): Promise<StudioMemberEntity | undefined> {
  return await manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: personId })
}

/** Whether one person currently belongs to one studio. 某人当前是否属于某工作室。 */
export async function isStudioMemberIn(manager: EntityManager, studioId: string, personId: string): Promise<boolean> {
  return await memberIn(manager, studioId, personId) !== undefined
}

/** Whether one person owns one studio. 某人是否拥有某工作室。 */
export async function isStudioOwnerIn(manager: EntityManager, studioId: string, personId: string): Promise<boolean> {
  const studio = await requireStudioIn(manager, studioId)
  return studio.owner_person === personId
}

/** Whether one person may act as a studio party: any member or the owner. 某人是否可作工作室参与方：任意成员或所有者。 */
export async function isStudioPartyIn(manager: EntityManager, studioId: string, personId: string): Promise<boolean> {
  return await isStudioMemberIn(manager, studioId, personId) || await isStudioOwnerIn(manager, studioId, personId)
}

/**
 * Leave one studio as the member themself, idempotently.
 * 以成员本人身份幂等离开一个工作室。
 * @param deps - the writer and clock.
 * @param studioId - the studio to leave.
 * @param personId - the acting member.
 * @param requestId - the idempotency key; a replay returns the first outcome.
 * @returns whether a membership row was actually removed.
 */
export async function leaveStudio(
  deps: StudioMembershipDeps, studioId: string, personId: string, requestId: string,
): Promise<{ readonly left: boolean }> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'studio-leave', parts: [studioId, personId], scope: `person:${personId}`,
  }, async manager => {
    if (await isStudioOwnerIn(manager, studioId, personId)) {
      throw refuse('GAME_CONFLICT', `studio owner ${personId} cannot leave; transfer or close the studio first`, { studioId })
    }
    const deleted = await manager.delete(StudioMemberSchema, { studio_id: studioId, person_id: personId })
    return { left: (deleted.affected ?? 0) > 0 }
  })
  return result.value
}

/**
 * Remove one member as the studio owner, idempotently.
 * 以工作室所有者身份幂等移除一名成员。
 * @param deps - the writer and clock.
 * @param studioId - the studio the member belongs to.
 * @param actor - the acting owner.
 * @param personId - the member to remove.
 * @param requestId - the idempotency key; a replay returns the first outcome.
 * @returns whether a membership row was actually removed.
 */
export async function removeStudioMember(
  deps: StudioMembershipDeps, studioId: string, actor: string, personId: string, requestId: string,
): Promise<{ readonly removed: boolean }> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'studio-member-remove', parts: [studioId, actor, personId], scope: `person:${actor}`,
  }, async manager => {
    await requireStudioIn(manager, studioId)
    if (!await isStudioOwnerIn(manager, studioId, actor)) {
      throw refuse('GAME_FORBIDDEN', `${actor} does not own ${studioId}`, { studioId, actor })
    }
    if (personId === actor) throw refuse('GAME_INVALID_INPUT', 'the owner removes other members; it cannot remove itself', { personId })
    const deleted = await manager.delete(StudioMemberSchema, { studio_id: studioId, person_id: personId })
    return { removed: (deleted.affected ?? 0) > 0 }
  })
  return result.value
}
