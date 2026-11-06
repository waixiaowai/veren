/**
 * The discuss module's storage seam: comments, their counters, questions'
 * acceptance state, points settlement and votes.
 *
 * Three calls are transactional and must stay that way, because discuss.md names
 * them explicitly: `insertComment` (comment plus its parent's counter, one
 * transaction), `acceptAnswer` (state, accepted id and the bounty ledger, one
 * transaction) and `castVote` (ballot plus every option's counter, one
 * transaction). Splitting any of them would let a later refactor commit half an
 * effect — a comment nobody counted, or a solved question that never paid.
 *
 * 讨论模块的存储接缝：评论及其计数、问答的采纳状态、积分结算与投票。
 *
 * 三个调用是事务性的且必须保持如此，因为 discuss.md 明确点了名：`insertComment`（评论加父级计数，同一
 * 事务）、`acceptAnswer`（状态、采纳编号与悬赏流水，同一事务）、`castVote`（选票加各选项计数，同一事务）。
 * 拆分其中任何一个，都会让后来的重构只提交一半效果——一条没人计数的评论，或一个已解决却从未付钱的问答。
 *
 * @module @veren/forum-discuss/ports
 */

import type {
  CommentId, MemberId, Timestamp, TopicId, VoteId,
} from '@veren/forum-domain'

/** What a comment attaches to. 评论挂载的对象。 */
export interface CommentTarget {
  readonly kind: 'topic' | 'article' | 'comment'
  readonly id: string
}

/** The facts a reply needs about its parent before it can be written. 写入回复前需要的父级事实。 */
export interface ParentFacts {
  /** `1` answers the post; a reply is one level deeper than the parent it answers. `1` 回答帖子；回复比它回答的父级深一层。 */
  readonly depth: number
  /**
   * The post the whole thread hangs off — the topmost ancestor's target.
   *
   * It is derived, never taken from the client: a reply therefore cannot be moved
   * into another thread by naming a different post.
   * 整条楼层挂靠的帖子——最上层祖先的目标。它是推导出来的，绝不取自客户端，因此一条回复无法靠
   * 点名另一个帖子把自己挪到别的楼层。
   */
  readonly postId: string
}

/** What one accepted answer did. 一次采纳做了什么。 */
export interface AcceptanceOutcome {
  readonly topicId: TopicId
  /** `true` when the same answer was already accepted, so nothing was settled. 同一答案已被采纳、因而没有结算时为真。 */
  readonly idempotent: boolean
  /** The points actually paid out, `0` when none. 实际发放的积分，无则 `0`。 */
  readonly paid: number
  /** The points reversed from a previous acceptance, `0` when none. 从上一次采纳处冲正的积分，无则 `0`。 */
  readonly reversed: number
}

/** The facts acceptance needs about the question and the candidate answer. 采纳所需的问答与候选答案事实。 */
export interface AcceptanceFacts {
  readonly topicId: TopicId
  readonly authorId: MemberId
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly status: 'published' | 'deleted' | 'pendingReview'
  readonly qaStatus: 'unsolved' | 'solved'
  /** The currently accepted answer, or `null`. 当前已采纳的答案，或 `null`。 */
  readonly acceptedCommentId: CommentId | null
  readonly bounty: number
}

/** The facts acceptance needs about the answer. 采纳所需的答案事实。 */
export interface AnswerFacts {
  readonly id: CommentId
  readonly authorId: MemberId
  readonly status: 'active' | 'deleted'
  /** The topic this comment answers; `null` when it answers something else. 该评论所回答的话题；回答别的东西时为 `null`。 */
  readonly topicId: TopicId | null
  /** The depth of the answer; only a top-level answer may be accepted. 答案的层级；只有一级答案可被采纳。 */
  readonly depth: number
}

/** One vote as casting reads it. 投递时读取的一个投票。 */
export interface VoteFacts {
  readonly id: VoteId
  readonly kind: 'single' | 'multiple'
  readonly expiredAt: Timestamp
  /** Options one member may pick. 一人可选几项。 */
  readonly voteNum: number
  /** Every option id in the vote. 投票中的全部选项编号。 */
  readonly optionIds: readonly string[]
}

/** What one ballot did. 一次投票做了什么。 */
export interface BallotOutcome {
  /** `true` when the member had already voted and nothing changed. 成员已投过票且未发生改变时为真。 */
  readonly alreadyVoted: boolean
}

