/**
 * The reply tree: flat comment rows in, a nested view out.
 *
 * The forum stores a reply the polymorphic way `data.md` fixes — `entity_type` plus
 * `entity_id` — so a reply names its parent in `entity_id` and says so in
 * `entity_type`. The tree is therefore derived, never stored: a row whose
 * `entity_type` is not `comment` is a root, and every other row hangs under the row
 * it names. A node's depth is the level it sits at, counted from the root.
 *
 * Two rules the design fixes are honoured here. A reply whose parent is not in the
 * published set stays a root rather than disappearing, and the walk is cycle-safe, so
 * a corrupted parent chain can neither hang nor recurse forever.
 *
 * 回复树：扁平的评论行进，嵌套的视图出。
 *
 * 论坛按 `data.md` 规定的方式存储回复——`entity_type` 加 `entity_id`——因此一条回复在 `entity_id`
 * 里点名它的父级，并用 `entity_type` 说明这一点。树因此是推导出来的而不是存下来的：`entity_type`
 * 不是 `comment` 的行是根，其余的行挂在它点名的行下面。节点的层级就是它所处的层数，从根数起。
 *
 * 这里遵守设计定下的两条规则：父级不在已发布集合里的回复留在顶层而不是消失；遍历对环安全，因此被损坏的
 * 父链既不会挂起也不会无限递归。
 *
 * @module @veren/forum/comment-tree
 */

import type { CommentView } from './views.ts'

/** One stored comment row, as the ORM returns it. 一条存储的评论行，按 ORM 返回的形状。 */
export interface CommentRow {
  readonly id: string
  /** `topic` / `article` / `comment`; `comment` means the row answers another comment. `comment` 表示该行回答另一条评论。 */
  readonly entity_type: string
  /** The row's target: a post id for a root, the parent comment id for a reply. 该行的目标：根是帖子编号，回复是父评论编号。 */
  readonly entity_id: string
  readonly author_id: string
  readonly content: string
  readonly like_count: number
  readonly status: number
  readonly create_time: number
}

/** One node while the tree is being assembled; the depth is filled in by the walk. 装配中的节点；层级由遍历填入。 */
interface TreeNode {
  readonly id: string
  readonly author: string
  readonly body: string
  readonly createdAt: number
  readonly likeCount: number
  /** The level the node sits at, counted from the root. 节点所处的层数，从根数起。 */
  depth: number
  readonly children: TreeNode[]
}

/**
 * Build the reply tree from flat comment rows.
 *
 * Two passes: index every node, then attach children. A single pass would need the
 * parent to exist already, and comment ordering is not guaranteed by the query.
 * 从扁平的评论行构建回复树。两遍：先索引每个节点，再挂接子节点。单遍需要父节点已存在，而查询并不保证评论顺序。
 * @param rows - the stored comment rows, already filtered to published.
 * @returns the top-level replies, oldest first, each with its own tree.
 */
export function commentTreeOf(
  rows: readonly CommentRow[],
  authorLabel: (authorId: string) => string = id => id,
): readonly CommentView[] {
  const nodes = new Map<string, TreeNode>()
  for (const row of rows) nodes.set(String(row.id), nodeOf(row, authorLabel))
  const roots = attachChildren(rows, nodes)
  const visited = new Set<string>()
  walk([...roots], visited)
  promoteUnreachable(nodes, visited, roots)
  return roots.sort(byAge).map(node => viewOf(node, new Set()))
}

/**
 * Attach each node to the parent it names, answering the top-level ones.
 *
 * A reply whose parent is missing is kept as a root rather than dropped: a reply that
 * exists but is unreachable is a defect an operator should see, not one to hide.
 * 把每个节点挂到它点名的父节点上，并给出顶层那些。父节点缺失的回复保留为根而不是丢弃：一条存在却无法到达的
 * 回复是运营者应当看见的缺陷，而不是该被藏起来的东西。
 * @param rows - the stored rows, for their parent ids.
 * @param nodes - the indexed nodes.
 * @returns the top-level replies.
 */
function attachChildren(rows: readonly CommentRow[], nodes: Map<string, TreeNode>): TreeNode[] {
  const roots: TreeNode[] = []
  for (const row of rows) {
    const node = nodes.get(String(row.id))
    if (node === undefined) continue
    const parent = parentOf(row, nodes)
    if (parent === undefined) {
      roots.push(node)
      continue
    }
    parent.children.push(node)
  }
  return roots
}

/**
 * The parent a row names, or `undefined` when the row is a root or its parent is absent.
 * 一行点名的父级；当该行是根、或它的父级缺席时为 `undefined`。
 * @param row - the stored row.
 * @param nodes - the indexed nodes.
 * @returns the parent node.
 */
function parentOf(row: CommentRow, nodes: Map<string, TreeNode>): TreeNode | undefined {
  if (row.entity_type !== 'comment') return undefined
  return nodes.get(String(row.entity_id))
}

/**
 * Walk the pending nodes, filling in each child's depth; the visited set stops a cycle.
 * 遍历待办节点，填好每个子节点的层级；visited 集合让环停下。
 * @param pending - the nodes to walk, deepest last.
 * @param visited - the ids already walked.
 */
function walk(pending: TreeNode[], visited: Set<string>): void {
  while (pending.length > 0) {
    const node = pending.pop()
    if (node === undefined) break
    if (visited.has(node.id)) continue
    visited.add(node.id)
    for (const child of node.children) {
      child.depth = node.depth + 1
      pending.push(child)
    }
  }
}

/**
 * Promote the nodes no root reaches: a corrupted parent chain forms a cycle, and a cycle
 * has no root to walk from. They become roots rather than disappearing.
 * 提升没有任何根能到达的节点：被损坏的父链会形成环，而环没有可以出发的根。它们成为根而不是消失。
 * @param nodes - the indexed nodes.
 * @param visited - the ids already walked.
 * @param roots - the roots to add to.
 */
function promoteUnreachable(nodes: Map<string, TreeNode>, visited: Set<string>, roots: TreeNode[]): void {
  for (const node of nodes.values()) {
    if (visited.has(node.id)) continue
    node.depth = 1
    roots.push(node)
    walk([node], visited)
  }
}

/**
 * Project one node onto the view; the path keeps a cycle from recursing forever.
 * 把一个节点投影成视图；路径让环不会无限递归。
 * @param node - the assembled node.
 * @param path - the ids already on the path from the root.
 * @returns the view.
 */
function viewOf(node: TreeNode, path: ReadonlySet<string>): CommentView {
  const here = new Set(path)
  here.add(node.id)
  return {
    id: node.id,
    depth: node.depth,
    author: node.author,
    body: node.body,
    createdAt: node.createdAt,
    likeCount: node.likeCount,
    replies: node.children
      .filter(child => !path.has(child.id))
      .sort(byAge)
      .map(child => viewOf(child, here)),
  }
}

/**
 * One node's own fields, before the tree gives it a depth.
 * 一个节点自身的字段，在树给它层级之前。
 * @param row - the stored row.
 * @returns the node.
 */
function nodeOf(row: CommentRow, authorLabel: (authorId: string) => string): TreeNode {
  const authorId = String(row.author_id)
  return {
    id: String(row.id),
    author: authorLabel(authorId),
    body: String(row.content),
    createdAt: Number(row.create_time ?? 0),
    likeCount: Number(row.like_count ?? 0),
    depth: 1,
    children: [],
  }
}

/**
 * Older first.
 * 最早在前。
 * @param left - the first node.
 * @param right - the second node.
 * @returns the comparison.
 */
function byAge(left: TreeNode, right: TreeNode): number {
  return left.createdAt - right.createdAt
}
