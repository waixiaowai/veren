/**
 * Vote storage: reading a poll's facts and recording one ballot.
 *
 * Split from `discuss-store.ts` because voting is not commenting — it has its own dedupe
 * rule (a member votes once) and its own counters, and the design treats a repeated ballot
 * as "already voted" rather than as an error.
 *
 * 投票存储：读取投票事实与记录一张选票。
 *
 * 从 `discuss-store.ts` 拆出，因为投票不是评论——它有自己的去重规则（一人一次）与自己的计数，而设计把重复投票当作
 * 「已投过」而不是错误。
 *
 * @module @veren/forum/vote-store
 */

import type { EntityManager } from '@veren/orm'
import type { BallotOutcome, VoteFacts } from '@veren/forum-discuss'
import type { MemberId, Timestamp, VoteId } from '@veren/forum-domain'

/**
 * Read one vote's facts.
 * @param manager - the entity manager.
 * @param voteId - the vote.
 * @returns the facts, or `undefined`.
 */
export async function readVote(manager: EntityManager, voteId: string): Promise<VoteFacts | undefined> {
  const row = await manager.findOne('Vote', { where: { id: voteId } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  const options = await manager.find('VoteOption', { where: { vote_id: voteId } as never })
  return {
    id: String(stored.id) as VoteId,
    kind: stored.kind === 'multiple' ? 'multiple' : 'single',
    expiredAt: Number(stored.expired_at ?? 0) as Timestamp,
    voteNum: Number(stored.vote_num ?? 1),
    optionIds: options.map(option => String((option as { id: unknown }).id)),
  }
}

/**
 * Cast one ballot and bump every chosen option's counter.
 * @param manager - the entity manager.
 * @param input - the ballot.
 * @returns the outcome.
 */
export async function writeVote(
  manager: EntityManager,
  input: { readonly voteId: VoteId, readonly memberId: MemberId, readonly optionIds: readonly string[], readonly at: Timestamp },
): Promise<BallotOutcome> {
  const voteId = String(input.voteId)
  const memberId = String(input.memberId)
  const existing = await manager.findOne('VoteRecord', { where: { vote_id: voteId, member_id: memberId } as never })
  // 同一成员的第二次投票是无操作而不是错误（设计把重复投票当作「已投过」）。
  // A second ballot from the same member is a no-op rather than an error (the design
  // treats repeated voting as "already voted").
  if (existing !== null && existing !== undefined) return { alreadyVoted: true }
  await manager.insert('VoteRecord', {
    id: `vr-${voteId}-${memberId}`, vote_id: voteId, member_id: memberId,
    option_ids: input.optionIds.map(String).join(','), create_time: Number(input.at),
  })
  for (const optionId of input.optionIds) {
    const option = await manager.findOne('VoteOption', { where: { id: String(optionId) } as never })
    const current = Number((option as { vote_count?: unknown } | undefined)?.vote_count ?? 0)
    await manager.update('VoteOption', { id: String(optionId) }, { vote_count: current + 1 })
  }
  const vote = await manager.findOne('Vote', { where: { id: voteId } as never })
  const total = Number((vote as { vote_count?: unknown } | undefined)?.vote_count ?? 0)
  await manager.update('Vote', { id: voteId }, { vote_count: total + 1 })
  return { alreadyVoted: false }
}