/** Where discussion state lives. 讨论状态所在之处。 */
export interface DiscussStore {
  /**
   * Read the target a comment would attach to, to refuse an unknown or deleted one.
   * @param target - the target kind and id.
   * @returns whether it exists and its status, or `undefined` when it does not.
   */
  targetStatus(target: CommentTarget): Promise<{ readonly deleted: boolean } | undefined>
  /**
   * Read the facts of the comment being answered.
   * @param commentId - the parent comment.
   * @returns its facts, or `undefined`.
   */
  commentFacts(commentId: CommentId): Promise<ParentFacts | undefined>
  /**
   * Insert a comment and update its parent's counters in one transaction.
   *
   * When the thread's post is a topic this bumps the topic's comment count and last
   * comment; when the parent is a comment this bumps that comment's reply count.
   * 插入评论并在同一事务中更新父级计数。楼层所属帖子是话题时更新话题评论数与最后回复；父级是评论时更新该评论的回复数。
   * @param input - the comment to insert.
   * @returns the stored id.
   */
  insertComment(input: {
    readonly id: CommentId
    readonly authorId: MemberId
    readonly target: CommentTarget
    readonly content: string
    readonly images: readonly string[]
    readonly quoteId: CommentId | null
    readonly at: Timestamp
    /** The derived depth: `1` for a root, one more than the parent's for a reply. 推导出的层级：根为 `1`，回复比父级多一层。 */
    readonly depth: number
    /** The thread's post id, derived from the parent — never from the client. 楼层所属帖子编号，由父级推导——绝不取自客户端。 */
    readonly postId: string
  }): Promise<{ readonly id: CommentId }>
  /**
   * Read one comment's facts for deletion.
   * @param commentId - the comment.
   * @returns its facts, or `undefined`.
   */
  commentOwner(commentId: CommentId): Promise<{ readonly authorId: MemberId; readonly deleted: boolean } | undefined>
  /**
   * Soft-delete a comment and roll its parent's counter back in one transaction.
   * @param commentId - the comment to delete.
   */
  deleteComment(commentId: CommentId): Promise<void>
  /**
   * Read the question and the candidate answer together.
   * @param topicId - the question.
   * @param commentId - the candidate answer.
   * @returns both sides, or `undefined` when either is missing.
   */
  acceptanceFacts(topicId: TopicId, commentId: CommentId): Promise<{ readonly topic: AcceptanceFacts; readonly answer: AnswerFacts } | undefined>
  /**
   * Record an acceptance, or revoke one, settling the bounty in the same transaction.
   *
   * `pay` is credited to the answer's author, `reclaim` is taken back from the
   * previously accepted answer's author, and both write their own ledger entry so
   * a revocation nets to zero.
   * 记录采纳或取消采纳，并在同一事务里结算悬赏。`pay` 记入答案作者，`reclaim` 从上一答案作者处收回，两者各写
   * 一条流水，因此一次取消在净值上归零。
   * @param input - the settlement instruction.
   * @returns what happened.
   */
  settleAcceptance(input: {
    readonly topicId: TopicId
    readonly acceptedCommentId: CommentId | null
    readonly at: Timestamp
    readonly pay: { readonly memberId: MemberId; readonly amount: number } | undefined
    readonly reclaim: { readonly memberId: MemberId; readonly amount: number } | undefined
  }): Promise<AcceptanceOutcome>
  /**
   * Read one vote for casting.
   * @param voteId - the vote.
   * @returns its facts, or `undefined`.
   */
  voteFacts(voteId: VoteId): Promise<VoteFacts | undefined>
  /**
   * Cast one ballot and bump every chosen option's counter in one transaction.
   *
   * A second ballot from the same member must be a no-op rather than an error,
   * because the design treats repeated voting as "already voted".
   * 投出一张选票并在同一事务中为每个选中选项加计数。同一成员的第二次投票必须是无操作而不是错误，因为设计把
   * 重复投票视为「已投票」。
   * @param input - the ballot.
   * @returns what happened.
   */
  castVote(input: {
    readonly voteId: VoteId
    readonly memberId: MemberId
    readonly optionIds: readonly string[]
    readonly at: Timestamp
  }): Promise<BallotOutcome>
}

/**
 * The id minter discussion uses, so tests can pin ids and the host can use a
 * cryptographically random one.
 * 讨论使用的 id 生成器，测试因此可以钉住 id，宿主可以用密码学随机值。
 */
export type IdMinter = (prefix: string) => string
