/**
 * Reading categories: the node tree the community end navigates by.
 *
 * `api.md` promises three category reads — the whole tree, the navigation nodes, and one node
 * — and all three are the same query with a different filter. Kept apart from the publish
 * store because browsing needs no writing, and a reader should not load the write path.
 *
 * 读取节点：社区端用来导航的节点树。
 *
 * `api.md` 承诺三个节点读取——整棵树、导航节点、单个节点——三者是同一条查询的不同筛选。独立于发布存储，因为浏览不需要写入，
 * 而读者不该加载写入路径。
 *
 * @module @veren/forum/categories
 */

import type { EntityManager } from '@veren/orm'

/** One category as the community end renders it. 社区端渲染的一个节点。 */
export interface CategoryView {
  readonly id: string
  readonly parentId: string
  readonly type: 'normal' | 'qa'
  readonly name: string
  readonly description: string
  readonly sortNo: number
  /** Child nodes, when the caller asked for the tree. 子节点，调用方要求树时才有。 */
  readonly children?: readonly CategoryView[]
}

/** The status code of an enabled row. 启用行的状态码。 */
const ENABLED = 0

/**
 * Read every enabled category, flat and ordered by sort number.
 * @param manager - the entity manager.
 * @returns the nodes.
 */
async function readAll(manager: EntityManager): Promise<readonly CategoryView[]> {
  const rows = await manager.find('Category', { order: { sort_no: 'ASC' } as never })
  return rows
    .map(row => row as Record<string, unknown>)
    .filter(row => Number(row.status ?? 0) === ENABLED)
    .map(categoryViewOf)
}

/**
 * Project one category row onto the view.
 * @param row - the stored row.
 * @returns the view.
 */
function categoryViewOf(row: Record<string, unknown>): CategoryView {
  return {
    id: String(row.id),
    parentId: String(row.parent_id ?? '0'),
    type: row.type === 'qa' ? 'qa' : 'normal',
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    sortNo: Number(row.sort_no ?? 0),
  }
}

/**
 * Read the node tree: every enabled node, with children nested under their parent.
 *
 * Two passes rather than recursion: index the roots, then attach each child to the parent it
 * names. A child whose parent is missing keeps its place at the top rather than vanishing,
 * because a node that exists but is unreachable is a bug the operator should see.
 * 读取节点树：所有启用节点，子节点嵌在父节点下。两遍而不是递归：先索引根，再把每个子节点挂到它指名的父节点上。父节点缺失
 * 的子节点留在顶层而不是消失，因为一个存在却无法到达的节点是运营者应当看见的缺陷。
 * @param manager - the entity manager.
 * @returns the tree.
 */
export async function readCategoryTree(manager: EntityManager): Promise<readonly CategoryView[]> {
  const flat = await readAll(manager)
  const byId = new Map(flat.map(node => [node.id, { ...node, children: [] as CategoryView[] }]))
  const roots: CategoryView[] = []
  for (const node of byId.values()) {
    const parent = byId.get(node.parentId)
    if (parent === undefined || node.parentId === '0' || node.parentId === node.id) {
      roots.push(node)
      continue
    }
    ;(parent.children as CategoryView[]).push(node)
  }
  return roots
}

/**
 * Read the nodes the navigation shows: the roots alone, which is what a nav bar renders.
 * @param manager - the entity manager.
 * @returns the navigation nodes.
 */
export async function readCategoryNavs(manager: EntityManager): Promise<readonly CategoryView[]> {
  const flat = await readAll(manager)
  return flat.filter(node => node.parentId === '0' || node.parentId === '')
}

/**
 * Read one node.
 * @param manager - the entity manager.
 * @param id - the category id.
 * @returns the node, or `undefined`.
 */
export async function readCategoryById(manager: EntityManager, id: string): Promise<CategoryView | undefined> {
  const row = await manager.findOne('Category', { where: { id } as never })
  if (row === null || row === undefined) return undefined
  const stored = row as Record<string, unknown>
  if (Number(stored.status ?? 0) !== ENABLED) return undefined
  return categoryViewOf(stored)
}

/**
 * The three category reads, bound once to a manager that may not be open yet.
 *
 * Answered on an unopened database as empty rather than as an error: a page rendered during
 * activation should say "no nodes", not fail.
 * 三个节点读取，一次性绑到一个可能尚未打开的管理器上。数据库未打开时以空作答而不是报错：激活期间渲染的页面应该说「没有节点」，
 * 而不是失败。
 * @param manager - the entity manager, or `undefined`.
 * @returns the readers.
 */
export function categoriesOf(manager: EntityManager | undefined): {
  readonly tree: () => Promise<readonly CategoryView[]>
  readonly navs: () => Promise<readonly CategoryView[]>
  readonly one: (id: string) => Promise<CategoryView | undefined>
} {
  return {
    tree: async () => (manager === undefined ? [] : await readCategoryTree(manager)),
    navs: async () => (manager === undefined ? [] : await readCategoryNavs(manager)),
    one: async id => (manager === undefined ? undefined : await readCategoryById(manager, id)),
  }
}
