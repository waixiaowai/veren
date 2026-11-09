/**
 * discuss.md's acceptance table, one case per row: a first-level comment counts
 * on its topic, a reply counts on its comment, a third level nests while a level
 * past the cap is refused, an unanswered bounty settles on acceptance, repeating
 * the same acceptance pays nothing, a non-asker is refused, revoking reverses the
 * payout, and vote rules hold for single, multiple, late and repeated ballots.
 *
 * discuss.md 的验收表，每行一个用例：一级评论计入话题、回复计入评论、第三层继续嵌套而越过上限的一层被拒、未采纳悬赏在采纳时结算、
 * 重复采纳同一答案不再付钱、非题主被拒、取消采纳冲正、投票规则对单选、多选、逾期与重复投递成立。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import {
  asCommentId, asMemberId, asTopicId, asVoteId, ForumError,
} from './support.ts'
import {
  acceptAnswer, castVote, deleteComment, forceQuestionVerdict, MAX_COMMENT_DEPTH, revokeAcceptance,
  writeComment, type AcceptanceFacts, type AnswerFacts, type CommentDeps, type DiscussStore, type VoteFacts,
} from '../src/index.ts'

const asker = asMemberId('m-asker')
const answerer = asMemberId('m-answer')
const bystander = asMemberId('m-bystander')
const TOPIC = asTopicId('t1')

/**
 * Build a principal.
 * @param overrides - traits to override.
 * @returns the principal.
 */
function principalOf(overrides: Partial<Principal> = {}): Principal {
  const who = overrides.memberId ?? asker
  return {
    memberId: who, nickname: 'asker', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions: [], emailVerified: true, passwordSet: true,
    person: { state: 'bound', personId: who as never, name: 'asker' }, authorId: who as never,
    ...overrides,
  }
}

/**
 * A store double that records the transactional calls a test must see.
 * @param options - the pre-existing facts each read should return.
 * @returns the store plus its write log.
 */
function storeOf(options: {
  targetDeleted?: boolean
  parentDepth?: number
  parentPostId?: string
  topic?: AcceptanceFacts
  answers?: Readonly<Record<string, AnswerFacts>>
  vote?: VoteFacts
  voted?: boolean
} = {}) {
  const writes: string[] = []
  const placements: { depth: number, postId: string }[] = []
  const store: DiscussStore = {
    targetStatus: async () => ({ deleted: options.targetDeleted ?? false }),
    commentFacts: async () => ({ depth: options.parentDepth ?? 1, postId: options.parentPostId ?? 't1' }),
    insertComment: async input => {
      writes.push(`comment:${input.target.kind}`)
      placements.push({ depth: input.depth, postId: input.postId })
      return { id: input.id }
    },
    commentOwner: async commentId => ({ authorId: asMemberId('m-author'), deleted: false, ...{ id: commentId } }),
    deleteComment: async () => { writes.push('delete-comment') },
    acceptanceFacts: async (topicId, commentId) => {
      const answer = options.answers?.[commentId]
      if (options.topic === undefined || answer === undefined) return undefined
      return { topic: options.topic, answer }
    },
    settleAcceptance: async input => {
      const paid = input.pay?.amount ?? 0
      const reversed = input.reclaim?.amount ?? 0
      writes.push(`settle:${input.acceptedCommentId ?? 'none'}:pay=${paid}:rev=${reversed}`)
      return { topicId: input.topicId, idempotent: false, paid, reversed }
    },
    voteFacts: async () => options.vote,
    castVote: async input => { writes.push(`ballot:${input.optionIds.join(',')}`); return { alreadyVoted: options.voted ?? false } },
  }
  return { store, writes, placements }
}

/**
 * Build the comment dependencies over a store.
 * @param store - the store double.
 * @param decision - what the comment gate decides.
 * @returns the dependencies.
 */
function commentDepsOf(store: DiscussStore, decision: 'pass' | 'reject' = 'pass'): CommentDeps {
  return {
    store,
    mintId: prefix => `${prefix}1`,
    gateComment: async () => (decision === 'pass'
      ? { decision: 'pass' as const }
      : { decision: 'reject' as const, error: new ForumError('generic', '操作过于频繁，请稍后再试') }),
  }
}

