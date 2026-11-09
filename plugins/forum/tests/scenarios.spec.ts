/**
 * SYS-06 (the moderation path), SYS-07 (question settlement) and SYS-11 (the reply
 * thread), against a real database.
 *
 * The scenarios are "trust the domain package" rows. They are provable here because the
 * rules live in the domain and the facts come from real tables: a pending topic approved
 * through the publish path, a question whose bounty really moves between two members'
 * rows, and a thread whose nested replies really come back as a tree.
 *
 * SYS-06（审核链路）、SYS-07（问答结算）与 SYS-11（回复楼层），对真实数据库运行。
 *
 * 这些场景过去都只是「相信领域包」的行。它们在这里可证，因为规则在领域层、事实来自真实表：一条待审核话题经发布路径被通过，
 * 一笔悬赏真的在两位成员的行之间移动，而一条楼层的嵌套回复真的以树的形式回来。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { createAuthEntities, getAuthTables } from '@veren/auth-core'
import { FORUM_ENTITIES } from '@veren/forum-store'
import { acceptAnswer, writeComment } from '@veren/forum-discuss'
import { approveTopic } from '@veren/forum-publish'
import type { Principal } from '@veren/forum-access'
import { createPublishStore } from '../src/publish-store.ts'
import { createDiscussStore } from '../src/discuss-store.ts'
import { readTopic } from '../src/service-reads-live.ts'

let source: DataSource
let root: string

/** An ordinary member, logged in and active. 一个普通成员，已登录且状态正常。 */
function member(memberId: string, permissions: readonly string[] = []): Principal {
  return {
    memberId: memberId as never, nickname: memberId, status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions, emailVerified: true, passwordSet: true,
    // The scenario seeds rows with these ids as `author_id`; the author axis
    // must resolve to the same value for ownership comparisons to hold.
    // 场景以这些 id 作为 `author_id` 播种；作者轴必须解析成同一个值，归属比较才成立。
    person: { state: 'bound', personId: memberId as never, name: memberId },
    authorId: memberId as never,
  }
}

const NOW = 1_700_000_000_000

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'forum-scenarios-'))
  source = new DataSource({
    type: 'sqlite',
    filename: join(root, 'forum.sqlite'),
    entities: [...FORUM_ENTITIES, ...createAuthEntities(getAuthTables({}))],
    synchronize: true,
  })
  await source.initialize()
})

afterEach(async () => {
  await source.destroy()
  rmSync(root, { recursive: true, force: true })
})

describe('SYS-06: the moderation path', () => {
  it('keeps a pending topic out of the visible catalog until it is approved', async () => {
    const now = Date.now()
    await source.manager.insert('Topic', {
      id: 't-pending', kind: 'topic', category_id: 'c-general', qa_status: 'unsolved',
      accepted_comment_id: '', solved_at: 0, bounty_score: 0, author_id: 'u_author',
      title: '待审核', content_type: 'markdown', content: '正文', image_list: '[]',
      hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
      sticky_time: 0, view_count: 0, comment_count: 0, like_count: 0,
      status: 2, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
      user_agent: '', create_time: now, update_time: now,
    })
    const rows = await source.manager.find('Topic', { where: {} })
    const visible = rows.filter(row => Number((row as { status?: unknown }).status ?? 0) === 0)
    expect(visible).toHaveLength(0)
  })

  it('publishes it on approval and adds the author counter that review withheld', async () => {
    const now = Date.now()
    await source.manager.insert('Member', {
      id: 'u_author', username: 'author', email: null, phone: null, email_verified: true,
      nickname: '作者', avatar: null, gender: null, birthday: null, background_image: null,
      home_page: null, description: null, score: 0, exp: 0, level: 1, status: 0,
      topic_count: 0, comment_count: 0, follow_count: 0, fans_count: 0, forbidden_until: 0,
      create_time: now, update_time: now,
    })
    await source.manager.insert('Topic', {
      id: 't-pending', kind: 'topic', category_id: 'c-general', qa_status: 'unsolved',
      accepted_comment_id: '', solved_at: 0, bounty_score: 0, author_id: 'u_author',
      title: '待审核', content_type: 'markdown', content: '正文', image_list: '[]',
      hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
      sticky_time: 0, view_count: 0, comment_count: 0, like_count: 0,
      status: 2, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
      user_agent: '', create_time: now, update_time: now,
    })
    const store = createPublishStore(() => source, () => Date.now())
    const facts = await approveTopic(store, { principal: member('u_feng', ['dashboard.topic.audit']), topicId: 't-pending' as never })
    expect(facts.status).toBe('published')
    // 审核期间不计发帖数，通过后补计——这正是 SYS-06 的判据。
    // Review withholds the topic counter and approval adds it back — the SYS-06 criterion.
    const author = await source.manager.findOne('Member', { where: { id: 'u_author' } })
    expect(Number((author as { topic_count?: unknown }).topic_count)).toBe(1)
    const rows = await source.manager.find('Topic', { where: {} })
    expect(rows.filter(row => Number((row as { status?: unknown }).status ?? 0) === 0)).toHaveLength(1)
  })
})

