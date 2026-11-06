/**
 * The console's article actions: audit and delete.
 *
 * `dashboard.article.audit` and `dashboard.article.delete` have existed since the console was
 * sketched, and neither had a route — an author could publish and edit while nobody could approve or
 * take an article down. These tests pin what each action writes.
 *
 * 运营台的文章动作：审核与删除。
 *
 * `dashboard.article.audit` 与 `dashboard.article.delete` 在运营台还是草图的时候就存在，而两者都没有路由——作者
 * 能发布、能编辑，而没有人能批准或下架。这些用例钉住每个动作写什么。
 */

import { describe, expect, it } from 'vitest'
import { ARTICLE_ACTIONS, applyArticleAction } from '../src/article-audit.ts'

/** One recorded update. 一次被记录的写入。 */
interface Write { readonly id: string, readonly patch: Record<string, unknown> }

/**
 * Build a data source whose manager records the write it receives.
 * @param found - whether the article exists.
 * @returns the source and the writes it recorded.
 */
function recording(found: boolean): { readonly source: never, readonly writes: Write[] } {
  const writes: Write[] = []
  const manager = {
    findOne: async () => (found ? { id: 'a-1' } : undefined),
    update: async (_entity: string, where: { id: string }, patch: Record<string, unknown>) => {
      writes.push({ id: where.id, patch })
    },
  }
  return { source: { manager } as never, writes }
}

describe('console article actions', () => {
  it('serves exactly the two actions the permission rules name', () => {
    // 权限规则里出现的动作段必须都有实现，否则那些码只是装饰。
    // Every action segment the permission rules name must have an implementation, otherwise the
    // codes are decoration.
    expect([...ARTICLE_ACTIONS]).toEqual(['audit', 'delete'])
  })

  it('publishes on audit and buries on delete', () => {
    return (async () => {
      // 内容状态码：0 已发布、1 已删除、2 待审核。审核与删除是这一对的反向动作。
      // Content status: 0 published, 1 deleted, 2 pending review. Audit and delete are this pair in
      // opposite directions.
      const audited = recording(true)
      await applyArticleAction(audited.source, 'audit', 'a-1')
      expect(audited.writes[0]?.patch).toEqual({ status: 0 })

      const deleted = recording(true)
      await applyArticleAction(deleted.source, 'delete', 'a-1')
      expect(deleted.writes[0]?.patch).toEqual({ status: 1 })
    })()
  })

  it('refuses an unknown action rather than writing something arbitrary', () => {
    return (async () => {
      const run = recording(true)
      await expect(applyArticleAction(run.source, 'feature', 'a-1')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })

  it('refuses an article that does not exist rather than reporting a write', () => {
    return (async () => {
      // 「成功写入零行」与「动作生效」在编号不存在时无法区分。
      // "Wrote zero rows successfully" is indistinguishable from "the action took effect" when the
      // id names nothing.
      const run = recording(false)
      await expect(applyArticleAction(run.source, 'audit', 'a-missing')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })

  it('refuses an empty id', () => {
    return (async () => {
      const run = recording(true)
      await expect(applyArticleAction(run.source, 'audit', '')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })
})