describe('writeComment (DS-1, DS-2)', () => {
  const base = {
    principal: principalOf(), postId: 't1', content: '第一条评论', ip: '10.0.0.1', now: 1_000,
  }

  it('writes a first-level comment on a topic', async () => {
    const { store, writes, placements } = storeOf()
    const outcome = await writeComment(commentDepsOf(store), { ...base, target: { kind: 'topic', id: 't1' } })
    expect(outcome.id).toBe('c1')
    expect(writes).toEqual(['comment:topic'])
    expect(placements).toEqual([{ depth: 1, postId: 't1' }])
  })

  it('writes a reply to a first-level comment', async () => {
    const { store, writes, placements } = storeOf({ parentDepth: 1 })
    await writeComment(commentDepsOf(store), { ...base, target: { kind: 'comment', id: 'c1' } })
    expect(writes).toEqual(['comment:comment'])
    expect(placements).toEqual([{ depth: 2, postId: 't1' }])
  })

  it('writes a third-level reply, because the thread nests', async () => {
    const { store, writes, placements } = storeOf({ parentDepth: 2 })
    await writeComment(commentDepsOf(store), { ...base, target: { kind: 'comment', id: 'c9' } })
    expect(writes).toEqual(['comment:comment'])
    expect(placements).toEqual([{ depth: 3, postId: 't1' }])
  })

  it('refuses a reply beyond the depth cap rather than flattening it', async () => {
    const { store, writes } = storeOf({ parentDepth: MAX_COMMENT_DEPTH })
    await expect(writeComment(commentDepsOf(store), { ...base, target: { kind: 'comment', id: 'c9' } }))
      .rejects.toThrowError()
    expect(writes).toEqual([])
  })

  it('takes the thread from the parent, not from the post the client named', async () => {
    const { store, placements } = storeOf({ parentDepth: 3, parentPostId: 't-other' })
    await writeComment(commentDepsOf(store), {
      ...base, postId: 't-named-by-the-client', target: { kind: 'comment', id: 'c9' },
    })
    expect(placements).toEqual([{ depth: 4, postId: 't-other' }])
  })

  it('refuses a deleted target without writing', async () => {
    const { store, writes } = storeOf({ targetDeleted: true })
    await expect(writeComment(commentDepsOf(store), { ...base, target: { kind: 'topic', id: 't1' } }))
      .rejects.toThrowError()
    expect(writes).toEqual([])
  })

  it('refuses an empty body', async () => {
    const { store, writes } = storeOf()
    await expect(writeComment(commentDepsOf(store), { ...base, content: '   ', target: { kind: 'topic', id: 't1' } }))
      .rejects.toMatchObject({ details: { field: 'content' } })
    expect(writes).toEqual([])
  })

  it('rejects rather than diverting when the comment gate refuses (key decision 4)', async () => {
    const { store, writes } = storeOf()
    await expect(writeComment(commentDepsOf(store, 'reject'), { ...base, target: { kind: 'topic', id: 't1' } }))
      .rejects.toMatchObject({ code: -1 })
    expect(writes).toEqual([])
  })

  it('refuses a muted member with 1001', async () => {
    const { store, writes } = storeOf()
    await expect(writeComment(commentDepsOf(store), {
      ...base, principal: principalOf({ forbiddenUntil: 2_000 }), target: { kind: 'topic', id: 't1' },
    })).rejects.toMatchObject({ code: 1001 })
    expect(writes).toEqual([])
  })
})

describe('deleteComment (DS-10)', () => {
  it('lets the author delete their own comment', async () => {
    const { store, writes } = storeOf({
      answers: { 'c1': { id: asCommentId('c1'), authorId: asMemberId('m-author'), status: 'active', topicId: TOPIC, depth: 1 } },
    })
    await deleteComment(store, { principal: principalOf({ memberId: asMemberId('m-author') }), commentId: asCommentId('c1') })
    expect(writes).toEqual(['delete-comment'])
  })

  it('refuses a bystander without the moderation code', async () => {
    const { store, writes } = storeOf()
    await expect(deleteComment(store, { principal: principalOf({ memberId: bystander }), commentId: asCommentId('c1') }))
      .rejects.toMatchObject({ code: 2 })
    expect(writes).toEqual([])
  })

  it('lets a moderator with the comment-delete code remove someone else\'s comment', async () => {
    const { store, writes } = storeOf()
    await deleteComment(store, {
      principal: principalOf({ memberId: bystander, permissions: ['dashboard.comment.delete'] }),
      commentId: asCommentId('c1'),
    })
    expect(writes).toEqual(['delete-comment'])
  })
})

