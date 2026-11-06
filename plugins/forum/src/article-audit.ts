/**
 * Adjudicating an article: the action `dashboard.article.audit` names.
 *
 * The rule has existed since the console was sketched, alongside `dashboard.article.delete`, and
 * neither had a route. An author could publish and edit; nobody could approve or take down.
 *
 * Both actions write `status`, which is the same column the reader filters on, so a verdict reaches
 * the public list without any second place to update.
 *
 * 裁决一篇文章：`dashboard.article.audit` 所指的动作。
 *
 * 这条规则在运营台还是草图的时候就存在，与 `dashboard.article.delete` 并列，而两者都没有路由。作者能发布、能编辑；
 * 没有人能批准或下架。
 *
 * 两个动作都写 `status`，也就是读者筛选时用的同一列，因此一次裁决不需要第二处更新就能到达公开列表。
 *
 * @module @veren/forum/article-audit
 */

import type { DataSource } from '@veren/orm'
import { domainError } from '@veren/forum-domain'

/** The console actions an article accepts. 文章接受的两个运营台动作。 */
export const ARTICLE_ACTIONS = ['audit', 'delete'] as const

/** One article action. 一个文章动作。 */
export type ArticleAction = typeof ARTICLE_ACTIONS[number]

/**
 * The status each action writes.
 *
 * Content status: 0 published, 1 deleted, 2 pending review. Audit moves an article to published —
 * "un-audit" is a different decision and would need its own code — and delete moves it to deleted.
 * 每个动作写入的状态。
 *
 * 内容状态码：0 已发布、1 已删除、2 待审核。审核把文章推向已发布——「撤销审核」是另一个决定、需要自己的权限码——
 * 删除把它推向已删除。
 */
const STATUS_OF: Readonly<Record<ArticleAction, number>> = { audit: 0, delete: 1 }

/**
 * Decide whether a value names an article action.
 * @param value - the candidate.
 * @returns whether it is one.
 */
function isAction(value: unknown): value is ArticleAction {
  return typeof value === 'string' && (ARTICLE_ACTIONS as readonly string[]).includes(value)
}

/**
 * Apply one console action to one article.
 * 对一篇文章施加一个运营台动作。
 * @param source - the data source, or `undefined` when the site has no database.
 * @param action - the action to take.
 * @param articleId - the article to act on.
 * @returns what changed.
 */
export async function applyArticleAction(
  source: DataSource | undefined,
  action: unknown,
  articleId: string,
): Promise<unknown> {
  if (articleId === '') throw domainError('文章编号不能为空')
  if (!isAction(action)) throw domainError('未知的文章运营动作')
  const manager = source?.manager
  if (manager === undefined) throw domainError('站点尚未连接数据库')
  const row = await manager.findOne('Article', { where: { id: articleId } as never }) as { id?: unknown } | undefined
  // 先确认文章存在：对不存在的编号「写入零行成功」无法与「动作生效」区分。
  // Confirm the article exists first: "wrote zero rows successfully" cannot be told apart from
  // "the action took effect" for an id that names nothing.
  if (row === undefined || row === null) throw domainError('文章不存在')
  const status = STATUS_OF[action]
  await manager.update('Article', { id: articleId } as never, { status } as never)
  return { articleId, action, status }
}
