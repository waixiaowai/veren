/**
 * Vote casting: one ballot per member, validated against the draft's own rules.
 *
 * discuss.md gives the vote four refusals — closed, too many picks, too few
 * picks, unknown option — and one idempotency rule: repeated voting returns
 * "already voted" rather than an error, because a front end must be able to
 * retry safely (engage.md key decision 3 makes the same promise for likes).
 *
 * 投票投递：一人一张选票，按草稿自身的规则校验。
 *
 * discuss.md 给投票四条拒绝——已截止、选太多、选太少、未知选项——和一条幂等规则：重复投票返回「已投票」而不是
 * 错误，因为前端必须能够安全重试（engage.md 关键决策 3 对点赞作了同样的承诺）。
 *
 * @module @veren/forum-discuss/votes
 */

import type { Principal } from '@veren/forum-access'
import {
  asVoteId, domainError, isExpired,
  type Timestamp, type VoteId,
} from '@veren/forum-domain'
import type { BallotOutcome, DiscussStore } from './ports.ts'

/** What a member submits to cast a ballot. 成员提交的投票请求。 */
export interface CastVoteInput {
  readonly principal: Principal
  readonly voteId: VoteId
  readonly optionIds: readonly string[]
  readonly now: Timestamp
}

/**
 * Cast one ballot.
 *
 * Validation happens against the stored vote, never against the client's copy:
 * a client that thinks the vote allows three picks cannot grant itself three.
 * 投出一张选票。校验针对存储中的投票而非客户端的那一份：以为允许多选三票的客户端不能给自己三票。
 * @param store - persistence.
 * @param input - who votes for what.
 * @returns whether this was a repeat.
 * @throws ForumError - generic for a closed, malformed or unknown-option ballot.
 */
export async function castVote(store: DiscussStore, input: CastVoteInput): Promise<BallotOutcome> {
  const vote = await store.voteFacts(input.voteId)
  if (vote === undefined) throw domainError('投票不存在')
  if (isExpired(vote.expiredAt, input.now)) throw domainError('投票已结束', { field: 'voteId' })

  const chosen = [...new Set(input.optionIds)]
  if (chosen.length === 0) throw domainError('请至少选择一个选项', { field: 'optionIds' })
  if (vote.kind === 'single' && chosen.length !== 1) {
    throw domainError('单选投票只能选择一个选项', { field: 'optionIds' })
  }
  if (vote.kind === 'multiple' && chosen.length > vote.voteNum) {
    throw domainError(`多选投票最多选择 ${vote.voteNum} 个选项`, { field: 'optionIds' })
  }
  for (const optionId of chosen) {
    if (!vote.optionIds.includes(optionId)) throw domainError('选项不存在', { field: 'optionIds' })
  }

  return store.castVote({
    voteId: vote.id,
    memberId: input.principal.memberId,
    optionIds: chosen,
    at: input.now,
  })
}

/**
 * Brand a raw vote id at the validating boundary.
 * @param raw - the raw id from a request.
 * @returns the branded id.
 */
export function asVote(raw: string): VoteId {
  return asVoteId(raw)
}
