/**
 * Studio licence sharing: a person who owns one exact plugin version may share it with a
 * studio they belong to, and every current member's runs then include that version with its
 * provenance. Sharing is idempotent per (studio, offer, version); revoking only flips the
 * status, so the history stays and a revoked combination is never reborn silently. The
 * effective list a member's runs see is the personal licences plus the active grants of the
 * studios they currently belong to — leaving or revoking removes it from the next run.
 *
 * 工作室授权共享：拥有某个精确插件版本的人可把它共享给自己所属的工作室，之后每位在岗成员的运行都带上该版本及其
 * 来源。共享按（工作室、商品、版本）幂等；撤销只翻转状态，因此历史保留，已撤销的组合不会悄悄复活。成员运行看到的
 * 生效清单 = 个人授权 + 当前所属工作室的 active 共享；离开或撤销会让它从下一次运行中消失。
 *
 * @module @veren/game-character/studio-licenses
 */

import { randomUUID } from 'node:crypto'
import { effectiveStudioGrants, type StudioLicenseGrant } from '@veren/game-domain'
import type { EntityManager } from '@veren/orm'
import {
  PluginLicenseSchema, StudioLicenseSchema, StudioMemberSchema,
  type PluginLicenseEntity, type StudioLicenseEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import { readOffer } from './plugin-drafts.ts'
import { isStudioOwnerIn, isStudioPartyIn, requireStudioIn } from './studio-membership.ts'
import type { AtomicWriter } from './tx.ts'

/** What one studio-licence command needs. 一次工作室授权命令所需的依赖。 */
export interface StudioLicenseDeps {
  readonly writer: AtomicWriter
  /** The clock, injectable for tests. 时钟，可注入以便测试。 */
  readonly now?: () => number
  /** The id factory, injectable for tests. 服务端 id 工厂，可注入以便测试。 */
  readonly newId?: (prefix: string) => string
}

/** One studio licence grant as callers read it. 调用方读到的一行工作室授权。 */
export interface StudioLicenseView {
  readonly id: string
  readonly studioId: string
  readonly offerName: string
  readonly version: string
  readonly sourceLicenseId: string
  readonly grantedBy: string
  readonly status: 'active' | 'revoked'
  readonly createTime: number
  readonly updateTime: number
}

/** One effective shared grant plus the personal licence it derives from. 一条生效共享及其来源个人授权。 */
export interface SharedGrantRow {
  readonly grant: StudioLicenseEntity
  readonly source: PluginLicenseEntity
}

/** Map one stored grant row onto its public view. 把一行已存授权映射为公开视图。 */
function toView(row: StudioLicenseEntity): StudioLicenseView {
  return {
    id: row.id, studioId: row.studio_id, offerName: row.offer_name, version: row.version,
    sourceLicenseId: row.source_license_id, grantedBy: row.granted_by,
    status: row.status === 'revoked' ? 'revoked' : 'active',
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/** The clock a command uses. 一条命令使用的时钟。 */
function clockOf(deps: StudioLicenseDeps): number {
  return deps.now?.() ?? Date.now()
}

/** The id factory a command uses. 一条命令使用的 id 工厂。 */
function newIdOf(deps: StudioLicenseDeps): (prefix: string) => string {
  return deps.newId ?? (prefix => `${prefix}_${randomUUID()}`)
}

/**
 * Share one owned exact version with one studio, idempotently.
 * 把一个自有精确版本幂等地共享给一个工作室。
 * @param deps - the writer, clock and id factory.
 * @param actor - the person sharing; must own the licence and belong to the studio.
 * @param studioId - the receiving studio.
 * @param offerName - the plugin offer.
 * @param version - the exact version shared.
 * @param requestId - the idempotency key; a replay returns the first outcome.
 * @returns the active grant, the same row when it already exists.
 */
export async function shareStudioLicense(
  deps: StudioLicenseDeps, actor: string, studioId: string, offerName: string, version: string, requestId: string,
): Promise<StudioLicenseView> {
  const offer = offerName.trim()
  const exact = version.trim()
  if (offer === '' || exact === '') throw refuse('GAME_INVALID_INPUT', 'a shared licence needs an offer and a version', { offer, version: exact })
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'studio-license-share', parts: [studioId, actor, offer, exact], scope: `person:${actor}`,
  }, async manager => await shareWithin(deps, manager, actor, studioId, offer, exact))
  return result.value
}

/** The transaction body of one share: rights, ownership, then the idempotent insert. 一次共享的事务体：权限、所有权，再幂等插入。 */
async function shareWithin(
  deps: StudioLicenseDeps, manager: EntityManager, actor: string, studioId: string, offer: string, version: string,
): Promise<StudioLicenseView> {
  await requireStudioIn(manager, studioId)
  if (!await isStudioPartyIn(manager, studioId, actor)) {
    throw refuse('GAME_FORBIDDEN', `${actor} is not a member of ${studioId}`, { studioId, actor })
  }
  const license = await manager.getRepository(PluginLicenseSchema).findOneBy({ person_id: actor, offer_name: offer, version })
  if (license === undefined) {
    throw refuse('GAME_NOT_OWNER', `${actor} owns no ${offer}@${version}`, { actor, offer, version })
  }
  const repo = manager.getRepository(StudioLicenseSchema)
  const existing = await repo.findOneBy({ studio_id: studioId, offer_name: offer, version })
  if (existing !== undefined) return existingGrant(existing)
  const now = clockOf(deps)
  const row: StudioLicenseEntity = {
    id: newIdOf(deps)('studio-license'), studio_id: studioId, offer_name: offer, version,
    source_license_id: license.id, granted_by: actor, status: 'active', create_time: now, update_time: now,
  }
  try {
    await repo.insert({ ...row })
  } catch (error) {
    const raced = await repo.findOneBy({ studio_id: studioId, offer_name: offer, version })
    if (raced !== undefined) return existingGrant(raced)
    throw error
  }
  return toView(row)
}

/** Answer one already-stored combination: an active grant is returned, a revoked one refuses. 回答一个已存组合：active 返回该行，revoked 拒绝。 */
function existingGrant(existing: StudioLicenseEntity): StudioLicenseView {
  if (existing.status !== 'active') {
    throw refuse('GAME_CONFLICT', `studio already revoked ${existing.offer_name}@${existing.version}; a revoked grant is history and needs a new version`, {
      grantId: existing.id, offer: existing.offer_name, version: existing.version,
    })
  }
  return toView(existing)
}

/**
 * Revoke one grant as its owner or the studio owner, idempotently; only the status changes.
 * 以授权所有者或工作室所有者幂等撤销一条共享；只改状态。
 * @param deps - the writer and clock.
 * @param actor - the acting person.
 * @param studioId - the studio holding the grant.
 * @param grantId - the `game_studio_license` row id.
 * @param requestId - the idempotency key; a replay returns the first outcome.
 * @returns the revoked grant, unchanged when it was already revoked.
 */
export async function revokeStudioLicense(
  deps: StudioLicenseDeps, actor: string, studioId: string, grantId: string, requestId: string,
): Promise<StudioLicenseView> {
  const result = await deps.writer.run({
    businessKey: requestId, kind: 'studio-license-revoke', parts: [studioId, grantId, actor], scope: `person:${actor}`,
  }, async manager => await revokeWithin(deps, manager, actor, studioId, grantId))
  return result.value
}

/** The transaction body of one revoke: rights, terminal status, conditional update. 一次撤销的事务体：权限、终态、条件更新。 */
async function revokeWithin(
  deps: StudioLicenseDeps, manager: EntityManager, actor: string, studioId: string, grantId: string,
): Promise<StudioLicenseView> {
  const repo = manager.getRepository(StudioLicenseSchema)
  const row = await repo.findOneBy({ id: grantId, studio_id: studioId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no licence grant ${grantId} in ${studioId}`, { grantId, studioId })
  if (row.granted_by !== actor && !await isStudioOwnerIn(manager, studioId, actor)) {
    throw refuse('GAME_NOT_OWNER', `${actor} may not revoke grant ${grantId}`, { grantId, actor })
  }
  if (row.status === 'revoked') return toView(row)
  const now = clockOf(deps)
  const updated = await manager.update(StudioLicenseSchema, { id: grantId, status: 'active' }, { status: 'revoked', update_time: now })
  if ((updated.affected ?? 0) !== 1) {
    const raced = await repo.findOneBy({ id: grantId, studio_id: studioId })
    if (raced !== undefined) return toView(raced)
  }
  return toView({ ...row, status: 'revoked', update_time: now })
}

/** List one studio's grants, newest first. 列出一个工作室的授权，新的在前。 */
export async function studioLicensesOf(deps: StudioLicenseDeps, studioId: string): Promise<readonly StudioLicenseView[]> {
  const rows = await deps.writer.source.manager.getRepository(StudioLicenseSchema).findBy({ studio_id: studioId })
  return rows.map(toView).sort((left, right) => right.createTime - left.createTime || left.id.localeCompare(right.id))
}

/**
 * The active shared grants one person may use, each with its source personal licence. The
 * membership set is read at call time, so leaving a studio removes its grants immediately;
 * historical run facts are not touched because nothing here writes them.
 * 某人可用的、仍生效的共享授权，每条带来源个人授权。成员关系在调用时读取，因此离开工作室立即移除其授权；
 * 这里不写任何运行事实，因此历史运行不变。
 * @param writer - the atomic writer over the character database.
 * @param personId - the person whose runs need the licences.
 * @returns the effective shared grants, in the domain's stable order.
 */
export async function sharedGrantsFor(writer: AtomicWriter, personId: string): Promise<readonly SharedGrantRow[]> {
  const manager = writer.source.manager
  const memberships = await manager.getRepository(StudioMemberSchema).findBy({ person_id: personId })
  const rows = await manager.getRepository(StudioLicenseSchema).findBy({ status: 'active' })
  const grants = rows.map(grantOf)
  const effective = effectiveStudioGrants(
    personId, memberships.map(member => ({ studioId: member.studio_id, personId: member.person_id })), grants,
  )
  const result: SharedGrantRow[] = []
  for (const entry of effective) {
    const grant = rows.find(row => row.id === entry.sharedFrom.grantId)
    const source = await manager.getRepository(PluginLicenseSchema).findOneBy({ id: entry.sharedFrom.sourceLicenseId })
    if (grant === undefined || source === undefined) continue
    if (!await offerStillShares(manager, entry.offerName)) continue
    result.push({ grant, source })
  }
  return result
}

/** Map one stored grant row onto the domain grant shape the effective rule reads. 把已存授权行映射为生效规则读取的领域形状。 */
function grantOf(row: StudioLicenseEntity): StudioLicenseGrant {
  return {
    id: row.id, studioId: row.studio_id, offerName: row.offer_name, version: row.version,
    sourceLicenseId: row.source_license_id, grantedBy: row.granted_by,
    status: row.status === 'revoked' ? 'revoked' : 'active',
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/** Whether one offer may still feed a new run; a suspended offer is isolated like a personal licence. 商品是否仍可进入新运行；已隔离商品与个人授权一样不参与。 */
async function offerStillShares(manager: EntityManager, offerName: string): Promise<boolean> {
  const offer = await readOffer(manager, offerName)
  return offer === undefined || offer.status !== 'suspended'
}
