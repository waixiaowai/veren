/**
 * The member profile store: the forum-side record that augments an auth-core user.
 *
 * Split from `auth-gateway.ts` because profiles are the forum's own rows while sessions and
 * users belong to auth-core — one module bridges ownership, the other owns a table.
 *
 * 成员资料存储：补充在 auth-core 用户之上的论坛侧记录。
 *
 * 从 `auth-gateway.ts` 拆出，因为资料是论坛自己的行，而会话与用户属于 auth-core——一个模块跨越归属，另一个拥有表。
 *
 * @module @veren/forum/profile-store
 */

import type { EntityManager } from '@veren/orm'
import type { MemberProfileStore } from '@veren/forum-account'
import type { MemberId, MemberRecord } from '@veren/forum-domain'
/**
 * Build the profile store the account adapter writes through.
 *
 * A profile is created on first sight with an observation window, which is account.md's
 * rule: a brand-new member is observed rather than trusted.
 * 构建账户适配层写入的资料存储。资料在首次出现时创建并带观察期，这是 account.md 的规则：全新成员被观察而不是被信任。
 * @param source - the entity manager source.
 * @param now - the clock.
 * @returns the store.
 */
export function createProfileStore(source: () => EntityManager | undefined, now: () => number): MemberProfileStore {
  return {
    find: async (memberId: MemberId) => await readProfile(source, String(memberId)),
    insert: async profile => await insertProfile(source, profile, now()),
    update: async (memberId: MemberId, patch: Partial<MemberRecord>) => {
      const manager = source()
      if (manager === undefined) throw new Error('forum: the database is not open')
      await manager.update('Member', { id: String(memberId) }, { ...profilePatchOf(patch), update_time: now() })
      const updated = await readProfile(source, String(memberId))
      if (updated === undefined) throw new Error(`forum: member ${String(memberId)} vanished during an update`)
      return updated
    },
    findByNickname: async (nickname: string) => await findProfileByNickname(source, nickname),
  }
}

/**
 * Translate a `MemberRecord` patch into storage column names.
 *
 * The record is the design's vocabulary (`emailVerified`, `homePage`); the table is
 * data.md's (`email_verified`, `home_page`). One translation point keeps every caller
 * speaking the record's names.
 * 把 `MemberRecord` 补丁翻译成存储列名。记录是设计的词汇（`emailVerified`、`homePage`），表是 data.md 的
 * （`email_verified`、`home_page`）。一个翻译点让每个调用方都说记录的名字。
 * @param patch - the proposed change.
 * @returns the storage columns.
 */
function profilePatchOf(patch: Partial<MemberRecord>): Record<string, unknown> {
  const columns: Record<string, unknown> = {}
  const assign = (key: keyof MemberRecord, column: string): void => {
    if (patch[key] !== undefined) columns[column] = patch[key]
  }
  assign('nickname', 'nickname')
  assign('username', 'username')
  assign('email', 'email')
  assign('phone', 'phone')
  assign('emailVerified', 'email_verified')
  assign('avatar', 'avatar')
  assign('gender', 'gender')
  assign('birthday', 'birthday')
  assign('backgroundImage', 'background_image')
  assign('homePage', 'home_page')
  assign('description', 'description')
  assign('score', 'score')
  assign('exp', 'exp')
  assign('level', 'level')
  return columns
}

/**
 * Read one member profile.
 * @param source - the entity manager source.
 * @param memberId - the member.
 * @returns the profile, or `undefined`.
 */
async function readProfile(source: () => EntityManager | undefined, memberId: string): Promise<MemberRecord | undefined> {
  const manager = source()
  if (manager === undefined) return undefined
  const row = await manager.findOne('Member', { where: { id: memberId } as never })
  return row === null || row === undefined ? undefined : memberRecordOf(row as Record<string, unknown>)
}

/**
 * Find a profile by its display name.
 * @param source - the entity manager source.
 * @param nickname - the display name.
 * @returns the profile, or `undefined`.
 */
async function findProfileByNickname(
  source: () => EntityManager | undefined,
  nickname: string,
): Promise<MemberRecord | undefined> {
  const manager = source()
  if (manager === undefined) return undefined
  const row = await manager.findOne('Member', { where: { nickname } as never })
  return row === null || row === undefined ? undefined : memberRecordOf(row as Record<string, unknown>)
}

/**
 * Project a member row onto the design's record.
 * @param stored - the stored row.
 * @returns the record.
 */
function memberRecordOf(stored: Record<string, unknown>): MemberRecord {
  const text = (key: string): string | undefined => {
    const value = stored[key]
    return typeof value === 'string' && value !== '' ? value : undefined
  }
  return {
    id: String(stored.id) as MemberId,
    username: text('username'),
    email: text('email'),
    phone: text('phone'),
    emailVerified: Boolean(stored.email_verified),
    nickname: String(stored.nickname ?? ''),
    avatar: text('avatar'),
    backgroundImage: text('background_image'),
    homePage: text('home_page'),
    description: text('description'),
    score: Number(stored.score ?? 0),
    exp: Number(stored.exp ?? 0),
    level: Number(stored.level ?? 1),
    status: Number(stored.status ?? 0) === 0 ? 'active' as const : 'disabled' as const,
    topicCount: Number(stored.topic_count ?? 0),
    commentCount: Number(stored.comment_count ?? 0),
    followCount: Number(stored.follow_count ?? 0),
    fansCount: Number(stored.fans_count ?? 0),
    // 角色码由 `roleSeam.grants` 单独提供；记录里的这份是读快照，读路径自己填。
    // Role codes come from `roleSeam.grants`; the copy on the record is a read snapshot
    // that the read path fills in.
    roles: [],
    forbiddenUntil: Number(stored.forbidden_until ?? 0),
    createTime: Number(stored.create_time ?? 0),
  }
}

/**
 * Insert the forum-side profile for a member auth-core already knows.
 * @param source - the entity manager source.
 * @param profile - the record to write.
 * @param at - the instant.
 * @returns the created record.
 */
async function insertProfile(
  source: () => EntityManager | undefined,
  profile: MemberRecord,
  at: number,
): Promise<MemberRecord> {
  const manager = source()
  if (manager === undefined) throw new Error('forum: the database is not open')
  await manager.insert('Member', {
    id: String(profile.id),
    ...profilePatchOf(profile),
    topic_count: 0, comment_count: 0, follow_count: 0, fans_count: 0,
    status: 0, forbidden_until: 0, create_time: at, update_time: at,
  })
  const created = await readProfile(source, String(profile.id))
  if (created === undefined) throw new Error(`forum: member ${String(profile.id)} vanished during an insert`)
  return created
}
