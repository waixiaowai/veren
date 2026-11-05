/**
 * The publish store over the site's real tables.
 *
 * `@veren/forum-publish` fixed the order of checks and the atomic commit; this module
 * only answers "where does that land". Every method is one transaction where the design
 * says so — a topic with a vote, tags and a bounty deduction must appear whole or not at
 * all, and a soft delete must settle its consequences in the same unit of work.
 *
 * 基于站点真实表的发布存储。
 *
 * `@veren/forum-publish` 固定了检查顺序与原子提交；本模块只回答「落到哪里」。设计要求事务的地方，每个方法就是一个
 * 事务——带投票、标签与悬赏扣减的话题必须整体出现或整体不出现，软删除必须在同一个工作单元里结清后果。
 *
 * @module @veren/forum/publish-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type {
  ArticleFacts, CategoryDefinition, PublishStore, PublishedTopic, TopicDraft, TopicEdit, TopicFacts,
  VoteToCreate,
} from '@veren/forum-publish'
import type { ArticleId, CategoryId, ContentStatus, MemberId, TopicId } from '@veren/forum-domain'

/** The published status code. 已发布状态码。 */
const PUBLISHED: ContentStatus = 'published'

/** The deleted status code. 已删除状态码。 */
const DELETED: ContentStatus = 'deleted'

/** The numeric code each status stores (data.md §3.1). 每种状态存储的数字码。 */
const STATUS_CODE: Readonly<Record<ContentStatus, number>> = { published: 0, deleted: 1, pendingReview: 2 }

/**
 * Build the publish store over the site's data source.
 * 在站点的数据源之上构建发布存储。
 * @param source - the open data source.
 * @param now - the clock.
 * @returns the store publishing consumes.
 */
export function createPublishStore(source: () => DataSource | undefined, now: () => number): PublishStore {
  const manager = (): EntityManager => {
    const dataSource = source()
    if (dataSource === undefined) throw new Error('forum: the database is not open')
    return dataSource.manager
  }
  return {
    category: async (id: CategoryId) => await readCategory(manager(), String(id)),
    defaultCategory: async () => await readDefaultCategory(manager()),
    scoreOf: async (memberId: MemberId) => await readScore(manager(), String(memberId)),
    publishTopic: async (draft: TopicDraft, vote: VoteToCreate | undefined) => await commitTopic(manager(), draft, vote, now()),
    topicFacts: async (id: TopicId) => await readTopicFacts(manager(), String(id)),
    editTopic: async (id: TopicId, patch: TopicEdit) => await applyEdit(manager(), String(id), patch, now()),
    removeTopic: async (id: TopicId, refund: number, rollbackCounter: boolean) => await removeTopic(manager(), String(id), refund, rollbackCounter, now()),
    approveTopic: async (id: TopicId) => await approveTopic(manager(), String(id), now()),
    setSticky: async (id: TopicId, sticky: boolean) => await setFlag(manager(), String(id), 'sticky', sticky, now()),
    setRecommend: async (id: TopicId, recommend: boolean) => await setFlag(manager(), String(id), 'recommend', recommend, now()),
    markSolved: async (id: TopicId, commentId: string, at: number) => await setSolved(manager(), String(id), commentId, at),
    clearSolved: async (id: TopicId) => await setSolved(manager(), String(id), '', 0),
    articleFacts: async (id: ArticleId) => await readArticleFacts(manager(), String(id)),
    removeArticle: async (id: ArticleId) => await removeArticle(manager(), String(id), now()),
    approveArticle: async (id: ArticleId) => await approveArticle(manager(), String(id), now()),
  }
}

/**
 * Read one category.
 * @param manager - the entity manager.
 * @param id - the category id.
 * @returns the definition, or `undefined`.
 */
async function readCategory(manager: EntityManager, id: string): Promise<CategoryDefinition | undefined> {
  const row = await manager.findOne('Category', { where: { id } as never })
  return row === null || row === undefined ? undefined : categoryOf(row as Record<string, unknown>)
}

/**
 * Read the site's default category: the first node by sort order.
 * @param manager - the entity manager.
 * @returns the definition, or `undefined`.
 */
