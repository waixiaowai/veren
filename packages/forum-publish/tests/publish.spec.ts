/**
 * publish.md's acceptance table, one case per row: a normal publish lands and
 * reports its status, a mismatched category refuses before writing, an
 * unaffordable bounty refuses, a forbidden word lands as pending review, an
 * approval publishes and counts once, an illegal edit is refused, a deletion
 * refunds only an unanswered question, and a rejection leaves pending content
 * deleted.
 *
 * publish.md 的验收表，每行一个用例：正常发布落库并报告状态、节点类型不匹配在写入前拒绝、积分不足的悬赏
 * 被拒、违禁词落为待审核、审核通过并只计一次、非法编辑被拒、删除只对未采纳问答退悬赏、驳回把待审核内容
 * 置为已删除。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import { asCategoryId, asMemberId, asTopicId, DEFAULT_CONFIG, type ConfigService } from './support.ts'
import { compileWordList, ModerationGate, type KindLimits, type TrustDeps } from '@veren/forum-trust'
import {
  approveTopic, editTopic, extractMentionNames, normalizeTag, normalizeTags, PublishService,
  refundableBounty, rejectTopic, removeTopic, setTopicSticky, validateBounty, validateVoteDraft,
  type PublishDeps, type PublishInput, type PublishStore, type TopicFacts,
} from '../src/index.ts'

const author = asMemberId('m-author')
const other = asMemberId('m-other')
const NORMAL = asCategoryId('cat-discuss')
const QA = asCategoryId('cat-qa')

/**
 * Build a principal.
 * @param overrides - traits to override.
 * @returns the principal.
 */
function principalOf(overrides: Partial<Principal> = {}): Principal {
  const who = overrides.memberId ?? author
  return {
    memberId: who, nickname: 'author', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions: [], emailVerified: true, passwordSet: true,
    person: { state: 'bound', personId: who as never, name: 'author' }, authorId: who as never,
    ...overrides,
  }
}

/**
 * A store double that records every write so a test can prove nothing was written.
 * @param options - the score balance and any pre-existing topic facts.
 * @returns the store plus its write log.
 */
function storeOf(options: { score?: number; topic?: TopicFacts } = {}) {
  const writes: string[] = []
  let facts = options.topic
  const store: PublishStore = {
    category: async id => (id === QA
      ? { id: QA, type: 'qa', name: '问答', status: 'active' }
      : { id: NORMAL, type: 'normal', name: '综合', status: 'active' }),
    defaultCategory: async () => ({ id: NORMAL, type: 'normal', name: '综合', status: 'active' }),
    scoreOf: async () => options.score ?? 0,
    publishTopic: async draft => {
      writes.push(`publish:${draft.status}:${draft.bounty}:${draft.tags.join('|')}`)
      return { id: asTopicId('t-new'), status: draft.status as 'published' | 'pendingReview' }
    },
    topicFacts: async () => facts,
    editTopic: async (_id, patch) => {
      writes.push(`edit:${patch.tags.join('|')}`)
      return facts as TopicFacts
    },
    removeTopic: async (_id, refund, rollback) => {
      writes.push(`remove:${refund}:${rollback}`)
      facts = facts === undefined
        ? undefined
        : { ...facts, status: 'deleted' }
      return facts as TopicFacts
    },
    approveTopic: async () => { writes.push('approve'); facts = facts === undefined ? undefined : { ...facts, status: 'published' }; return facts as TopicFacts },
    setSticky: async () => facts as TopicFacts,
    setRecommend: async () => facts as TopicFacts,
    markSolved: async () => facts as TopicFacts,
    clearSolved: async () => facts as TopicFacts,
    articleFacts: async () => undefined,
    removeArticle: async () => { throw new Error('not used') },
    approveArticle: async () => { throw new Error('not used') },
  }
  return { store, writes, factsOf: () => facts }
}

/**
 * Build the publish service over a store and a chosen configuration.
 * @param store - the store double.
 * @param options - dictionary, limits and configuration overrides.
 * @returns the service.
 */