describe('acceptAnswer (DS-3, DS-4, DS-5)', () => {
  const question = (overrides: Partial<AcceptanceFacts> = {}): AcceptanceFacts => ({
    topicId: TOPIC, authorId: asker, kind: 'qa', status: 'published',
    qaStatus: 'unsolved', acceptedCommentId: null, bounty: 50, ...overrides,
  })
  const answer = (overrides: Partial<AnswerFacts> = {}): AnswerFacts => ({
    id: asCommentId('c1'), authorId: answerer, status: 'active', topicId: TOPIC, depth: 1, ...overrides,
  })

  it('settles the bounty to the answer\'s author', async () => {
    const { store, writes } = storeOf({ topic: question(), answers: { c1: answer() } })
    const outcome = await acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 })
    expect(outcome.paid).toBe(50)
    expect(writes).toEqual(['settle:c1:pay=50:rev=0'])
  })

  it('pays nothing on a repeat acceptance and reports idempotency (DS-4)', async () => {
    const { store, writes } = storeOf({
      topic: question({ acceptedCommentId: asCommentId('c1'), qaStatus: 'solved' }),
      answers: { c1: answer() },
    })
    const outcome = await acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 })
    expect(outcome.idempotent).toBe(true)
    expect(outcome.paid).toBe(0)
    expect(writes).toEqual([])
  })

  it('refuses a non-asker who is not an administrator (DS-5)', async () => {
    const { store, writes } = storeOf({ topic: question(), answers: { c1: answer() } })
    await expect(acceptAnswer(store, {
      principal: principalOf({ memberId: bystander }), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000,
    })).rejects.toMatchObject({ code: 2 })
    expect(writes).toEqual([])
  })

  it('lets an administrator with the verdict code accept', async () => {
    const { store, writes } = storeOf({ topic: question(), answers: { c1: answer() } })
    await acceptAnswer(store, {
      principal: principalOf({ memberId: bystander, permissions: ['dashboard.topic.solve'] }),
      topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000,
    })
    expect(writes).toHaveLength(1)
  })

  it('refuses an answer that belongs to another topic', async () => {
    const { store } = storeOf({
      topic: question(),
      answers: { c1: answer({ topicId: asTopicId('t-other') }) },
    })
    await expect(acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 }))
      .rejects.toThrowError()
  })

  it('refuses a reply-to-a-reply as an answer', async () => {
    const { store } = storeOf({ topic: question(), answers: { c1: answer({ depth: 2 }) } })
    await expect(acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 }))
      .rejects.toThrowError()
  })

  it('refuses accepting on a non-question', async () => {
    const { store } = storeOf({ topic: question({ kind: 'topic' }), answers: { c1: answer() } })
    await expect(acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 }))
      .rejects.toThrowError()
  })

  it('pays nothing when the asker accepts their own answer', async () => {
    const { store, writes } = storeOf({ topic: question(), answers: { c1: answer({ authorId: asker }) } })
    await acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 })
    expect(writes).toEqual(['settle:c1:pay=0:rev=0'])
  })

  it('reclaims the old bounty when a different answer replaces it', async () => {
    const { store, writes } = storeOf({
      topic: question({ acceptedCommentId: asCommentId('c0'), qaStatus: 'solved' }),
      answers: { c1: answer(), c0: answer({ id: asCommentId('c0'), authorId: asMemberId('m-first') }) },
    })
    await acceptAnswer(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 2_000 })
    expect(writes).toEqual(['settle:c1:pay=50:rev=50'])
  })
})

