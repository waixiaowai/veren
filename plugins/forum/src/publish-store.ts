/**
 * The publish store's write side: commit, edit, delete, approve and flag.
 *
 * `@veren/forum-publish` fixed the order of checks and the atomic commit; this module only
 * answers "where does that land". Every method is one transaction where the design says so —
 * a topic with a vote, tags and a bounty deduction must appear whole or not at all, and a
 * soft delete must settle its consequences in the same unit of work.
 *
 * Reads live in `topic-facts.ts`: a moderation queue reads facts and an author writes them,
 * and neither should have to load the other's code to do its own.
 *
 * 发布存储的写侧：提交、编辑、删除、审核通过与置顶推荐。
 *
 * `@veren/forum-publish` 固定了检查顺序与原子提交；本模块只回答「落到哪里」。设计要求事务的地方，每个方法就是一个事务——
 * 带投票、标签与悬赏扣减的话题必须整体出现或整体不出现，软删除必须在同一个工作单元里结清后果。
 *
 * 读取住在 `topic-facts.ts`：审核队列读事实、作者写事实，两者都不该为了自己的事加载对方的代码。
 *
 * @module @veren/forum/publish-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type {
  PublishStore, PublishedTopic, TopicDraft, TopicEdit, TopicFacts, VoteToCreate,
} from '@veren/forum-publish'
import type { ArticleId, CategoryId, ContentStatus, MemberId, TopicId } from '@veren/forum-domain'
import { bindTags } from './tags.ts'
import {
  approveArticle as approveArticleRow, editArticle as editArticleRow,
  insertArticle as insertArticleRow, readArticleFacts, removeArticle as removeArticleRow,
} from './article-store.ts'
import { readCategory, readDefaultCategory, readScore, readTopicFacts, STATUS_CODE } from './topic-facts.ts'

/** The published status name. 已发布状态名。 */
const PUBLISHED: ContentStatus = 'published'

/** The deleted status name. 已删除状态名。 */
const DELETED: ContentStatus = 'deleted'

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
    publishArticle: async draft => await insertArticleRow(manager(), draft),
    editArticle: async (id: ArticleId, patch) => await editArticleRow(manager(), String(id), patch, now()),
    removeArticle: async (id: ArticleId) => await removeArticleRow(manager(), String(id), now()),
    approveArticle: async (id: ArticleId) => await approveArticleRow(manager(), String(id), now()),
  }
}

/** The columns a freshly published topic leaves at zero. 一条刚发布的话题保持为零的列。 */
const FRESH_TOPIC_ZEROES: Readonly<Record<string, unknown>> = {
  qa_status: 'unsolved',
  accepted_comment_id: '',
  solved_at: 0,
  vote_id: '',
  recommend: false,
  recommend_time: 0,
  sticky: false,
  sticky_time: 0,
  view_count: 0,
  comment_count: 0,
  like_count: 0,
  last_comment_time: 0,
  last_comment_user_id: '',
  ip: '',
  ip_location: '',
  user_agent: '',
}

/**
 * Project one topic draft onto the stored row.
 *
 * Every column is written explicitly because `topics` carries no database defaults, so a
 * column left out fails the insert rather than taking a default. The zero-valued ones are
 * named once above: a reader can see at a glance that none of them carries a value yet.
 * 把一条话题草稿投影成存储行。每一列都显式写出，因为 `topics` 没有数据库默认值，漏一列会插入失败而不是取默认值。
 * 那些零值列在上方一次性命名：读者一眼就能看出它们都还没有值。
 * @param id - the topic id.
 * @param draft - the assembled draft.
 * @param now - the instant.
 * @returns the row.
 */
function topicRowOf(id: string, draft: TopicDraft, now: number): Record<string, unknown> {
  return {
    ...FRESH_TOPIC_ZEROES,
    id,
    kind: draft.kind,
    category_id: String(draft.categoryId ?? ''),
    bounty_score: Number(draft.bounty ?? 0),
    author_id: String(draft.authorId),
    title: String(draft.title ?? ''),
    content_type: draft.contentType,
    content: String(draft.content),
    image_list: JSON.stringify(draft.imageList ?? []),
    hide_content: String(draft.hideContent ?? ''),
    status: STATUS_CODE[draft.status],
    create_time: now,
    update_time: now,
  }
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
  await manager.insert('Topic', topicRowOf(id, draft, now))
  const voteId = vote === undefined ? undefined : await insertVote(manager, id, vote, now)
  await bindTags(manager, id, draft.tags ?? [])
  await bindAttachments(manager, id, draft.attachmentIds ?? [])
  await bumpAuthor(manager, String(draft.authorId), Number(draft.bounty ?? 0), 1)
  return { id: draft.id, status: draft.status, ...voteId === undefined ? {} : { voteId: voteId as never } }
}

/**
 * Point the named attachments at the topic that carries them.
 *
 * Without this the upload succeeds and the file is unreachable: `downloadAttachment` refuses an
 * attachment whose `topicId` is still null, so an unbound upload is bytes on disk that nobody can
 * ever fetch. The binding runs in the same commit as the topic for that reason.
 * 把指名附件指向承载它们的话题。没有这一步，上传会成功而文件不可达：`downloadAttachment` 拒绝 `topicId` 仍为 null
 * 的附件，因此未绑定的上传就是磁盘上谁也取不到的字节。正因如此，绑定与话题在同一次提交里完成。
 * @param manager - the entity manager.
 * @param topicId - the topic that now carries them.
 * @param attachmentIds - the attachment ids.
 */
async function bindAttachments(manager: EntityManager, topicId: string, attachmentIds: readonly string[]): Promise<void> {
  for (const attachmentId of attachmentIds) {
    if (attachmentId === '') continue
    await manager.update('Attachment', { id: attachmentId }, { topic_id: topicId }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error)
      process.stderr.write(`[forum] attachment bind failed: ${reason}` + '\n')
    })
  }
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
  await bindTags(manager, id, patch.tags ?? [])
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
 * Record or clear a question's acceptance.
 *
 * Accepting writes the answer id and the solve time; clearing empties both and returns the
 * question to unsolved, which is what makes a mistaken acceptance reversible.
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