function serviceOf(store: PublishStore, options: {
  dictionary?: readonly { type: 'word' | 'regex'; word: string }[]
  config?: Partial<typeof DEFAULT_CONFIG>
  captcha?: boolean
} = {}) {
  const snapshot = { ...DEFAULT_CONFIG, ...options.config }
  const config = { snapshot: async () => snapshot } as unknown as ConfigService
  const off = { enabled: false, windowSeconds: 60, maxEvents: 1, onExceed: 'reject' as const }
  const limits = { topic: { member: off, ip: off }, article: { member: off, ip: off }, comment: { member: off, ip: off } }
  const deps: TrustDeps = {
    dictionary: () => options.dictionary ?? [],
    verifyCaptcha: async () => options.captcha ?? true,
    limits: () => limits as unknown as Readonly<Record<'topic' | 'article' | 'comment', KindLimits>>,
  }
  const gate = new ModerationGate(deps, config)
  const publishDeps: PublishDeps = { store, config, gate, mintTopicId: () => 't-new' }
  return new PublishService(publishDeps)
}

/**
 * A submission that would otherwise pass.
 * @param overrides - fields to override.
 * @returns the input.
 */
function inputOf(overrides: Partial<PublishInput> = {}): PublishInput {
  return {
    principal: principalOf(), kind: 'topic', categoryId: NORMAL, title: '你好', content: '正文',
    ip: '10.0.0.1', now: 1_000, ...overrides,
  }
}

describe('publishTopic (PB-1)', () => {
  it('writes a published topic and reports its status', async () => {
    const { store, writes, factsOf } = storeOf()
    const outcome = await serviceOf(store).publishTopic(inputOf())
    expect(outcome).toEqual({ topicId: 't-new', status: 'published', replayed: false })
    expect(writes).toEqual(['publish:published:0:'])
    expect(factsOf()).toBeUndefined()
  })

  it('normalizes tags and keeps their first-seen order', async () => {
    const { store, writes } = storeOf()
    await serviceOf(store).publishTopic(inputOf({ tags: ['Rust', ' rust ', 'Web Dev'] }))
    expect(writes[0]).toBe('publish:published:0:rust|web-dev')
  })

  it('refuses an empty body before writing anything', async () => {
    const { store, writes } = storeOf()
    await expect(serviceOf(store).publishTopic(inputOf({ content: '  ' })))
      .rejects.toMatchObject({ details: { field: 'content' } })
    expect(writes).toEqual([])
  })

  it('refuses a muted member with 1001 and writes nothing', async () => {
    const { store, writes } = storeOf()
    await expect(serviceOf(store).publishTopic(inputOf({
      principal: principalOf({ forbiddenUntil: 2_000 }),
    }))).rejects.toMatchObject({ code: 1001 })
    expect(writes).toEqual([])
  })

  it('refuses a closed content module', async () => {
    const { store, writes } = storeOf()
    await expect(serviceOf(store, {
      config: { modules: { ...DEFAULT_CONFIG.modules, topic: false } },
    }).publishTopic(inputOf())).rejects.toMatchObject({ code: -1 })
    expect(writes).toEqual([])
  })
})

describe('category matching (PB-2)', () => {
  it('refuses a discussion published into a question-only category', async () => {
    const { store, writes } = storeOf()
    await expect(serviceOf(store).publishTopic(inputOf({ categoryId: QA })))
      .rejects.toMatchObject({ details: { field: 'categoryId' } })
    expect(writes).toEqual([])
  })

  it('refuses a question published into a discussion category', async () => {
    const { store, writes } = storeOf()
    await expect(serviceOf(store).publishTopic(inputOf({ kind: 'qa', categoryId: NORMAL, title: '问' })))
      .rejects.toMatchObject({ details: { field: 'categoryId' } })
    expect(writes).toEqual([])
  })

  it('accepts a question in a question category', async () => {
    const { store, writes } = storeOf({ score: 0 })
    await serviceOf(store).publishTopic(inputOf({ kind: 'qa', categoryId: QA, title: '问' }))
    expect(writes).toHaveLength(1)
  })
})

describe('bounty (PB-3)', () => {
  it('refuses a bounty the author cannot pay, without writing', async () => {
    const { store, writes } = storeOf({ score: 10 })
    await expect(serviceOf(store).publishTopic(inputOf({
      kind: 'qa', categoryId: QA, title: '问', bountyScore: 50,
    }))).rejects.toMatchObject({ details: { field: 'bountyScore' } })
    expect(writes).toEqual([])
  })

  it('escrows an affordable bounty in the same publish', async () => {
    const { store, writes } = storeOf({ score: 100 })
    await serviceOf(store).publishTopic(inputOf({ kind: 'qa', categoryId: QA, title: '问', bountyScore: 50 }))
    expect(writes[0]).toBe('publish:published:50:')
  })

  it('ignores a bounty on a non-question kind', async () => {
    const { store, writes } = storeOf({ score: 100 })
    await serviceOf(store).publishTopic(inputOf({ bountyScore: 50 }))
    expect(writes[0]).toBe('publish:published:0:')
  })
})

