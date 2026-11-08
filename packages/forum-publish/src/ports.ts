/**
 * The publish module's storage seam: categories, topics, articles, attachments,
 * points and counters.
 *
 * `publishTopic` is a single call because publish.md's key decision 3 says
 * nothing crosses a transaction boundary: the topic row, its vote, its tags, the
 * author's counter bump, the attachment bindings and the bounty deduction all
 * commit together or not at all. `removeTopic` is the mirror image.
 *
 * 发布模块的存储接缝：节点、话题、文章、附件、积分与计数。
 *
 * `publishTopic` 是单次调用，因为 publish.md 关键决策 3 规定任何东西都不跨事务边界：话题行、它的投票、
 * 标签、作者计数、附件绑定与悬赏扣减要么一起提交、要么都不提交。`removeTopic` 是它的镜像。
 *
 * @module @veren/forum-publish/ports
 */

import type {
  ActorId, ArticleId, CategoryId, Timestamp, TopicId, VoteId,
} from '@veren/forum-domain'
import type { ContentStatus } from '@veren/forum-domain'

/** One category as publishing reads it. 发布读取的一个节点。 */
export interface CategoryDefinition {
  readonly id: CategoryId
  /** `normal` accepts discussions and tweets; `qa` accepts questions only. `normal` 承接讨论与动态；`qa` 只承接问答。 */
  readonly type: 'normal' | 'qa'
  readonly name: string
  readonly status: 'active' | 'disabled'
}

/** Everything one topic is made of, assembled before the transaction. 一个话题的全部构成，在事务前组装完成。 */
export interface TopicDraft {
  readonly id: TopicId
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly categoryId: CategoryId
  readonly authorId: ActorId
  readonly title?: string | undefined
  readonly content: string
  readonly contentType: 'markdown' | 'html' | 'text'
  readonly imageList: readonly string[]
  readonly hideContent?: string | undefined
  readonly tags: readonly string[]
  readonly mentioned: readonly string[]
  readonly attachmentIds: readonly string[]
  readonly bounty: number
  readonly status: ContentStatus
  readonly at: Timestamp
}

/** A vote to create alongside a topic. 随话题一起创建的投票。 */
export interface VoteToCreate {
  readonly kind: 'single' | 'multiple'
  readonly title: string
  readonly expiredAt: Timestamp
  readonly voteNum: number
  readonly options: readonly string[]
}

/** What one publish wrote. 一次发布写入了什么。 */
export interface PublishedTopic {
  readonly id: TopicId
  readonly status: ContentStatus
  /** The vote created with it, when there was one. 一起创建的投票，有时才有。 */
  readonly voteId?: VoteId | undefined
}

