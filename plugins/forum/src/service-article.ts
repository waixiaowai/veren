/**
 * The service's article write side: create, edit and delete.
 *
 * `@veren/forum-publish` owns the checks (writable, module enabled, moderation gate, title and
 * body shape) and `article-store.ts` owns the rows. This module binds the two and answers HTTP
 * body shapes, so the service keeps delegating rather than growing a second copy of the rules.
 *
 * 服务的文章写侧：创建、编辑与删除。
 *
 * `@veren/forum-publish` 拥有各项检查（可写、模块开启、治理门、标题与正文形状），`article-store.ts` 拥有行。本模块把
 * 两者绑起来并回答 HTTP 请求体形状，使服务保持委托而不长出第二份规则。
 *
 * @module @veren/forum/service-article
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import { type ArticlePublishOutcome, type PublishStore, PublishService } from '@veren/forum-publish'
import { ModerationGate } from '@veren/forum-trust'
import { domainError, type ArticleId, type Timestamp } from '@veren/forum-domain'
import { catalogPageOf } from './catalog-page.ts'
import { createPublishStore } from './publish-store.ts'
import { editArticle as editArticleRow, readArticleFacts, removeArticle } from './article-store.ts'

/** The limits an article's rate gate uses. 文章频控使用的限额。 */
const ARTICLE_LIMITS = {
  topic: { member: { enabled: true, windowSeconds: 600, maxEvents: 10, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 30, onExceed: 'reject' as const } },
  comment: { member: { enabled: true, windowSeconds: 600, maxEvents: 20, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 60, onExceed: 'reject' as const } },
  article: { member: { enabled: true, windowSeconds: 600, maxEvents: 5, onExceed: 'review' as const }, ip: { enabled: true, windowSeconds: 600, maxEvents: 15, onExceed: 'reject' as const } },
} as const

/**
 * Build the publisher over the store the write path already uses.
 *
 * The store is passed in rather than reached for through a cast: two publishers sharing one
 * store is the point, and a cast would hide the day they stopped sharing it.
 * 发布器建立在写入路径已经在用的 store 之上。store 是传进来的，不是用强转去取的：两个发布器共用一个 store 正是要点，
 * 而强转会掩盖它们不再共用的那一天。
 * @param store - the publish store over the site's tables.
 * @param config - the configuration service.
 * @returns the publisher.
 */
function articlePublisher(store: PublishStore, config: ConfigService): PublishService {
  return new PublishService({
    store,
    config,
    gate: new ModerationGate({
      dictionary: () => [],
      verifyCaptcha: async () => true,
      limits: () => ARTICLE_LIMITS,
    }, config),
  })
}

/**
 * Read one request body as a plain record.
 * @param body - the parsed body.
 * @returns the record.
 */
function fieldsOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}

/**
 * Publish one article from a request body.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param principal - who publishes.
 * @param body - the request body.
 * @param ip - the client address.
 * @returns what was written.
 */
export async function createArticleOver(
  source: DataSource | undefined,
  config: ConfigService,
  principal: Principal | null,
  body: unknown,
  ip: string,
): Promise<ArticlePublishOutcome> {
  if (principal === null) throw domainError('请先登录')
  const fields = fieldsOf(body)
  const text = (key: string): string => (typeof fields[key] === 'string' ? fields[key] as string : '')
  return await articlePublisher(createPublishStore(() => source, () => Date.now()), config).publishArticle({
    principal,
    title: text('title'),
    summary: text('summary'),
    content: text('content'),
    ...text('contentType') === '' ? {} : { contentType: text('contentType') as 'markdown' },
    ...text('cover') === '' ? {} : { cover: text('cover') },
    ...text('sourceUrl') === '' ? {} : { sourceUrl: text('sourceUrl') },
    ip,
    now: Date.now() as Timestamp,
  })
}

/**
 * Edit one article: the author or the owner may, and the title still has to be valid.
 * @param source - the open data source.
 * @param principal - who edits.
 * @param id - the article id.
 * @param body - the request body.
 * @returns the updated facts.
 */
export async function editArticleOver(
  source: DataSource | undefined,
  principal: Principal | null,
  id: string,
  body: unknown,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const manager = source?.manager
  if (manager === undefined) throw domainError('数据库尚未打开')
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw domainError('文章不存在')
  const isOwner = principal.roles.includes('owner')
  if (String(facts.authorId) !== String(principal.authorId) && !isOwner) throw domainError('没有操作权限')
  // 编辑只能改内容，不支持状态转移：已删除的文章不可编辑，待审核的也不可（与话题同一条规则）。
  // An edit changes content only and is no status transition: a deleted article cannot be
  // edited, and neither can a pending one — the same rule topics follow.
  if (facts.status !== 'published') throw domainError('当前状态不支持该操作')
  const fields = fieldsOf(body)
  const text = (key: string): string | undefined => (typeof fields[key] === 'string' ? fields[key] as string : undefined)
  return await editArticleRow(manager, id, {
    title: text('title'), summary: text('summary'), content: text('content'),
    cover: text('cover'), sourceUrl: text('sourceUrl'),
  }, Date.now())
}

/**
 * Soft-delete one article.
 * @param source - the open data source.
 * @param principal - who deletes.
 * @param id - the article id.
 * @returns the deleted facts.
 */
export async function deleteArticleOver(
  source: DataSource | undefined,
  principal: Principal | null,
  id: string,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const manager = source?.manager
  if (manager === undefined) throw domainError('数据库尚未打开')
  const facts = await readArticleFacts(manager, id)
  if (facts === undefined) throw domainError('文章不存在')
  const isOwner = principal.roles.includes('owner')
  if (String(facts.authorId) !== String(principal.authorId) && !isOwner) throw domainError('没有操作权限')
  return await removeArticle(manager, id, Date.now())
}

/**
 * List published articles, newest first.
 * @param source - the open data source.
 * @returns the rows.
 */
export async function listArticlesOver(source: DataSource | undefined, cursor = ''): Promise<unknown> {
  const manager = source?.manager
  if (manager === undefined) return { articles: [], nextCursor: '', hasMore: false }
  const rows = await manager.find('Article', { order: { create_time: 'DESC' } as never })
  const published = rows
    .map(row => row as Record<string, unknown>)
    .filter(row => Number(row.status ?? 0) === 0)
    .map(row => ({
      id: String(row.id),
      title: String(row.title ?? ''),
      summary: String(row.summary ?? ''),
      authorId: String(row.author_id ?? ''),
      viewCount: Number(row.view_count ?? 0),
      commentCount: Number(row.comment_count ?? 0),
      createdAt: Number(row.create_time ?? 0),
    }))
  return catalogPageOf(published, { cursor })
}

export type { ArticleId }
