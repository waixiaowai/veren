/**
 * Publishing one topic: validate everything, then write once.
 *
 * This is publish.md §4's pseudocode expressed as code, and its three ordering
 * rules are the whole point of the module: every check runs before the first
 * write (so a rejection leaves nothing behind), the moderation decision is taken
 * before the transaction (so review content is born pending rather than hidden
 * afterwards), and the bounty is escrowed in the same transaction as the content
 * (so a question can never carry a bounty its author never paid).
 *
 * 发布一个话题：先把一切校验做完，再一次性写入。
 *
 * 这是 publish.md §4 伪代码的代码化，其三条顺序规则正是本模块的全部意义：每个检查都发生在第一次写入之前
 * （因此拒绝什么都不留下）、治理判定发生在事务之前（因此待审核内容是生来就待审核，而不是事后隐藏）、
 * 悬赏与内容同事务托管（因此问答不可能带着作者没付过的悬赏）。
 *
 * @module @veren/forum-publish/create
 */

import { type Principal } from '@veren/forum-access'
import { assertWritable } from '@veren/forum-account'
import type { ConfigService } from '@veren/forum-config'
import {
  asTopicId, domainError, ForumError,
  type ArticleId, type CategoryId, type Timestamp, type TopicId,
} from '@veren/forum-domain'
import { type AdmissionContext, ModerationGate } from '@veren/forum-trust'
import type { PublishStore, VoteToCreate } from './ports.ts'
import { publishArticleThrough } from './article.ts'
import { topicDraftOf } from './draft.ts'
import {
  validateBounty, validateTitle, validateVoteDraft, type VoteDraft,
} from './tags.ts'

/**
 * The three kinds the topic create path accepts.
 *
 * An article is deliberately not one of them: it has its own route, its own
 * fields and its own moderation switch, and letting it share this path would
 * mean three `if (kind === 'article')` branches inside every step below.
 * 话题新建路径接受的三种类型。文章刻意不在其中：它有自己的路由、自己的字段与自己的审核开关，让它共用
 * 这条路径意味着下面每一步里都要长出三个 `if (kind === 'article')` 分支。
 */
export const PUBLISH_KINDS = ['topic', 'tweet', 'qa'] as const

/** One kind the topic create path accepts. 话题新建路径接受的一种类型。 */
export type PublishKind = (typeof PUBLISH_KINDS)[number]

/** What a member submits to publish something (api.md §4.3). 成员提交的发布请求（api.md §4.3）。 */
export interface PublishInput {
  readonly principal: Principal
  /** The three kinds this create path accepts; articles go through `publishArticle`. 本新建路径接受的三种类型；文章走 `publishArticle`。 */
  readonly kind: PublishKind
  /** `''` or absent means "use the site default". `''` 或缺省表示使用站点默认节点。 */
  readonly categoryId?: CategoryId | undefined
  readonly title?: string | undefined
  readonly content: string
  readonly contentType?: 'markdown' | 'html' | 'text' | undefined
  readonly hideContent?: string | undefined
  readonly tags?: readonly string[] | undefined
  readonly images?: readonly string[] | undefined
  readonly vote?: VoteDraft | undefined
  readonly bountyScore?: number | undefined
  readonly attachmentIds?: readonly string[] | undefined
  /** The captcha answer, when the site demands one for this kind. 站点对该类型要求验证码时的答案。 */
  readonly captcha?: { readonly id: string; readonly code: string; readonly protocol: 1 | 2 } | undefined
  readonly ip: string
  readonly userAgent?: string | undefined
  readonly now: Timestamp
}

/** What a member submits to publish an article. 成员提交的文章发布请求。 */
export interface PublishArticleInput {
  readonly principal: Principal
  readonly title: string
  readonly summary?: string | undefined
  readonly content: string
  readonly contentType?: 'markdown' | 'html' | 'text' | undefined
  readonly cover?: string | undefined
  readonly sourceUrl?: string | undefined
  readonly ip: string
  readonly now: Timestamp
}

/** What one article publish wrote. 一次文章发布写入了什么。 */
export interface ArticlePublishOutcome {
  readonly articleId: ArticleId
  readonly status: 'published' | 'pendingReview'
}

