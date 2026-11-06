/**
 * Tag binding: the one place a topic's tag set is read and written.
 *
 * data.md §3.3 keeps one row per tag **name** so a tag is renamed once rather than on every
 * topic that carries it, and a join table for the membership. Both the publish path and the
 * search indexer need this, which is why it lives apart from either.
 *
 * 标签绑定：话题标签集读取与写入的唯一位置。
 *
 * data.md §3.3 每个标签**名字**一行，使标签改名一次而不是在每个携带它的话题上各改一次；成员关系用关联表。发布路径与检索
 * 索引器都需要它，因此它独立于两者。
 *
 * @module @veren/forum/tags
 */

import type { EntityManager } from '@veren/orm'

/**
 * Read a topic's tag names.
 *
 * The join stores tag **ids**, so the names come from a second read.
 * 读取话题的标签名。关联表存的是标签**编号**，因此名字来自第二次读取。
 * @param manager - the entity manager.
 * @param topicId - the topic.
 * @returns the tag names.
 */
export async function readTagsOf(manager: EntityManager, topicId: string): Promise<readonly string[]> {
  const links = await manager.find('TopicTag', { where: { topic_id: topicId } as never })
  const names: string[] = []
  for (const link of links) {
    const tagId = String((link as { tag_id?: unknown }).tag_id ?? '')
    if (tagId === '') continue
    const tag = await manager.findOne('Tag', { where: { id: tagId } as never })
    const name = (tag as { name?: unknown } | undefined)?.name
    if (typeof name === 'string' && name !== '') names.push(name)
  }
  return names
}

/**
 * Bind a topic to a set of tag names, creating any tag that does not exist yet.
 *
 * data.md §3.3 says a tag is taken by name or created, so the unique index on `name` is the
 * whole lookup; a duplicate insert is impossible rather than merely avoided.
 * 把话题绑定到一组标签名，不存在就创建。data.md §3.3 说标签按名称取或建，因此 `name` 上的唯一索引就是整个查找；重复插入
 * 是不可能发生，而不是仅仅被避免。
 * @param manager - the entity manager.
 * @param topicId - the topic.
 * @param names - the tag names.
 */
export async function bindTags(manager: EntityManager, topicId: string, names: readonly string[]): Promise<void> {
  await manager.delete('TopicTag', { topic_id: topicId })
  for (const name of names) {
    const existing = await manager.findOne('Tag', { where: { name } as never })
    const tagId = existing === null || existing === undefined
      ? `tag-${name}`
      : String((existing as { id: unknown }).id)
    if (existing === null || existing === undefined) {
      await manager.insert('Tag', { id: tagId, name })
    }
    await manager.insert('TopicTag', { id: `tt-${topicId}-${tagId}`, topic_id: topicId, tag_id: tagId, status: 0 })
  }
}