describe('review outcome (PB-4, PB-5)', () => {
  it('lands a forbidden-word topic as pending review', async () => {
    const { store, writes } = storeOf()
    const outcome = await serviceOf(store, { dictionary: [{ type: 'word', word: 'spam' }] })
      .publishTopic(inputOf({ content: 'buy SPAM now' }))
    expect(outcome.status).toBe('pendingReview')
    expect(writes[0]).toBe('publish:pendingReview:0:')
  })

  it('publishes a pending topic on approval and counts once', async () => {
    const facts: TopicFacts = {
      id: asTopicId('t1'), kind: 'topic', authorId: author, status: 'pendingReview',
      qaStatus: 'unsolved', acceptedCommentId: null, bounty: 0, tags: [], categoryId: NORMAL,
    }
    const { store, writes } = storeOf({ topic: facts })
    const admin = principalOf({ memberId: other, permissions: ['dashboard.topic.audit'] })
    const result = await approveTopic(store, { principal: admin, topicId: facts.id })
    expect(result.status).toBe('published')
    expect(writes).toEqual(['approve'])

    // 第二次通过是无操作：运营者双击不能让发帖数虚增。
    await approveTopic(store, { principal: admin, topicId: facts.id })
    expect(writes).toEqual(['approve'])
  })
})

describe('editing (PB-9, illegal transitions)', () => {
  const facts = (overrides: Partial<TopicFacts> = {}): TopicFacts => ({
    id: asTopicId('t1'), kind: 'topic', authorId: author, status: 'published',
    qaStatus: 'unsolved', acceptedCommentId: null, bounty: 0, tags: [], categoryId: NORMAL, ...overrides,
  })

  it('lets the author edit a published topic and replaces tags wholesale', async () => {
    const { store, writes } = storeOf({ topic: facts() })
    await editTopic(store, {
      principal: principalOf(), topicId: asTopicId('t1'),
      edit: { categoryId: NORMAL, title: '新', content: '新正文', tags: ['A', 'b'] },
    })
    expect(writes).toEqual(['edit:a|b'])
  })

  it('refuses an author editing pending content to bypass review', async () => {
    const { store, writes } = storeOf({ topic: facts({ status: 'pendingReview' }) })
    await expect(editTopic(store, {
      principal: principalOf(), topicId: asTopicId('t1'),
      edit: { categoryId: NORMAL, title: '新', content: '新正文', tags: [] },
    })).rejects.toBeInstanceOf(Error)
    expect(writes).toEqual([])
  })

  it('refuses someone who is not the author and holds no code', async () => {
    const { store, writes } = storeOf({ topic: facts() })
    await expect(editTopic(store, {
      principal: principalOf({ memberId: other }), topicId: asTopicId('t1'),
      edit: { categoryId: NORMAL, title: '新', content: '新正文', tags: [] },
    })).rejects.toMatchObject({ code: 2 })
    expect(writes).toEqual([])
  })
})

describe('deletion (PB-7, PB-8)', () => {
  const question = (overrides: Partial<TopicFacts> = {}): TopicFacts => ({
    id: asTopicId('t1'), kind: 'qa', authorId: author, status: 'published',
    qaStatus: 'unsolved', acceptedCommentId: null, bounty: 50, tags: [], categoryId: QA, ...overrides,
  })

  it('refunds the bounty of an unanswered question and rolls back the counter', async () => {
    const { store, writes } = storeOf({ topic: question() })
    await removeTopic(store, { principal: principalOf(), topicId: asTopicId('t1') })
    expect(writes).toEqual(['remove:50:true'])
  })

  it('does not refund an answered question', async () => {
    const { store, writes } = storeOf({ topic: question({ acceptedCommentId: 'c1', qaStatus: 'solved' }) })
    await removeTopic(store, { principal: principalOf(), topicId: asTopicId('t1') })
    expect(writes).toEqual(['remove:0:true'])
  })

  it('rolls back no counter for content that was never published', async () => {
    // 待审核内容走「驳回」边：管理员在审核队列里处置它，而不是作者自行删除。
    const { store, writes } = storeOf({ topic: question({ status: 'pendingReview' }) })
    await removeTopic(store, {
      principal: principalOf({ memberId: other, permissions: ['dashboard.topic.delete'] }),
      topicId: asTopicId('t1'),
    })
    expect(writes).toEqual(['remove:50:false'])
  })

  it('computes the refundable bounty in one place', () => {
    expect(refundableBounty(question())).toBe(50)
    expect(refundableBounty(question({ acceptedCommentId: 'c1' }))).toBe(0)
    expect(refundableBounty(question({ kind: 'topic' }))).toBe(0)
  })

  it('lets an administrator with the delete code remove anyone\'s topic', async () => {
    const { store, writes } = storeOf({ topic: question() })
    await removeTopic(store, {
      principal: principalOf({ memberId: other, permissions: ['dashboard.topic.delete'] }),
      topicId: asTopicId('t1'),
    })
    expect(writes).toHaveLength(1)
  })
})