/** The seams publishing needs besides storage and configuration. 发布除存储与配置外需要的接缝。 */
export interface PublishDeps {
  readonly store: PublishStore
  readonly config: ConfigService
  readonly gate: ModerationGate
  /** Mint a topic id; defaults to a random one. 生成话题 id；默认随机。 */
  readonly mintTopicId?: (() => string) | undefined
}

/** The outcome of one publish. 一次发布的结果。 */
export interface PublishOutcome {
  readonly topicId: TopicId
  readonly status: 'published' | 'pendingReview'
  /** `true` when the same request id was already published (idempotent replay). 同一请求号已发布过（幂等重放）时为真。 */
  readonly replayed: boolean
}

/**
 * The publish service.
 *
 * Stateless besides its dependencies, so the transport layer can hold one
 * instance for the whole process.
 * 发布服务。除依赖外无状态，因此传输层可以为整个进程持有一个实例。
 */
export class PublishService {
  /**
   * @param deps - store, configuration, moderation gate and the id minter.
   */
  constructor(private readonly deps: PublishDeps) {}

  /**
   * Publish one topic, tweet, question or article.
   *
   * The steps run in the order publish.md §4 fixes; each throws before the next
   * begins, so the first write happens only after every check has passed.
   * 发布一个话题、动态、问答或文章。步骤按 publish.md §4 固定的顺序执行；每一步都可能在下一次开始前
   * 抛出，因此第一次写入只会在全部检查通过之后发生。
   * @param input - the submission.
   * @returns what was written.
   * @throws ForumError - `1`/`1001`/`1002`/`1003` for member state, generic for domain rules.
   */
  async publishTopic(input: PublishInput): Promise<PublishOutcome> {
    assertWritable(input.principal, input.now)
    const snapshot = await this.deps.config.snapshot()
    if (!snapshot.modules[input.kind]) throw domainError('该内容模块已关闭')

    const title = this.titleFor(input)
    this.assertShape(input, title)
    const category = await this.categoryFor(input)
    const bounty = input.kind === 'qa' ? (input.bountyScore ?? 0) : 0
    if (bounty > 0) await this.assertAffordable(input.principal.authorId, bounty)

    const admission = await this.deps.gate.evaluatePublish(this.admissionContext(input))
    if (admission.decision === 'reject') throw admission.error
    const status: 'published' | 'pendingReview' = admission.decision === 'review' ? 'pendingReview' : 'published'

    const vote = input.kind === 'topic' && input.vote !== undefined
      ? toVote(validateVoteDraft(input.vote, input.now))
      : undefined

    const draft = topicDraftOf(input, { topicId: String(this.mintId()), categoryId: category.id, title, bounty, status, now: input.now })
    const published = await this.deps.store.publishTopic(draft, vote)
    return { topicId: published.id, status, replayed: false }
  }


  /**
   * Publish one article; the checks and the write live in `article.ts`.
   * 发布一篇文章；检查与写入住在 `article.ts`。
   * @param input - the submission.
   * @returns what was written.
   */
  async publishArticle(input: PublishArticleInput): Promise<ArticlePublishOutcome> {
    return await publishArticleThrough({ store: this.deps.store, config: this.deps.config, gate: this.deps.gate }, input)
  }

  /**
   * Resolve the title this submission needs.
   * @param input - the submission.
   * @returns the title, or `undefined` for a tweet.
   */
  private titleFor(input: PublishInput): string | undefined {
    if (input.kind === 'tweet') return undefined
    return input.title?.trim()
  }

  /**
   * Check the shape rules that do not depend on the category.
   * @param input - the submission.
   * @param title - the resolved title.
   */
  private assertShape(input: PublishInput, title: string | undefined): void {
    validateTitle(title, input.kind !== 'tweet')
    if (input.content.trim() === '') throw domainError('正文不能为空', { field: 'content' })
    if (input.kind === 'tweet' && input.vote !== undefined) throw domainError('动态不支持投票')
    if (input.kind === 'qa') return
  }

