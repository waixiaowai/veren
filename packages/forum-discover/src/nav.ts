/**
 * Navigation assets: the category tree, the tag list and the friendly links.
 *
 * These live in discover because discover.md §2 lists them as 导航资产 — they are
 * how a reader moves around, not how a module decides anything. Reading them is
 * therefore free of permission, which is why they are pure reads with no
 * eligibility check.
 *
 * 导航资产：节点树、标签列表与友链。
 *
 * 它们住在 discover，因为 discover.md §2 把它们列为导航资产——它们是读者如何走动，而不是模块如何决策。因此读取
 * 它们是免权限的，这也是它们是没有资格检查的纯读取的原因。
 *
 * @module @veren/forum-discover/nav
 */

import type { CategoryNav, LinkNav, NavStore } from './ports.ts'

/**
 * Read the category tree.
 * @param store - the navigation source.
 * @returns the top-level categories with their children nested.
 */
export async function categoryTree(store: NavStore): Promise<readonly CategoryNav[]> {
  return store.categories()
}

/**
 * Flatten a category tree, so a selector can list every leaf path.
 *
 * Exported because both the composer's selector and the console's tree editor
 * need the same flattening, and two implementations would order them differently.
 * 展平节点树，使选择器可以列出每个叶子路径。导出是因为撰写器的选择器与运营台的树编辑器都需要同样的展平，而两份
 * 实现会给出不同的顺序。
 * @param tree - the category tree.
 * @returns every category, parents before children.
 */
export function flattenCategories(tree: readonly CategoryNav[]): readonly CategoryNav[] {
  return tree.flatMap(node => [node, ...flattenCategories(node.children)])
}

/**
 * Read the tags in use.
 * @param store - the navigation source.
 * @returns the tags, sorted.
 */
export async function tagList(store: NavStore): Promise<readonly string[]> {
  return store.tags()
}

/**
 * Read the links.
 * @param store - the navigation source.
 * @param limit - how many to return; `0` means all.
 * @returns the links in display order.
 */
export async function linkList(store: NavStore, limit = 0): Promise<readonly LinkNav[]> {
  return store.links(Math.max(0, Math.trunc(limit)))
}
