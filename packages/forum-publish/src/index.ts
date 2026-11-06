/**
 * The publish module: turning a submission into content with an owner, a
 * category, tags and an admission decision.
 *
 * publish.md's header gives this module one boundary: 它不决定内容是否合规（调用
 * trust），也不负责通知订阅者与发放奖励（只发出事件）. Both halves are respected
 * here by construction — the only admission logic this package contains is a call
 * to the moderation gate, and the only trace a publish leaves elsewhere is the
 * event the transport layer emits after the transaction commits.
 *
 * 发布模块：把一次提交变成有归属、有节点、有标签、有准入结论的内容。
 *
 * publish.md 章首给本模块一条边界：它不决定内容是否合规（调用 trust），也不负责通知订阅者与发放奖励
 * （只发出事件）。两半都由构造保证——本包里唯一的准入逻辑是调用治理门，而发布在别处留下的唯一痕迹是传输层
 * 在事务提交之后发出的事件。
 *
 * @module @veren/forum-publish
 */

export type {
  ArticleDraft, ArticleEdit, ArticleFacts, CategoryDefinition, PublishStore, PublishedTopic,
  TopicDraft, TopicEdit, TopicFacts, VoteToCreate,
} from './ports.ts'

export {
  BOUNTY_HARD_MAX, normalizeTag, normalizeTags, TAG_MAX_CHARS, TAG_MAX_COUNT, TITLE_MAX_CHARS,
  validateBounty, validateTitle, validateVoteDraft, VOTE_MAX_OPTIONS, VOTE_MIN_OPTIONS,
  VOTE_OPTION_MAX_CHARS, VOTE_TITLE_MAX_CHARS, type VoteDraft,
} from './tags.ts'

export type { ArticlePublishOutcome, PublishArticleInput, PublishDeps, PublishInput, PublishOutcome } from './create.ts'
export { extractMentionNames, PUBLISHABLE_KINDS, PUBLISH_KINDS, PublishService, rethrow, toVote, type PublishKind } from './create.ts'

export type { Actor } from './lifecycle.ts'
export {
  actorKindOf, approveArticle, approveTopic, asArticle, editTopic, refundableBounty, rejectTopic,
  removeArticle, removeTopic, setTopicRecommend, setTopicSticky,
} from './lifecycle.ts'