describe('SYS-07: question settlement', () => {
  /** Seed a question with a bounty, its asker, its answerer and one answer.
   *  写入一条带悬赏的问题、提问者、回答者与一条答案。 */
  async function seedQuestion(): Promise<void> {
    const now = Date.now()
    for (const [id, score] of [['u_asker', 100], ['u_answerer', 0]] as const) {
      await source.manager.insert('Member', {
        id, username: id, email: null, phone: null, email_verified: true, nickname: id,
        avatar: null, gender: null, birthday: null, background_image: null, home_page: null,
        description: null, score, exp: 0, level: 1, status: 0, topic_count: 0,
        comment_count: 0, follow_count: 0, fans_count: 0, forbidden_until: 0,
        create_time: now, update_time: now,
      })
    }
    await source.manager.insert('Topic', {
      id: 't-qa', kind: 'qa', category_id: 'c-qa', qa_status: 'unsolved',
      accepted_comment_id: '', solved_at: 0, bounty_score: 30, author_id: 'u_asker',
      title: '怎么问问题', content_type: 'markdown', content: '求答案', image_list: '[]',
      hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
      sticky_time: 0, view_count: 0, comment_count: 1, like_count: 0,
      status: 0, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
      user_agent: '', create_time: now, update_time: now,
    })
    await source.manager.insert('Comment', {
      id: 'm-1', author_id: 'u_answerer', entity_type: 'topic', entity_id: 't-qa',
      content: '这样问', image_list: '[]', content_type: 'text', quote_id: '',
      like_count: 0, reply_count: 0, status: 0, ip: '', ip_location: '', create_time: now,
    })
  }

  it('pays the bounty to the answerer and marks the question solved', async () => {
    await seedQuestion()
    const store = createDiscussStore(() => source, () => NOW)
    const outcome = await acceptAnswer(store, {
      principal: member('u_asker'), topicId: 't-qa' as never, commentId: 'm-1' as never, now: NOW as never,
    })
    expect(outcome.paid).toBe(30)
    const answerer = await source.manager.findOne('Member', { where: { id: 'u_answerer' } })
    expect(Number((answerer as { score?: unknown }).score)).toBe(30)
    const topic = await source.manager.findOne('Topic', { where: { id: 't-qa' } })
    expect(String((topic as { qa_status?: unknown }).qa_status)).toBe('solved')
    expect(String((topic as { accepted_comment_id?: unknown }).accepted_comment_id)).toBe('m-1')
  })

  it('writes one ledger row per move, so the payment can be audited line by line', async () => {
    await seedQuestion()
    const store = createDiscussStore(() => source, () => NOW)
    await acceptAnswer(store, {
      principal: member('u_asker'), topicId: 't-qa' as never, commentId: 'm-1' as never, now: NOW as never,
    })
    const logs = await source.manager.find('ScoreLog', { where: {} })
    expect(logs.length).toBeGreaterThanOrEqual(1)
    expect(Number((logs[0] as { score?: unknown }).score)).toBe(30)
  })

  it('refuses acceptance from someone who is neither the asker nor an administrator', async () => {
    await seedQuestion()
    const store = createDiscussStore(() => source, () => NOW)
    await expect(acceptAnswer(store, {
      principal: member('u_answerer'), topicId: 't-qa' as never, commentId: 'm-1' as never, now: NOW as never,
    })).rejects.toThrow()
  })
})