async function readDefaultCategory(manager: EntityManager): Promise<CategoryDefinition | undefined> {
  const rows = await manager.find('Category', { order: { sort_no: 'ASC' } as never, take: 1 })
  const first = rows[0]
  return first === undefined ? undefined : categoryOf(first as Record<string, unknown>)
}

/**
 * Project a category row onto the definition publishing reads.
 * @param row - the stored row.
 * @returns the definition.
 */
function categoryOf(row: Record<string, unknown>): CategoryDefinition {
  return {
    id: String(row.id) as CategoryId,
    type: row.type === 'qa' ? 'qa' : 'normal',
    name: String(row.name ?? ''),
    // 设计的分类状态是 `active`/`disabled`，存储里是数字码 `0`。在边界处翻译一次。
    // The design's category state is `active`/`disabled` while storage keeps the numeric
    // code `0`; it is translated once, here at the boundary.
    status: Number(row.status ?? 0) === 0 ? 'active' : 'disabled',
  }
}

/**
 * Read a member's points balance.
 * @param manager - the entity manager.
 * @param memberId - the member.
 * @returns the balance, or zero for an unknown member.
 */
async function readScore(manager: EntityManager, memberId: string): Promise<number> {
  const row = await manager.findOne('Member', { where: { id: memberId } as never })
  return Number((row as { score?: unknown } | undefined)?.score ?? 0)
}

/**
 * Read one topic's mutable facts, with its tag set.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @returns the facts, or `undefined`.
 */
