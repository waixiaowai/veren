/**
 * The discuss module: replies, acceptance and votes — everything that happens on
 * top of content that already exists.
 *
 * discuss.md gives this module one boundary (它不改写内容正文，也不决定内容是否可见) and
 * one rule it must not break: 采纳是唯一结算入口. Both are respected by
 * construction — nothing here writes a body field, and the bounty is reachable
 * only through `acceptAnswer`.
 *
 * 讨论模块：回复、采纳与投票——一切发生在既有内容之上的事。
 *
 * discuss.md 给本模块一条边界（它不改写内容正文，也不决定内容是否可见）和一条不可打破的规则：采纳是唯一
 * 结算入口。两者都由构造保证——这里不写任何正文字段，而悬赏只能经 `acceptAnswer` 到达。
 *
 * @module @veren/forum-discuss
 */

export type {
  AcceptanceFacts, AcceptanceOutcome, AnswerFacts, BallotOutcome, CommentTarget, DiscussStore,
  IdMinter, ParentFacts, VoteFacts,
} from './ports.ts'

export type { CommentDeps, CommentInput, CommentOutcome } from './comments.ts'
export { COMMENT_MAX_CHARS, deleteComment, MAX_COMMENT_DEPTH, writeComment } from './comments.ts'

export type { AcceptInput } from './acceptance.ts'
export { acceptAnswer, forceQuestionVerdict, revokeAcceptance } from './acceptance.ts'

export type { CastVoteInput } from './votes.ts'
export { asVote, castVote } from './votes.ts'