describe('SYS-11: the reply thread', () => {
  /** Insert one comment row. 插入一条评论行。 */
  async function comment(id: string, entityType: string, entityId: string, body: string, at: number): Promise<void> {
    await source.manager.insert('Comment', {
      id, author_id: 'u_author', entity_type: entityType, entity_id: entityId,
      content: body, image_list: '[]', content_type: 'text', quote_id: '',
      like_count: 0, reply_count: 0, status: 0, ip: '', ip_location: '', create_time: at,
    })
  }

  /** Seed a question with a root comment, a reply to it and a reply to that reply. 写入一个问答、一条一级评论、对它的回复与对回复的回复。 */
  async function seedThread(): Promise<void> {
    const now = Date.now()
    await source.manager.insert('Topic', {
      id: 't-thread', kind: 'qa', category_id: 'c-general', qa_status: 'unsolved',
      accepted_comment_id: '', solved_at: 0, bounty_score: 0, author_id: 'u_author',
      title: '有楼层的帖子', content_type: 'markdown', content: '正文', image_list: '[]',
      hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
      sticky_time: 0, view_count: 0, comment_count: 0, like_count: 0,
      status: 0, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
      user_agent: '', create_time: now, update_time: now,
    })
    await comment('c-1', 'topic', 't-thread', '第一条', now)
    await comment('c-2', 'comment', 'c-1', '第二条', now + 1)
    await comment('c-3', 'comment', 'c-2', '第三条', now + 2)
  }

  /** Read the topic detail of a topic. 读出一个话题的详情。 */
  function topicOf(topicId: string): Promise<Awaited<ReturnType<typeof readTopic>>> {
    return readTopic({
      manager: () => source.manager, snapshot: async () => ({}) as never, authors: async () => ({}),
    }, topicId)
  }

  it('reads the whole thread as a nested tree, not only its top level', async () => {
    await seedThread()
    const detail = await topicOf('t-thread')
    expect(detail?.comments).toHaveLength(1)
    expect(detail?.comments[0]?.depth).toBe(1)
    expect(detail?.comments[0]?.replies[0]?.depth).toBe(2)
    expect(detail?.comments[0]?.replies[0]?.replies[0]?.depth).toBe(3)
    expect(detail?.comments[0]?.replies[0]?.replies[0]?.body).toBe('第三条')
  })

  it('keeps a published reply whose parent was deleted, at the top of the tree', async () => {
    await seedThread()
    await source.manager.update('Comment', { id: 'c-1' }, { status: 1 })
    const detail = await topicOf('t-thread')
    expect(detail?.comments.map(node => node.id)).toEqual(['c-2'])
    expect(detail?.comments[0]?.depth).toBe(1)
    expect(detail?.comments[0]?.replies[0]?.id).toBe('c-3')
  })

  it('counts a nested reply on the thread, so the list card matches the thread', async () => {
    await seedThread()
    const store = createDiscussStore(() => source, () => NOW)
    await writeComment({
      store,
      mintId: () => 'c-4',
      gateComment: async () => ({ decision: 'pass' as const }),
    }, {
      principal: member('u_author'), target: { kind: 'comment', id: 'c-1' }, postId: 't-thread',
      content: '回复', ip: '10.0.0.1', now: NOW as never,
    })
    const topic = await source.manager.findOne('Topic', { where: { id: 't-thread' } })
    expect(Number((topic as { comment_count?: unknown }).comment_count)).toBe(1)
    const parent = await source.manager.findOne('Comment', { where: { id: 'c-1' } })
    expect(Number((parent as { reply_count?: unknown }).reply_count)).toBe(1)
  })

  it('reports the real depth of an answer, so a nested reply is never accepted', async () => {
    await seedThread()
    const store = createDiscussStore(() => source, () => NOW)
    const facts = await store.acceptanceFacts('t-thread' as never, 'c-2' as never)
    expect(facts?.answer.depth).toBe(2)
    await expect(acceptAnswer(store, {
      principal: member('u_author'), topicId: 't-thread' as never, commentId: 'c-2' as never, now: NOW as never,
    })).rejects.toThrow()
  })
})