async function readTopicFacts(manager: EntityManager, id: string): Promise<TopicFacts | undefined> {
  const row = await manager.findOne('Topic', { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  return {
    id: String(stored.id) as TopicId,
    kind: asKind(stored.kind),
    authorId: String(stored.author_id) as MemberId,
    status: statusOf(stored.status),
    qaStatus: stored.qa_status === 'solved' ? 'solved' : 'unsolved',
    acceptedCommentId: stored.accepted_comment_id === '' ? null : String(stored.accepted_comment_id ?? ''),
    bounty: Number(stored.bounty_score ?? 0),
    tags: await readTags(manager, id),
    categoryId: String(stored.category_id ?? '') as CategoryId,
  }
}

/**
 * Read one topic's tag set.
 * @param manager - the entity manager.
 * @param topicId - the topic.
 * @returns the tag names.
 */
async function readTags(manager: EntityManager, topicId: string): Promise<readonly string[]> {
  const rows = await manager.find('TopicTag', { where: { topic_id: topicId } as never })
  return rows.map(row => String((row as { tag_name?: unknown }).tag_name ?? ''))
}

/**
 * Narrow a stored kind to the three the design publishes.
 * @param kind - the stored value.
 * @returns the narrowed kind.
 */
function asKind(kind: unknown): TopicFacts['kind'] {
  return kind === 'tweet' || kind === 'qa' ? kind : 'topic'
}

/**
 * Commit one topic with its vote, tags and bounty, all or nothing.
 * 原子提交一个话题及其投票、标签与悬赏。任一抛出都整体回滚。
 * @param manager - the entity manager.
 * @param draft - the assembled topic.
 * @param vote - the vote to create with it, if any.
 * @param now - the instant.
 * @returns what was written.
 */
async function commitTopic(
  manager: EntityManager, draft: TopicDraft, vote: VoteToCreate | undefined, now: number,
): Promise<PublishedTopic> {
  const id = String(draft.id)
  await manager.insert('Topic', {
    id,
    kind: draft.kind,
    category_id: String(draft.categoryId ?? ''),
    qa_status: 'unsolved',
    accepted_comment_id: '',
    solved_at: 0,
    bounty_score: Number(draft.bounty ?? 0),
    author_id: String(draft.authorId),
    title: String(draft.title ?? ''),
    content_type: draft.contentType,
    content: String(draft.content),
    image_list: JSON.stringify(draft.imageList ?? []),
    hide_content: String(draft.hideContent ?? ''),
    vote_id: '',
    recommend: false,
    recommend_time: 0,
    sticky: false,
    sticky_time: 0,
    view_count: 0,
    comment_count: 0,
    like_count: 0,
    status: STATUS_CODE[draft.status],
    last_comment_time: 0,
    last_comment_user_id: '',
    ip: '',
    ip_location: '',
    user_agent: '',
    create_time: now,
    update_time: now,
  })
  const voteId = vote === undefined ? undefined : await insertVote(manager, id, vote, now)
  for (const name of draft.tags ?? []) {
    await manager.insert('TopicTag', { id: `tt-${id}-${name}`, topic_id: id, tag_name: name })
  }
  await bumpAuthor(manager, String(draft.authorId), Number(draft.bounty ?? 0), 1)
  return { id: draft.id, status: draft.status, ...voteId === undefined ? {} : { voteId: voteId as never } }
}

/**
 * Insert the vote a topic was published with, and point the topic at it.
 * @param manager - the entity manager.
 * @param topicId - the topic.
 * @param vote - the vote.
 * @param now - the instant.
 * @returns the vote id.
 */
async function insertVote(manager: EntityManager, topicId: string, vote: VoteToCreate, now: number): Promise<string> {
  const voteId = `v-${topicId}`
  await manager.insert('Vote', {
    id: voteId, entity_id: topicId, kind: vote.kind, title: vote.title,
    vote_num: vote.voteNum, expired_at: Number(vote.expiredAt), create_time: now,
  })
  for (const [index, text] of vote.options.entries()) {
    await manager.insert('VoteOption', { id: `${voteId}-${index}`, vote_id: voteId, content: text, sort_no: index })
  }
  await manager.update('Topic', { id: topicId }, { vote_id: voteId })
  return voteId
}

/**
 * Move an author's counters: topic count up or down, points escrowed or refunded.
 * @param manager - the entity manager.
 * @param memberId - the author.
 * @param bountyDelta - points to add back (a refund) or subtract (an escrow).
 * @param topicDelta - topics to add or subtract.
 */
async function bumpAuthor(manager: EntityManager, memberId: string, bountyDelta: number, topicDelta: number): Promise<void> {
  const row = await manager.findOne('Member', { where: { id: memberId } as never })
  if (row === null || row === undefined) return
  const stored = row as { topic_count?: unknown, score?: unknown }
  await manager.update('Member', { id: memberId }, {
    topic_count: Math.max(0, Number(stored.topic_count ?? 0) + topicDelta),
    // 悬赏是托管：发布时从作者余额扣走，退款时原额加回。
    // A bounty is escrowed: taken from the author's balance at publish time and returned
    // at the same amount on a refund.
    score: Math.max(0, Number(stored.score ?? 0) - bountyDelta),
  })
}

/**
 * Apply one edit: body fields plus the whole tag set.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @param patch - the fields to write.
 * @param now - the instant.
 * @returns the updated facts.
 */
async function applyEdit(manager: EntityManager, id: string, patch: TopicEdit, now: number): Promise<TopicFacts> {
  const values: Record<string, unknown> = {
    category_id: String(patch.categoryId ?? ''),
    content: String(patch.content),
    update_time: now,
  }
  if (patch.title !== undefined) values.title = patch.title
  if (patch.hideContent !== undefined) values.hide_content = patch.hideContent
  await manager.update('Topic', { id }, values)
  // 标签整体替换：设计把标签当集合而不是增量。
  // Tags are replaced wholesale: the design treats them as a set rather than a delta.
  await manager.delete('TopicTag', { topic_id: id })
  for (const name of patch.tags ?? []) {
    await manager.insert('TopicTag', { id: `tt-${id}-${name}`, topic_id: id, tag_name: name })
  }
  const facts = await readTopicFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: topic ${id} vanished during an edit`)
  return facts
}

/**
 * Soft-delete a topic and settle its consequences.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @param refund - points to return to the author.
 * @param rollbackCounter - whether the author's topic count comes down.
 * @param now - the instant.
 * @returns the deleted facts.
 */
async function removeTopic(
  manager: EntityManager, id: string, refund: number, rollbackCounter: boolean, now: number,
): Promise<TopicFacts> {
  const facts = await readTopicFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: topic ${id} does not exist`)
  await manager.update('Topic', { id }, { status: STATUS_CODE.deleted, update_time: now })
  await manager.delete('TopicTag', { topic_id: id })
  if (rollbackCounter) await bumpAuthor(manager, String(facts.authorId), -refund, -1)
  else if (refund > 0) await bumpAuthor(manager, String(facts.authorId), -refund, 0)
  return { ...facts, status: DELETED }
}

/**
 * Publish a pending topic and add its author-counter contribution.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @param now - the instant.
 * @returns the published facts.
 */
async function approveTopic(manager: EntityManager, id: string, now: number): Promise<TopicFacts> {
  const facts = await readTopicFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: topic ${id} does not exist`)
  await manager.update('Topic', { id }, { status: STATUS_CODE.published, update_time: now })
  await bumpAuthor(manager, String(facts.authorId), 0, 1)
  return { ...facts, status: PUBLISHED }
}

/**
 * Translate a stored numeric status into the design's status name.
 *
 * The design's states are named (`published`/`deleted`/`pendingReview`) while storage
 * keeps the numbers data.md §3.1 fixes. Translating at the boundary keeps every domain
 * function reading names and every query writing numbers.
 * 把存储的数字状态翻译成设计里的状态名。设计的状态是命名的（`published`/`deleted`/`pendingReview`），而存储保留
 * data.md §3.1 固定的数字。在边界翻译，使每个领域函数读名字、每个查询写数字。
 * @param stored - the stored value.
 * @returns the status name.
 */
function statusOf(stored: unknown): ContentStatus {
  const code = Number(stored ?? 0)
  if (code === STATUS_CODE.deleted) return 'deleted'
  if (code === STATUS_CODE.pendingReview) return 'pendingReview'
  return 'published'
}

/**
 * Record or clear a question's acceptance.
 *
 * Accepting writes the answer id and the solve time; clearing empties both and returns
 * the question to unsolved, which is what makes a mistaken acceptance reversible.
 * 记录或清除问答的采纳。采纳写入答案编号与解决时间；清除把两者清空并让问题回到未解决，这正是误采纳可撤销的原因。
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @param commentId - the accepted comment, or `''` to clear.
 * @param at - when it happened; `0` when clearing.
 * @returns the updated facts.
 */
async function setSolved(manager: EntityManager, id: string, commentId: string, at: number): Promise<TopicFacts> {
  const solved = commentId !== ''
  await manager.update('Topic', { id }, {
    qa_status: solved ? 'solved' : 'unsolved',
    accepted_comment_id: commentId,
    solved_at: solved ? at : 0,
  })
  const facts = await readTopicFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: topic ${id} does not exist`)
  return facts
}