describe('revokeAcceptance (DS-6)', () => {
  const question = (overrides: Partial<AcceptanceFacts> = {}): AcceptanceFacts => ({
    topicId: TOPIC, authorId: asker, kind: 'qa', status: 'published',
    qaStatus: 'solved', acceptedCommentId: asCommentId('c1'), bounty: 50, ...overrides,
  })
  const answer: AnswerFacts = {
    id: asCommentId('c1'), authorId: answerer, status: 'active', topicId: TOPIC, depth: 1,
  }

  it('reverses the payout so the net becomes zero', async () => {
    const { store, writes } = storeOf({ topic: question(), answers: { c1: answer } })
    const outcome = await revokeAcceptance(store, {
      principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 3_000,
    })
    expect(outcome.reversed).toBe(50)
    expect(writes).toEqual(['settle:none:pay=0:rev=50'])
  })

  it('writes no reversal when nothing was paid', async () => {
    const { store, writes } = storeOf({ topic: question({ bounty: 0 }), answers: { c1: answer } })
    await revokeAcceptance(store, { principal: principalOf(), topicId: TOPIC, commentId: asCommentId('c1'), now: 3_000 })
    expect(writes).toEqual(['settle:none:pay=0:rev=0'])
  })

  it('refuses when no acceptance is in force', async () => {
    const { store } = storeOf({ topic: question(), answers: { c1: answer } })
    await expect(revokeAcceptance(store, { principal: principalOf(), topicId: TOPIC, now: 3_000 }))
      .rejects.toThrowError()
  })
})

describe('forceQuestionVerdict', () => {
  it('moves no points and needs the verdict code', async () => {
    const { store, writes } = storeOf()
    await expect(forceQuestionVerdict(store, { principal: principalOf(), topicId: TOPIC, solved: true, now: 1 }))
      .rejects.toMatchObject({ code: 2 })
    const outcome = await forceQuestionVerdict(store, {
      principal: principalOf({ permissions: ['dashboard.topic.solve'] }), topicId: TOPIC, solved: true, now: 1,
    })
    expect(outcome.paid).toBe(0)
    expect(outcome.reversed).toBe(0)
    expect(writes).toEqual(['settle:none:pay=0:rev=0'])
  })
})

describe('castVote (DS-7, DS-8, DS-9)', () => {
  const vote = (overrides: Partial<VoteFacts> = {}): VoteFacts => ({
    id: asVoteId('v1'), kind: 'single', expiredAt: 9_999, voteNum: 1,
    optionIds: ['o1', 'o2', 'o3'], ...overrides,
  })

  it('records a single choice', async () => {
    const { store, writes } = storeOf({ vote: vote() })
    await castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1'], now: 1_000 })
    expect(writes).toEqual(['ballot:o1'])
  })

  it('refuses two picks on a single-choice vote (DS-7)', async () => {
    const { store, writes } = storeOf({ vote: vote() })
    await expect(castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1', 'o2'], now: 1_000 }))
      .rejects.toMatchObject({ details: { field: 'optionIds' } })
    expect(writes).toEqual([])
  })

  it('refuses a ballot after the deadline (DS-8)', async () => {
    const { store, writes } = storeOf({ vote: vote({ expiredAt: 500 }) })
    await expect(castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1'], now: 1_000 }))
      .rejects.toThrowError()
    expect(writes).toEqual([])
  })

  it('refuses more picks than a multiple-choice vote allows', async () => {
    const { store } = storeOf({ vote: vote({ kind: 'multiple', voteNum: 2 }) })
    await expect(castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1', 'o2', 'o3'], now: 1_000 }))
      .rejects.toThrowError()
  })

  it('refuses an option that is not in the vote', async () => {
    const { store } = storeOf({ vote: vote({ kind: 'multiple', voteNum: 3 }) })
    await expect(castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['nope'], now: 1_000 }))
      .rejects.toThrowError()
  })

  it('reports a repeat ballot as already voted rather than an error (DS-9)', async () => {
    const { store } = storeOf({ vote: vote({ kind: 'multiple', voteNum: 2 }), voted: true })
    const outcome = await castVote(store, {
      principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1', 'o2'], now: 1_000,
    })
    expect(outcome.alreadyVoted).toBe(true)
  })

  it('de-duplicates repeated option ids before counting', async () => {
    const { store, writes } = storeOf({ vote: vote({ kind: 'multiple', voteNum: 2 }) })
    await castVote(store, { principal: principalOf(), voteId: asVoteId('v1'), optionIds: ['o1', 'o1'], now: 1_000 })
    expect(writes).toEqual(['ballot:o1'])
  })
})
