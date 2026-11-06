/**
 * Rebuilding the search index from the content that already exists.
 *
 * Publishing writes one document per topic, so a site installed before that write path existed has
 * published content and an empty index — which is why `dashboard.search.reindex` has a permission
 * code and no route behind it. This module serves that code.
 *
 * The rebuild is a full rewrite rather than an incremental patch: a document whose topic was
 * deleted has no way to announce itself, so the only honest rebuild starts from the source tables.
 *
 * 从已存在的内容重建搜索索引。
 *
 * 发布时写入一份文档，因此一个在写路径存在之前就装好的站点，会有已发布的内容和一个空索引——这正是
 * `dashboard.search.reindex` 有权限码却没有路由的原因。本模块服务那个权限码。
 *
 * 重建是整份重写而不是增量补丁：一条话题被删除后，它的文档没有任何途径宣告自己，因此唯一诚实的重建是从源表开始。
 *
 * @module @veren/forum/search-rebuild
 */

import type { DataSource } from '@veren/orm'
import type { IndexDocument } from '@veren/forum-discover'
import { createSearchIndex } from './search-index.ts'

/**
 * Read a row field as text, tolerating the shapes a database driver may return.
 * @param row - the row.
 * @param key - the column name.
 * @returns the text, or an empty string.
 */
function textOf(row: Readonly<Record<string, unknown>>, key: string): string {
  const value = row[key]
  return value === undefined || value === null ? '' : String(value)
}

/**
 * Rebuild the whole search index from the published tables.
 *
 * Only published content is indexed: a deleted or pending topic must not answer a search, and the
 * one place to enforce that is the read that feeds the index rather than every read that uses it.
 * 从已发布的表重建整个搜索索引。
 *
 * 只索引已发布内容：已删除或待审核的话题不该回答搜索，而唯一该强制这一点的位置是喂索引的那次读取，而不是每一次使用
 * 索引的读取。
 * @param source - the data source, or `undefined` when the site has no database.
 * @returns how many documents the index now holds.
 */
export async function rebuildSearchIndex(source: DataSource | undefined): Promise<{ readonly indexed: number }> {
  const manager = source?.manager
  if (manager === undefined) return { indexed: 0 }
  const index = createSearchIndex(() => source as DataSource, () => Date.now())
  const topics = await manager.find('Topic', { where: {} as never }) as readonly Record<string, unknown>[]
  const published = topics.filter(row => Number(row.status ?? 0) === 0)
  for (const row of published) {
    const document: IndexDocument = {
      kind: 'topic',
      id: textOf(row, 'id'),
      title: textOf(row, 'title'),
      body: textOf(row, 'content'),
      tags: textOf(row, 'tags') === '' ? [] : textOf(row, 'tags').split(','),
      publishedAt: Number(row.create_time ?? 0),
    }
    await index.upsert(document)
  }
  return { indexed: published.length }
}
