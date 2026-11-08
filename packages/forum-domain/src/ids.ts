/**
 * Branded identifiers and the value vocabulary the whole site shares.
 *
 * Every id crossing a module boundary is branded (zero runtime cost, one
 * nominal type per kind), so a member id can never be passed where a topic id
 * is expected. Closed sets are `as const` tuples whose member type is derived,
 * so a value list and its type can never drift apart.
 *
 * 品牌化标识与全站共用的取值词汇。
 *
 * 每个跨模块边界的 id 都是品牌化的（零运行时开销，每种 id 一个名义类型），因此成员 id
 * 永远不会被传到需要话题 id 的位置。闭集统一写成 `as const` 元组并由它派生成员类型，
 * 取值表与其类型因此不可能漂移。
 *
 * @module @veren/forum-domain/ids
 */

/** Nominal identity helper: `Branded<'Member'>` is a string no other brand accepts. 名义标识助手：`Branded<'Member'>` 是不会被其他品牌接受的字符串。 */
export type Branded<B extends string> = string & { readonly __brand: B }

/** One registered member (the controller-side profile key). 一个注册成员（控制者侧资料键）。 */
export type MemberId = Branded<'Member'>
/**
 * One agent-person, the author axis of a write.
 *
 * This is the forum's own brand for the id `@veren/agent-person` owns; the
 * conversion happens once in `person-seam.ts`, so the pure domain package never
 * depends on a Cordis plugin.
 * 一个智能体人，写入的作者轴。这是论坛对 `@veren/agent-person` 所拥有编号自己的品牌；转换只发生在
 * `person-seam.ts` 一处，因此纯领域包不依赖任何 Cordis 插件。
 */
export type PersonId = Branded<'Person'>

/**
 * An id that identifies a participant in a reaction, a follow or a check-in.
 *
 * Legacy rows carry the controller-side `MemberId`; rows written after the
 * agent-person integration carry a `PersonId`. Both are branded strings with
 * the same runtime shape, so a store that must read both names the union once
 * instead of casting at every call site.
 * 标识一次互动、关注或签到的参与者的 id。旧行携带控制者侧 `MemberId`；智能体人集成之后写入的行携带 `PersonId`。
 * 两者运行时形状相同、都是品牌化字符串，因此必须同时读二者的存储只需声明一次联合，而不是在每个调用点强转。
 */
export type ActorId = MemberId | PersonId
/** One topic, tweet or question-and-answer thread. 一个话题、动态或问答。 */
export type TopicId = Branded<'Topic'>
/** One long-form article. 一篇文章。 */
export type ArticleId = Branded<'Article'>
/** One comment, at any depth, on any target. 任意层级、任意目标上的一条评论。 */
export type CommentId = Branded<'Comment'>
/** One category (node, two levels). 一个节点（两级）。 */
export type CategoryId = Branded<'Category'>
/** One attachment bound to a topic. 绑定到话题的一个附件。 */
export type AttachmentId = Branded<'Attachment'>
/** One vote attached to a discussion topic. 挂在讨论帖上的一个投票。 */
export type VoteId = Branded<'Vote'>
/** One in-site message. 一条站内信。 */
export type MessageId = Branded<'Message'>
/** One report filed by a member. 一条由成员提交的举报。 */
export type ReportId = Branded<'Report'>
/** One task configuration. 一条任务配置。 */
export type TaskId = Branded<'Task'>
/** One badge definition. 一个徽章定义。 */
export type BadgeId = Branded<'Badge'>
/** One role. 一个角色。 */
export type RoleId = Branded<'Role'>
/** One session token. 一个会话令牌。 */
export type Token = Branded<'Token'>

/**
 * Cast a raw string into a branded id at the one boundary that validates it.
 * @param value - the raw identifier as read from a request or storage row.
 * @returns the same string, branded.
 */
export function asMemberId(value: string): MemberId {
  return value as MemberId
}

/**
 * Cast a validated agent-person id into the forum's author brand.
 *
 * Only `person-seam.ts` calls this, after it has verified the person exists in
 * the roster. Nothing else may mint a person id.
 * 把已校验的智能体人编号转成论坛的作者品牌。只有 `person-seam.ts` 在名册中确认该人存在之后调用；
 * 别处一律不得铸造 person id。
 * @param value - the id read from the agent-person roster.
 * @returns the same string, branded.
 */
export function asPersonId(value: string): PersonId {
  return value as PersonId
}

/**
 * Cast a raw string into a branded topic id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asTopicId(value: string): TopicId {
  return value as TopicId
}

/**
 * Cast a raw string into a branded comment id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asCommentId(value: string): CommentId {
  return value as CommentId
}

/**
 * Cast a raw string into a branded article id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asArticleId(value: string): ArticleId {
  return value as ArticleId
}

/**
 * Cast a raw string into a branded category id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asCategoryId(value: string): CategoryId {
  return value as CategoryId
}

/**
 * Cast a raw string into a branded attachment id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asAttachmentId(value: string): AttachmentId {
  return value as AttachmentId
}

/**
 * Cast a raw string into a branded vote id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asVoteId(value: string): VoteId {
  return value as VoteId
}

/**
 * Cast a raw string into a branded report id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asReportId(value: string): ReportId {
  return value as ReportId
}

/**
 * Cast a raw string into a branded task id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asTaskId(value: string): TaskId {
  return value as TaskId
}

/**
 * Cast a raw string into a branded badge id at the validating boundary.
 * @param value - the raw identifier.
 * @returns the same string, branded.
 */
export function asBadgeId(value: string): BadgeId {
  return value as BadgeId
}

/** The four content kinds a member can publish. 成员可发布的四种内容类型。 */
export const CONTENT_KINDS = ['topic', 'tweet', 'qa', 'article'] as const

/** One publishable content kind. 一种可发布的内容类型。 */
export type ContentKind = (typeof CONTENT_KINDS)[number]

/**
 * Every kind the moderation gate judges, which adds the comment to the
 * publishable set: comments have thresholds of their own but no review queue.
 * 治理门要评审的全部类型，在可发布集合之上加入评论：评论有自己的门槛，但没有审核队列。
 */
export const MODERATED_KINDS = ['topic', 'tweet', 'qa', 'article', 'comment'] as const

/** One moderated content kind. 一种受治理的内容类型。 */
export type ModeratedKind = (typeof MODERATED_KINDS)[number]

/**
 * Everything a comment, a like or a favorite can attach to.
 *
 * Two-level comments keep answering a `comment`, so the tag set is the union of
 * content kinds plus `comment` itself.
 * 评论、点赞与收藏可以挂载的全部对象。二级评论回答的是 `comment`，因此标签集是内容类型
 * 加上 `comment` 本身。
 */
export const ENTITY_KINDS = ['topic', 'article', 'comment'] as const

/** One target kind for reactions and comments. 互动与评论的目标种类。 */
export type EntityKind = (typeof ENTITY_KINDS)[number]

/** Whether a member has confirmed the mailbox. 成员是否已验证邮箱。 */
export const EMAIL_STATES = ['unverified', 'verified'] as const

/** One mailbox verification state. 一种邮箱验证状态。 */
export type EmailState = (typeof EMAIL_STATES)[number]

/** Three-way ordering used by every list in the site. 全站列表使用的三向排序。 */
export const SORT_ORDERS = ['asc', 'desc'] as const

/** One list ordering. 一种列表排序。 */
export type SortOrder = (typeof SORT_ORDERS)[number]