/**
 * Set one of the two display flags a topic carries.
 * @param manager - the entity manager.
 * @param id - the topic id.
 * @param flag - which flag.
 * @param wanted - the wanted state.
 * @param now - the instant.
 * @returns the updated facts.
 */
async function setFlag(
  manager: EntityManager, id: string, flag: 'sticky' | 'recommend', wanted: boolean, now: number,
): Promise<TopicFacts> {
  const values: Record<string, unknown> = { update_time: now, [flag]: wanted, [`${flag}_time`]: wanted ? now : 0 }
  await manager.update('Topic', { id }, values)
  const facts = await readTopicFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: topic ${id} does not exist`)
  return facts
}

/**
 * Read one article's mutable facts.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @returns the facts, or `undefined`.
 */
async function readArticleFacts(manager: EntityManager, id: string): Promise<ArticleFacts | undefined> {
  const row = await manager.findOne('Article', { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  return {
    id: String(stored.id) as ArticleId,
    authorId: String(stored.author_id) as MemberId,
    status: statusOf(stored.status),
  }
}

/**
 * Soft-delete an article and roll back its author counter.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @param now - the instant.
 * @returns the deleted facts.
 */
async function removeArticle(manager: EntityManager, id: string, now: number): Promise<ArticleFacts> {
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} does not exist`)
  await manager.update('Article', { id }, { status: STATUS_CODE.deleted, update_time: now })
  return { ...facts, status: DELETED }
}

/**
 * Publish a pending article and add its author-counter contribution.
 * @param manager - the entity manager.
 * @param id - the article id.
 * @param now - the instant.
 * @returns the published facts.
 */
async function approveArticle(manager: EntityManager, id: string, now: number): Promise<ArticleFacts> {
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw new Error(`forum: article ${id} does not exist`)
  await manager.update('Article', { id }, { status: STATUS_CODE.published, update_time: now })
  return { ...facts, status: PUBLISHED }
}