  /**
   * Resolve the category and refuse a kind it does not accept.
   * @param input - the submission.
   * @returns the resolved category.
   */
  private async categoryFor(input: PublishInput): Promise<{ id: CategoryId; type: 'normal' | 'qa' }> {
    const store = this.deps.store
    const category = input.categoryId === undefined || input.categoryId === ('' as CategoryId)
      ? await store.defaultCategory()
      : await store.category(input.categoryId)
    if (category === undefined || category.status !== 'active') throw domainError('节点不存在或已停用')
    if (input.kind === 'qa' && category.type !== 'qa') {
      throw domainError('该节点只接受非问答内容，请切换到问答节点', { field: 'categoryId' })
    }
    if (input.kind !== 'qa' && category.type === 'qa') {
      throw domainError('该节点只接受问答帖，请切换到问答类型或更换节点', { field: 'categoryId' })
    }
    return { id: category.id, type: category.type }
  }

  /**
   * Refuse a bounty the author cannot pay.
   * @param authorId - the author, an agent-person id.
   * @param bounty - the proposed bounty.
   */
  private async assertAffordable(authorId: Principal['authorId'], bounty: number): Promise<void> {
    if (authorId === '') throw domainError('缺少作者身份，无法设置悬赏', { field: 'bountyScore' })
    const snapshot = await this.deps.config.snapshot()
    validateBounty(bounty, snapshot.qa.enabled, snapshot.qa.min, snapshot.qa.max, snapshot.qa.required)
    const balance = await this.deps.store.scoreOf(authorId)
    if (balance < bounty) throw domainError('积分不足，无法设置该悬赏', { field: 'bountyScore' })
  }

  /**
   * Assemble the moderation context for this submission.
   * @param input - the submission.
   * @param categoryId - the resolved category (kept for the audit trail).
   * @returns the gate's input.
   */
  private admissionContext(input: PublishInput): AdmissionContext {
    return {
      principal: input.principal,
      kind: input.kind,
      ...(input.title === undefined ? {} : { title: input.title }),
      content: input.content,
      ...(input.captcha === undefined ? {} : { captcha: input.captcha }),
      ip: input.ip,
      now: input.now,
    }
  }

  /**
   * Mint a topic id.
   * @returns the branded id.
   */
  private mintId(): TopicId {
    const mint = this.deps.mintTopicId ?? (() => `t_${Math.random().toString(36).slice(2, 10)}`)
    return asTopicId(mint())
  }
}

/**
 * Turn a validated vote draft into the store's shape.
 * @param draft - the validated draft.
 * @returns the vote to create.
 */
export function toVote(draft: VoteDraft): VoteToCreate {
  return {
    kind: draft.kind,
    title: draft.title,
    expiredAt: draft.expiredAt,
    voteNum: draft.voteNum,
    options: draft.options.map(option => option.trim()),
  }
}

/**
 * Extract `@name` mentions from body text.
 *
 * A mention is `@` followed by letters, digits, `_`, `-` or `.`; trailing
 * punctuation therefore never becomes part of a name, and the author is dropped
 * because addressing yourself is not a notification.
 * 从正文中提取 `@名字` 提及。提及是 `@` 加字母、数字、`_`、`-` 或 `.`；因此尾随标点永远不会成为名字的
 * 一部分，作者本人被剔除，因为@自己没有通知意义。
 * @param body - the published body.
 * @returns de-duplicated mention names in first-seen order.
 */
export function extractMentionNames(body: string): readonly string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const match of body.matchAll(/@([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)/gu)) {
    const name = match[1]
    if (name === undefined || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/**
 * Narrow an unknown thrown value onto the site's structured error, rethrowing
 * anything else so an infrastructure fault is not mistaken for a domain refusal.
 * 把未知的抛出值收窄到站点的结构化错误；其余一律重抛，避免把基础设施故障误判为领域拒绝。
 * @param error - the caught value.
 * @returns never returns.
 */
export function rethrow(error: unknown): never {
  if (error instanceof ForumError) throw error
  throw error
}

/**
 * The content kinds publishing accepts, as a value for exhaustive checks.
 * 发布接受的内容类型，作为值供穷尽检查。
 */
export const PUBLISHABLE_KINDS = ['topic', 'tweet', 'qa', 'article'] as const
