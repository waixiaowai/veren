/**
 * The console module: the operator's view over rules that live elsewhere.
 *
 * console.md's opening sentence is the whole design — 运营台是业务能力的组合视图，
 * 不得实现第二套业务规则 — and this package honours it by owning exactly three
 * things: a read-only aggregation, a pagination protocol, and an append-only audit
 * trail. Every mutation an operator triggers is delegated to the owning module's
 * service entry, so an approval made from the console and one made from the public
 * site are the same code path.
 *
 * 运营台模块：规则住在别处时，给运营者的一面窗口。
 *
 * console.md 的开篇句就是全部设计——运营台是业务能力的组合视图，不得实现第二套业务规则——本包通过只拥有三样东西
 * 来遵守它：只读聚合、分页协议、只追加的审计轨迹。运营者触发的每次变更都委托给所属模块的服务入口，因此从运营台点下
 * 的审核与从公开站点点下的审核是同一条代码路径。
 *
 * @module @veren/forum-console
 */

export type {
  BatchResult, ConsoleDeps, ConsoleStore, OverviewMetrics, PageQuery, PageResult, RecentItem,
} from './ports.ts'

export type { ListDeps } from './list.ts'
export { DEFAULT_PAGE_SIZE, listPage, MAX_PAGE_SIZE, normalizePage, viewCodeOf } from './list.ts'

export type { AuditInput } from './audit.ts'
export { audit, batchSucceeded, runBatch } from './audit.ts'

import type { ConsoleDeps, OverviewMetrics } from './ports.ts'

/**
 * Read the overview aggregation.
 *
 * A pure read: no permission check here, because the route map in
 * `@veren/forum-access` already gates `/api/admin/common/overview` on
 * `dashboard.view`, and checking twice would let the two answers drift.
 * 读取概览聚合。纯读取：这里不做权限检查，因为 `@veren/forum-access` 的路由映射已经用 `dashboard.view` 给
 * `/api/admin/common/overview` 设了闸，检查两次会让两个答案有机会漂移。
 * @param deps - the store and clock.
 * @returns the overview.
 */
export async function overview(deps: ConsoleDeps): Promise<OverviewMetrics> {
  return deps.store.overview(deps.now())
}
