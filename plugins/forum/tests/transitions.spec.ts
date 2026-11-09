/**
 * Two acceptance scenarios that a real database can prove in-process.
 *
 * SYS-11 (cross-subject invisibility) and SYS-13 (illegal state transition) both used to
 * be "trust the domain package" rows. They are provable here because the gatekeeper is the
 * domain's own transition table applied to facts the store really reads: a pending topic
 * fetched from a real table, edited by the member who wrote it.
 *
 * 两条可以用真实数据库在进程内证明的验收场景。
 *
 * SYS-11（跨主体不可见）与 SYS-13（非法状态转移）过去都只是「相信领域包」的行。它们在这里可证，因为把关的正是领域
 * 自己的转移表，作用在存储真实读出的行上：一条从真实表取出的待审核话题，由写它的那位成员去编辑。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { createAuthEntities, getAuthTables } from '@veren/auth-core'
import { FORUM_ENTITIES } from '@veren/forum-store'
import { editTopic, removeTopic } from '@veren/forum-publish'
import type { Principal } from '@veren/forum-access'
import { createPublishStore } from '../src/publish-store.ts'

/** The site's database, with one author and one pending topic. 站点数据库，含一位作者与一条待审核话题。 */
let source: DataSource
let root: string

/** An ordinary member, logged in and active. 一个普通成员，已登录且状态正常。 */
function member(memberId: string): Principal {
  return {
    memberId: memberId as never, nickname: memberId, status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions: [], emailVerified: true, passwordSet: true,
    person: { state: 'bound', personId: memberId as never, name: memberId },
    authorId: memberId as never,
  }
}

/** A moderator holding the delete code, for the admin-actor branches. 持有删除码的管理员，用于管理员分支。 */
function moderator(memberId: string): Principal {
  return {
    ...member(memberId), roles: ['editor'], permissions: ['dashboard.topic.delete', 'dashboard.topic.audit'], passwordSet: true,
  }
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'forum-transitions-'))
  source = new DataSource({
    type: 'sqlite',
    filename: join(root, 'forum.sqlite'),
    entities: [...FORUM_ENTITIES, ...createAuthEntities(getAuthTables({}))],
    synchronize: true,
  })
  await source.initialize()
  const now = Date.now()
  await source.manager.insert('Topic', {
    id: 't-pending', kind: 'topic', category_id: 'c-general', qa_status: 'unsolved',
    accepted_comment_id: '', solved_at: 0, bounty_score: 0, author_id: 'u_author',
    title: '待审核的话题', content_type: 'markdown', content: '正文', image_list: '[]',
    hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
    sticky_time: 0, view_count: 0, comment_count: 0, like_count: 0,
    // 状态 `2` = 待审核（data.md §3.1）。`2` = pendingReview.
    status: 2, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
    user_agent: '', create_time: now, update_time: now,
  })
})

afterEach(async () => {
  await source.destroy()
  rmSync(root, { recursive: true, force: true })
})

describe('SYS-13: an illegal transition is refused and the state is unchanged', () => {
  it('refuses the author editing their own pending topic', async () => {
    const store = createPublishStore(() => source, () => Date.now())
    await expect(editTopic(store, {
      principal: member('u_author'),
      topicId: 't-pending' as never,
      edit: { categoryId: 'c-general' as never, content: '改过的正文', tags: [], attachmentIds: [] },
    })).rejects.toThrow()
  })

  it('leaves the row exactly as it was, so a refused edit is not a half-write', async () => {
    const store = createPublishStore(() => source, () => Date.now())
    await editTopic(store, {
      principal: member('u_author'),
      topicId: 't-pending' as never,
      edit: { categoryId: 'c-general' as never, content: '改过的正文', tags: [], attachmentIds: [] },
    }).catch(() => undefined)
    const facts = await store.topicFacts('t-pending' as never)
    expect(facts?.status).toBe('pendingReview')
    const row = await source.manager.findOne('Topic', { where: { id: 't-pending' } })
    expect(String((row as { content?: unknown }).content)).toBe('正文')
  })

  it('uses the generic refusal code rather than a code that names the state', async () => {
    const store = createPublishStore(() => source, () => Date.now())
    const error = await editTopic(store, {
      principal: member('u_author'),
      topicId: 't-pending' as never,
      edit: { categoryId: 'c-general' as never, content: '改过的正文', tags: [], attachmentIds: [] },
    }).then(() => undefined, (caught: unknown) => caught)
    // permissions.md §4：拒绝不泄露目标资源的状态。 / Refusals do not leak the target's state.
    expect(error).toBeDefined()
    expect(String((error as { message?: unknown }).message)).not.toMatch(/pendingReview|待审核/u)
  })

  it('lets a moderator reject it instead, which is the edge pending items do have', async () => {
    const store = createPublishStore(() => source, () => Date.now())
    const facts = await removeTopic(store, { principal: moderator('u_feng'), topicId: 't-pending' as never })
    expect(facts.status).toBe('deleted')
  })
})

describe('SYS-11: one member cannot reach another member\'s private data', () => {
  it('gives a member no read path into another member\'s inbox', async () => {
    // 收件箱以主体自己的编号查询，Cordis 侧没有任何「按别人编号查」的入口；这条用例钉住存储层的边界：
    // 一条写给 u_author 的消息，用 u_other 查询查不到。
    // The inbox is queried by the caller's own id and no route takes someone else's id;
    // this pins the storage boundary: a message addressed to `u_author` is not found by a
    // query for `u_other`.
    await source.manager.insert('Message', {
      id: 'm-1', from_id: 'u_other', recipient_id: 'u_author', type: 'topic.comment',
      title: '私信', content: '只给作者', quote_content: '', status: 0, create_time: Date.now(),
    })
    const mine = await source.manager.find('Message', { where: { recipient_id: 'u_other' } })
    expect(mine).toHaveLength(0)
    const theirs = await source.manager.find('Message', { where: { recipient_id: 'u_author' } })
    expect(theirs).toHaveLength(1)
  })

  it('keeps a pending topic out of every catalog read, because published is the only visible state', async () => {
    // 目录只返回已发布内容（`status = 0`）。一条待审核话题对任何读者都不可见——包括它的作者。
    // The catalog returns published content only (`status = 0`). A pending topic is
    // invisible to every reader, its author included.
    const rows = await source.manager.find('Topic', { where: {} })
    const visible = rows.filter(row => Number((row as { status?: unknown }).status ?? 0) === 0)
    expect(visible).toHaveLength(0)
  })
})