describe('rejectTopic', () => {
  it('moves pending content to deleted and needs the delete code', async () => {
    const facts: TopicFacts = {
      id: asTopicId('t1'), kind: 'topic', authorId: author, status: 'pendingReview',
      qaStatus: 'unsolved', acceptedCommentId: null, bounty: 0, tags: [], categoryId: NORMAL,
    }
    const { store, writes } = storeOf({ topic: facts })
    await expect(rejectTopic(store, { principal: principalOf(), topicId: facts.id }))
      .rejects.toMatchObject({ code: 2 })
    expect(writes).toEqual([])

    await rejectTopic(store, {
      principal: principalOf({ memberId: other, permissions: ['dashboard.topic.delete'] }),
      topicId: facts.id,
    })
    expect(writes).toEqual(['remove:0:false'])
  })
})

describe('pinning', () => {
  it('requires the pinning code', async () => {
    const facts: TopicFacts = {
      id: asTopicId('t1'), kind: 'topic', authorId: author, status: 'published',
      qaStatus: 'unsolved', acceptedCommentId: null, bounty: 0, tags: [], categoryId: NORMAL,
    }
    const { store } = storeOf({ topic: facts })
    await expect(setTopicSticky(store, { principal: principalOf(), topicId: facts.id, sticky: true }))
      .rejects.toMatchObject({ code: 2 })
    await expect(setTopicSticky(store, {
      principal: principalOf({ memberId: other, permissions: ['dashboard.topic.sticky'] }),
      topicId: facts.id, sticky: true,
    })).resolves.toBeTruthy()
  })
})

describe('pure helpers', () => {
  it('normalizes a tag to lower kebab case', () => {
    expect(normalizeTag('  Web  Dev ')).toBe('web-dev')
  })

  it('refuses too many tags', () => {
    expect(() => normalizeTags(Array.from({ length: 11 }, (_, index) => `t${index}`))).toThrowError()
  })

  it('forces a single-choice vote to one pick', () => {
    const draft = validateVoteDraft({
      kind: 'single', title: '选一个', expiredAt: 5_000, voteNum: 3, options: ['a', 'b'],
    }, 1_000)
    expect(draft.voteNum).toBe(1)
  })

  it('refuses a vote whose deadline has passed', () => {
    expect(() => validateVoteDraft({
      kind: 'single', title: '选一个', expiredAt: 500, voteNum: 1, options: ['a', 'b'],
    }, 1_000)).toThrowError()
  })

  it('refuses a vote with too few options', () => {
    expect(() => validateVoteDraft({
      kind: 'single', title: '选一个', expiredAt: 5_000, voteNum: 1, options: ['only'],
    }, 1_000)).toThrowError()
  })

  it('refuses a bounty below the configured floor', () => {
    expect(() => validateBounty(5, true, 10, 100, false)).toThrowError()
  })

  it('refuses a required bounty that was left empty', () => {
    expect(() => validateBounty(0, true, 10, 100, true)).toThrowError()
  })

  it('refuses a bounty on a site that has them switched off', () => {
    expect(() => validateBounty(50, false, 0, 1000, false)).toThrowError()
  })

  it('extracts mentions without trailing punctuation and without the author', () => {
    expect(extractMentionNames('hi @alice, ask @bob.')).toEqual(['alice', 'bob'])
  })
})

describe('compileWordList exposure', () => {
  it('is available to callers that want to pre-validate a dictionary', () => {
    expect(compileWordList([{ type: 'regex', word: '(' }]).invalid).toEqual(['('])
  })
})
