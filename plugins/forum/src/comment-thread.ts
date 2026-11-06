/**
 * Reading one thread: the level-by-level walk that fetches a topic's whole comment tree.
 *
 * The forum stores a reply under its parent, so a thread is not one query but one query
 * per level: the roots hang off the post, and every deeper level hangs off the level
 * above it. The walk stops at an empty level or at the forum's depth cap.
 *
 * Soft-deleted rows are walked *through* rather than skipped — a deleted parent still
 * has published descendants — and only the published rows reach the tree.
 *
 * 读取一条楼层：逐层走的查询，取回一个话题的整棵评论树。
 *
 * 论坛把回复挂在父级下面，因此一条楼层不是一次查询，而是每层一次查询：根挂在帖子上，更深的每一层挂在上一层
 * 下面。这趟遍历在遇到空层或论坛的层级上限时停下。
 *
 * 软删除的行是被*穿过去*而不是被跳过的——被删除的父级仍可能有已发布的后代——而只有已发布的行进入树。
 *
 * @module @veren/forum/comment-thread
 */

import { In, type EntityManager } from '@veren/orm'
import { MAX_COMMENT_DEPTH } from '@veren/forum-discuss'
import { isPublished } from './read-models.ts'
import type { CommentRow } from './comment-tree.ts'

/** The largest number of bound parameters one query may carry. 单条查询可携带的最大绑定参数数目。 */
const CHUNK_SIZE = 200

/**
 * Read every comment in a topic's thread, published ones only.
 * 读出一个话题楼层里的每一条评论，只留已发布的。
 * @param manager - the entity manager.
 * @param topicId - the topic whose thread is read.
 * @returns the published rows of the whole thread.
 */
export async function readThread(manager: EntityManager, topicId: string): Promise<readonly CommentRow[]> {
  const roots = await findByTarget(manager, topicId)
  const rows: CommentRow[] = [...roots]
  let frontier = roots.map(row => String(row.id))
  for (let level = 2; level <= MAX_COMMENT_DEPTH && frontier.length > 0; level += 1) {
    const children = await findByParents(manager, frontier)
    if (children.length === 0) break
    rows.push(...children)
    frontier = children.map(row => String(row.id))
  }
  return rows.filter(isPublished)
}

/**
 * Read the comments hanging directly off a topic.
 * 读出直接挂在话题下的评论。
 * @param manager - the entity manager.
 * @param topicId - the topic.
 * @returns the rows.
 */
async function findByTarget(manager: EntityManager, topicId: string): Promise<readonly CommentRow[]> {
  return await manager.find('Comment', {
    where: { entity_type: 'topic', entity_id: topicId } as never,
  }) as unknown as readonly CommentRow[]
}

/**
 * Read the comments answering the given comments, in chunks so no single query carries
 * more bound parameters than the cap allows.
 * 读出回答给定评论的那些评论，分块查询，使任何一条查询携带的绑定参数都不超过上限。
 * @param manager - the entity manager.
 * @param parentIds - the comments being answered.
 * @returns the rows.
 */
async function findByParents(manager: EntityManager, parentIds: readonly string[]): Promise<readonly CommentRow[]> {
  const found: CommentRow[] = []
  for (const chunk of chunks(parentIds, CHUNK_SIZE)) {
    const rows = await manager.find('Comment', {
      where: { entity_type: 'comment', entity_id: In(chunk) } as never,
    }) as unknown as readonly CommentRow[]
    found.push(...rows)
  }
  return found
}

/**
 * Split a list into fixed-size chunks.
 * 把一份清单切成定长的块。
 * @param ids - the list.
 * @param size - the chunk size.
 * @returns the chunks.
 */
function chunks(ids: readonly string[], size: number): readonly string[][] {
  const parts: string[][] = []
  for (let index = 0; index < ids.length; index += size) parts.push(ids.slice(index, index + size))
  return parts
}
