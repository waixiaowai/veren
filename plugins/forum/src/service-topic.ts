/**
 * The service's topic write side beyond publishing: edit, sticky and recommend.
 *
 * `@veren/forum-publish`'s lifecycle owns the rules — who may edit, which states allow an
 * edit, which permission each flag needs. This module binds them to the site's store and
 * answers request-body shapes, so a rule never gets a second home here.
 *
 * 服务的发布之外的话题写侧：编辑、置顶与推荐。
 *
 * `@veren/forum-publish` 的生命周期拥有规则——谁能编辑、哪些状态可编辑、每个标记需要哪个权限码。本模块把它们绑到站点的
 * store 上并回答请求体形状，因此规则在这里不会有第二个家。
 *
 * @module @veren/forum/service-topic
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import { editTopic, setTopicRecommend, setTopicSticky } from '@veren/forum-publish'
import { domainError, type CategoryId, type TopicId } from '@veren/forum-domain'
import { createPublishStore } from './publish-store.ts'

/**
 * Read one request body as a plain record.
 * @param body - the parsed body.
 * @returns the record.
 */
function fieldsOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}

/**
 * Edit one topic: the author or a moderator, and only in a state that allows an edit.
 *
 * The category is preserved from the stored facts when the body omits it, because `TopicEdit`
 * requires one and an edit that silently moved a topic to a default node would be worse than
 * refusing.
 * 编辑一条话题：作者或管理者，且只在允许编辑的状态下。请求体省略节点时沿用已存的节点，因为 `TopicEdit` 要求一个，而
 * 一次悄悄把话题挪到默认节点的编辑比拒绝更糟。
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param principal - who edits.
 * @param id - the topic id.
 * @param body - the request body.
 * @returns the updated facts.
 */
export async function editTopicOver(
  source: DataSource | undefined,
  config: ConfigService,
  principal: Principal | null,
  id: string,
  body: unknown,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const store = createPublishStore(() => source, () => Date.now())
  void config
  const facts = await store.topicFacts(id as TopicId)
  if (facts === undefined) throw domainError('话题不存在')
  const fields = fieldsOf(body)
  const text = (key: string): string | undefined => (typeof fields[key] === 'string' ? fields[key] as string : undefined)
  // 缺省的字段沿用已存的值，而不是留空：一次只改正文的编辑不该要求调用方把标题、正文、标签全部重发一遍。
  // 这与「缺失表示不要动」是同一套语义，也正是部分更新该有的行为。
  // An omitted field keeps its stored value rather than going blank: an edit that only touches
  // the body must not require the caller to resend the title, body and tags. This is the same
  // "absent means leave alone" rule a partial update should follow.
  const stored = await storedTextOf(source, id)
  return await editTopic(store, {
    principal,
    topicId: id as TopicId,
    edit: {
      categoryId: (text('categoryId') ?? String(facts.categoryId)) as CategoryId,
      title: text('title') ?? stored.title,
      content: text('content') ?? stored.content,
      tags: Array.isArray(fields.tags) ? fields.tags.filter((tag): tag is string => typeof tag === 'string') : facts.tags,
      attachmentIds: Array.isArray(fields.attachmentIds)
        ? fields.attachmentIds.filter((item): item is string => typeof item === 'string')
        : [],
      ...text('hideContent') === undefined ? {} : { hideContent: text('hideContent') },
    },
  })
}

/**
 * Read a topic's stored title and body, for the fields an edit omitted.
 * @param source - the open data source.
 * @param id - the topic id.
 * @returns the stored text.
 */
async function storedTextOf(
  source: DataSource | undefined,
  id: string,
): Promise<{ readonly title: string, readonly content: string }> {
  const manager = source?.manager
  if (manager === undefined) return { title: '', content: '' }
  const row = await manager.findOne('Topic', { where: { id } as never })
  const stored = row as { title?: unknown, content?: unknown } | null | undefined
  return { title: String(stored?.title ?? ''), content: String(stored?.content ?? '') }
}

/**
 * Set or clear one display flag, which needs its own permission code.
 * @param source - the open data source.
 * @param principal - who acts.
 * @param id - the topic id.
 * @param flag - which flag.
 * @param body - the request body carrying the wanted state.
 * @returns the updated facts.
 */
export async function setFlagOver(
  source: DataSource | undefined,
  principal: Principal | null,
  id: string,
  flag: 'sticky' | 'recommend',
  body: unknown,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const store = createPublishStore(() => source, () => Date.now())
  const fields = fieldsOf(body)
  // 缺省视为「开启」：一条 `POST /sticky/:id` 请求本身就是「置顶」的意思，带 `{value:false}` 才是取消。
  // Absent means "turn on": a `POST /sticky/:id` request is itself the intent to pin, and
  // `{value:false}` is how it is cleared.
  const wanted = fields.value !== false
  return flag === 'sticky'
    ? await setTopicSticky(store, { principal, topicId: id as TopicId, sticky: wanted })
    : await setTopicRecommend(store, { principal, topicId: id as TopicId, recommend: wanted })
}