/** Where publishing state lives. 发布状态所在之处。 */
export interface PublishStore {
  /**
   * Read one category.
   * @param id - the category id.
   * @returns the category, or `undefined` when it does not exist.
   */
  category(id: CategoryId): Promise<CategoryDefinition | undefined>
  /**
   * Read the site's default category, used when the member names none.
   * @returns the default category, or `undefined` when none is configured.
   */
  defaultCategory(): Promise<CategoryDefinition | undefined>
  /**
   * Read the points balance of one author.
   *
   * Points belong to the agent-person that authors content, so the id may be
   * either the controller-side member id (legacy rows) or a person id. Both
   * are branded strings with the same runtime shape; accepting both keeps the
   * backfill window honest without a cast at the call site.
   * 读取一位作者的积分余额。积分归创作内容的智能体人，因此 id 既可能是控制者侧成员编号（旧行），也可能是人编号。
   * 两者运行时形状相同，都是品牌化字符串；同时接受二者使回填期诚实，且调用点无需强转。
   * @param authorId - the member or person id.
   * @returns the balance.
   */
  scoreOf(authorId: ActorId): Promise<number>
  /**
   * Commit one topic atomically: topic row, vote, tags, counter, attachment
   * bindings, bounty deduction. A failure must roll all of it back.
   *
   * 原子提交一个话题：话题行、投票、标签、计数、附件绑定、悬赏扣减。任一失败必须整体回滚。
   * @param draft - the assembled topic.
   * @param vote - the vote to create with it, if any.
   * @returns what was written.
   */
  publishTopic(draft: TopicDraft, vote: VoteToCreate | undefined): Promise<PublishedTopic>
  /**
   * Read one topic's mutable facts, for edit, delete and moderation.
   * @param id - the topic id.
   * @returns the facts, or `undefined`.
   */
  topicFacts(id: TopicId): Promise<TopicFacts | undefined>
  /**
   * Apply an edit: replace body fields and the whole tag set.
   * @param id - the topic id.
   * @param patch - the fields to write.
   * @returns the updated facts.
   */
  editTopic(id: TopicId, patch: TopicEdit): Promise<TopicFacts>
  /**
   * Soft-delete a topic and settle its consequences in one transaction: status,
   * author counter rollback, bounty refund when unanswered, attachment
   * soft-delete, tag unbinding.
   *
   * 软删除一个话题并在同一个事务里结清后果：状态、作者计数回退、未采纳时的悬赏退回、附件软删除、
   * 标签解绑。
   * @param id - the topic id.
   * @param refund - points to return to the author, `0` when none.
   * @param rollbackCounter - whether the author's topic count must come down.
   * @returns the deleted facts.
   */
  removeTopic(id: TopicId, refund: number, rollbackCounter: boolean): Promise<TopicFacts>
  /**
   * Move a pending topic to published and add its author-counter contribution.
   * @param id - the topic id.
   * @returns the published facts.
   */
  approveTopic(id: TopicId): Promise<TopicFacts>
  /**
   * Set the pin flag.
   * @param id - the topic id.
   * @param sticky - the wanted state.
   * @returns the updated facts.
   */
  setSticky(id: TopicId, sticky: boolean): Promise<TopicFacts>
  /**
   * Set the recommendation flag.
   * @param id - the topic id.
   * @param recommend - the wanted state.
   * @returns the updated facts.
   */
  setRecommend(id: TopicId, recommend: boolean): Promise<TopicFacts>
  /**
   * Record that an answer was accepted, which moves the question to solved.
   * @param id - the topic id.
   * @param commentId - the accepted comment.
   * @param at - when it happened.
   * @returns the updated facts.
   */
  markSolved(id: TopicId, commentId: string, at: Timestamp): Promise<TopicFacts>
  /**
   * Clear an acceptance, returning the question to unsolved.
   * @param id - the topic id.
   * @returns the updated facts.
   */
  clearSolved(id: TopicId): Promise<TopicFacts>
  /**
   * Read one article's mutable facts.
   * @param id - the article id.
   * @returns the facts, or `undefined`.
   */
  articleFacts(id: ArticleId): Promise<ArticleFacts | undefined>
  /**
   * Soft-delete an article and roll back its author counter.
   * @param id - the article id.
   * @returns the deleted facts.
   */
  removeArticle(id: ArticleId): Promise<ArticleFacts>
  /**
   * Publish a pending article and add its author-counter contribution.
   * @param id - the article id.
   * @returns the published facts.
   */
  approveArticle(id: ArticleId): Promise<ArticleFacts>
  /**
   * Insert one article.
   *
   * `publish.md` §3 gives articles their own create path rather than a fourth topic kind:
   * an article has no category tree, no vote and no bounty, so its column set is different
   * enough that sharing the topic insert would mean filling six columns with zeroes on every
   * write and meaning none of them.
   * 插入一篇文章。`publish.md` §3 给文章独立的创建路径而不是话题的第四种类型：文章没有节点树、没有投票、没有悬赏，它的列集
   * 差异大到共用话题插入意味着每次写入都给六列填零、而其中没有一列有意义。
   * @param draft - the assembled article.
   * @returns what was written.
   */
  publishArticle(draft: ArticleDraft): Promise<ArticleFacts>

  /**
   * Apply one article edit.
   * @param id - the article id.
   * @param patch - the fields to write.
   * @returns the updated facts.
   */
  editArticle(id: ArticleId, patch: ArticleEdit): Promise<ArticleFacts>
}

/** Everything one article is made of, assembled before the write. 一篇文章的全部构成，写入前组装完成。 */
export interface ArticleDraft {
  readonly id: ArticleId
  readonly authorId: ActorId
  readonly title: string
  readonly summary: string
  readonly content: string
  readonly contentType: 'markdown' | 'html' | 'text'
  readonly cover?: string | undefined
  readonly sourceUrl?: string | undefined
  readonly status: ContentStatus
  readonly at: Timestamp
}

/** The fields one article edit may change. 一次文章编辑可改的字段。 */
export interface ArticleEdit {
  readonly title?: string | undefined
  readonly summary?: string | undefined
  readonly content?: string | undefined
  readonly cover?: string | undefined
  readonly sourceUrl?: string | undefined
}

/** The mutable facts of one topic, as moderation and editing read them. 一个话题的可变事实，供治理与编辑读取。 */
export interface TopicFacts {
  readonly id: TopicId
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly authorId: ActorId
  readonly status: ContentStatus
  readonly qaStatus: 'unsolved' | 'solved'
  readonly acceptedCommentId: string | null
  readonly bounty: number
  readonly tags: readonly string[]
  readonly categoryId: CategoryId
}

/** The fields one edit may change. 一次编辑可改的字段。 */
export interface TopicEdit {
  readonly categoryId: CategoryId
  readonly title?: string | undefined
  readonly content: string
  readonly hideContent?: string | undefined
  readonly tags: readonly string[]
  readonly attachmentIds: readonly string[]
}

/** The mutable facts of one article. 一篇文章的可变事实。 */
export interface ArticleFacts {
  readonly id: ArticleId
  readonly authorId: ActorId
  readonly status: ContentStatus
}
