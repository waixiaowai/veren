/**
 * The console's simple resources: categories, links and forbidden words.
 *
 * Three resources share one shape — a table, a list and the actions `dashboard.<resource>.update`
 * guards. Two rules are worth pinning because each one prevents a silent damage: an update refuses a
 * column the table does not have, and a category with children refuses to be deleted.
 *
 * 运营台的简单资源：节点、友链、违禁词。
 *
 * 三个资源同形——一张表、一个列表，以及 `dashboard.<resource>.update` 所守的动作。两条规则值得钉住，各防一种
 * 静默损坏：更新拒绝表里没有的列，有子节点的节点拒绝被删除。
 */

import { describe, expect, it } from 'vitest'
import { CRUD_RESOURCES, readCrudRows, writeCrudRow } from '../src/console-crud.ts'

/** One recorded operation. 一次被记录的操作。 */
type Op =
  | { readonly kind: 'insert', readonly columns: Record<string, unknown> }
  | { readonly kind: 'update', readonly id: string, readonly columns: Record<string, unknown> }
  | { readonly kind: 'delete', readonly id: string }

/**
 * Build a data source whose manager records what it receives.
 * @param found - whether the row exists.
 * @param children - rows the child query should answer.
 * @returns the source and the operations it recorded.
 */
function recording(found: boolean, children = 0): { readonly source: never, readonly ops: Op[] } {
  const ops: Op[] = []
  const manager = {
    findOne: async () => (found ? { id: 'x-1' } : undefined),
    find: async (_entity: string, options: { where?: unknown }) =>
      (options.where === undefined ? [] : Array.from({ length: children }, () => ({ id: 'child' }))),
    insert: async (_entity: string, columns: Record<string, unknown>) => { ops.push({ kind: 'insert', columns }) },
    update: async (_entity: string, where: { id: string }, columns: Record<string, unknown>) => { ops.push({ kind: 'update', id: where.id, columns }) },
    delete: async (_entity: string, where: { id: string }) => { ops.push({ kind: 'delete', id: where.id }) },
  }
  return { source: { manager } as never, ops }
}

describe('console simple resources', () => {
  it('serves the three resources the permission rules name', () => {
    expect(CRUD_RESOURCES.map(resource => resource.segment)).toEqual(['category', 'link', 'forbidden-word'])
  })

  it('creates only the columns the resource declares', () => {
    return (async () => {
      const run = recording(true)
      await writeCrudRow(run.source, 'link', 'create', '', { title: '友链', url: 'https://example.com' })
      expect(run.ops[0]).toEqual({ kind: 'insert', columns: { title: '友链', url: 'https://example.com' } })
    })()
  })

  it('refuses a column the table does not have', () => {
    return (async () => {
      // 静默丢弃未知列会让一次字段名打错看起来像更新成功。
      // Silently dropping an unknown column makes a typo look like a successful update.
      const run = recording(true)
      await expect(writeCrudRow(run.source, 'link', 'update', 'x-1', { titel: '拼错' })).rejects.toThrow()
      expect(run.ops).toHaveLength(0)
    })()
  })

  it('refuses an empty patch rather than reporting a write', () => {
    return (async () => {
      const run = recording(true)
      await expect(writeCrudRow(run.source, 'link', 'update', 'x-1', {})).rejects.toThrow()
      expect(run.ops).toHaveLength(0)
    })()
  })

  it('refuses to delete a category that still has children', () => {
    return (async () => {
      // 一个子节点从树里消失的节点，比一次拒绝更糟。
      // A category whose children vanish from the tree is worse than a refusal.
      const run = recording(true, 2)
      await expect(writeCrudRow(run.source, 'category', 'delete', 'x-1', {})).rejects.toThrow(/2/)
      expect(run.ops).toHaveLength(0)
    })()
  })

  it('deletes a category once its children are gone', () => {
    return (async () => {
      const run = recording(true, 0)
      await writeCrudRow(run.source, 'category', 'delete', 'x-1', {})
      expect(run.ops[0]).toEqual({ kind: 'delete', id: 'x-1' })
    })()
  })

  it('refuses a row that does not exist', () => {
    return (async () => {
      const run = recording(false)
      await expect(writeCrudRow(run.source, 'link', 'delete', 'x-missing', {})).rejects.toThrow()
      expect(run.ops).toHaveLength(0)
    })()
  })

  it('answers no rows when the site has no database', () => {
    return (async () => {
      expect(await readCrudRows(undefined, 'link', 0, 20)).toEqual([])
    })()
  })
})
