/**
 * catalog 服务门面（功能清单 6/7 + 契约 §1.3）。
 * 事实入口：读当前快照不阻塞、分页查询、重扫幂等且并发收敛、变更通知、
 * 一致性报告与口径判定。所有写操作集中在单一 in-flight Promise 上。
 *
 * catalog service facade (Function Inventory 6/7 + contract §1.3).
 * The fact entry: non-blocking snapshot reads, paged queries, idempotent and
 * concurrency-convergent reindex, change notify, consistency report, identity.
 * All mutations funnel through one in-flight Promise.
 *
 * @module @veren/harness2/catalog/catalog-service
 */
import type { Context } from '@deepseek-ai/cordis'
import type {
  EpisodeQuery, IdentityVerdict, Paged, ReindexResult, ReindexScope,
  SnapshotChange, SnapshotMeta, TaskSlug, UnitId, UnitQuery, Warning,
} from '../types.ts'
import type { ExperimentUnit, TaskEpisode, TaskEpisodeSummary } from '../model.ts'
import type { CatalogService, CatalogDeps } from '../contracts.ts'
import { CatalogSnapshot } from './catalog-snapshot.ts'
import { scanAll } from './catalog-scan.ts'
import { byString } from '../util.ts'

/** 空变更集 / an empty change set. */
const NO_CHANGE: SnapshotChange = { added: [], updated: [], removed: [] }

/** catalog 服务实现 / the catalog service implementation. */
export class CatalogServiceImpl implements CatalogService {
  private readonly ctx: Context
  private readonly deps: CatalogDeps
  private readonly store: CatalogSnapshot
  private inflight: Promise<ReindexResult> | null = null

  constructor(deps: CatalogDeps) {
    this.ctx = deps.ctx
    this.deps = deps
    this.store = new CatalogSnapshot(deps.source.root)
  }

  snapshot(): SnapshotMeta {
    return this.store.data.meta
  }

  listUnits(query: UnitQuery): Paged<ExperimentUnit> {
    const { items, total } = filterUnits([...this.store.data.units.values()], query)
    return paginate(items, query.cursor, query.limit ?? this.deps.defaultLimit, total)
  }

  getUnit(unitId: UnitId): ExperimentUnit | null {
    return this.store.data.units.get(unitId) ?? null
  }

  listEpisodes(unitId: UnitId, query: EpisodeQuery): Paged<TaskEpisodeSummary> {
    const prefix = `${unitId}/`
    let rows = [...this.store.data.episodes.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, e]) => toSummary(e))
    if (query.status !== undefined) rows = rows.filter(r => r.episodeStatus === query.status)
    if (query.domain !== undefined) rows = rows.filter(r => r.domain === query.domain)
    rows.sort((a, b) => byString(a.taskSlug, b.taskSlug))
    return paginate(rows, query.cursor, query.limit ?? this.deps.defaultLimit, rows.length)
  }

  getEpisode(unitId: UnitId, taskSlug: TaskSlug): TaskEpisode | null {
    return this.store.data.episodes.get(`${unitId}/${taskSlug}`) ?? null
  }

  /**
   * 重扫：同 scope 并发复用同一 Promise（单写者），提交后 emit 一次变更事件。
   * Reindex: same-scope concurrent calls share one Promise (single writer);
   * one event is emitted after commit.
   */
  reindex(scope?: ReindexScope): Promise<ReindexResult> {
    if (this.inflight !== null) return this.inflight
    this.inflight = this.runReindex(scope).finally(() => { this.inflight = null })
    return this.inflight
  }

  /** 执行一次扫描并提交（内部）/ run one scan and commit (internal). */
  private async runReindex(scope?: ReindexScope): Promise<ReindexResult> {
    const before = fingerprintDigest(this.store.fingerprints)
    const scanned = await scanAll(this.deps.source, this.store.data, this.store.fingerprints)
    const after = fingerprintDigest(this.store.fingerprints)
    // 幂等：文件指纹集合未变化则复用上一代，不抖动事件流（设计 §1.2 / §1.4）。
    // Idempotent: unchanged fingerprints reuse the last generation, no event churn.
    if (this.store.generation > 0 && before === after) {
      return { ok: true, meta: this.store.data.meta, changed: NO_CHANGE, warnings: scanned.warnings }
    }
    const changed = diffKeys(this.store.data.units, scanned.units)
    const meta = this.store.commit(scanned, changed, new Date().toISOString())
    this.ctx.emit('harness2/catalog-changed', { meta, changed })
    return { ok: true, meta, changed, warnings: scanned.warnings }
  }

  onChange(listener: (meta: SnapshotMeta, changed: SnapshotChange) => void): () => void {
    return this.store.onChange(listener)
  }

  warnings(): readonly Warning[] {
    return this.store.data.warnings
  }

  identity(unitId: UnitId): IdentityVerdict {
    const unit = this.store.data.units.get(unitId)
    if (unit === undefined) return { ok: false, mismatchedKeys: ['UNIT_NOT_FOUND'] }
    return { ok: unit.identityOk, mismatchedKeys: unit.mismatchedKeys }
  }
}

/** 把 TaskEpisode 投影成列表行 / project a TaskEpisode into a list row. */
function toSummary(e: TaskEpisode): TaskEpisodeSummary {
  return {
    taskId: e.taskId, taskSlug: e.taskSlug, domain: e.domain,
    episodeStatus: e.episodeStatus, markerState: e.markerState,
    scored: Object.keys(e.selections).length > 0,
  }
}

/** 单元筛选 / filter units by query. */
function filterUnits(
  units: readonly ExperimentUnit[], query: UnitQuery,
): { items: ExperimentUnit[]; total: number } {
  let items = units.filter(u => matches(u, query))
  items.sort((a, b) => byString(a.unitId, b.unitId))
  return { items, total: items.length }
}

/** 一条查询谓词（短）/ one query predicate (short). */
function matches(u: ExperimentUnit, q: UnitQuery): boolean {
  if (q.bench !== undefined && u.bench !== q.bench) return false
  if (q.substrate !== undefined && u.substrate !== q.substrate) return false
  if (q.mode !== undefined && u.mode !== q.mode) return false
  if (q.k !== undefined && u.k !== q.k) return false
  if (q.status !== undefined && !u.modes.includes(q.mode ?? 'agg')) return false
  if (q.q !== undefined && !u.unitId.includes(q.q)) return false
  return true
}

/** 通用分页 / generic pagination. */
function paginate<T>(items: readonly T[], cursor: string | undefined, limit: number, total: number | null): Paged<T> {
  const start = cursor === undefined ? 0 : Math.max(0, Number(cursor) || 0)
  const slice = items.slice(start, start + limit)
  const next = start + limit < items.length ? String(start + limit) : null
  return { items: slice, nextCursor: next, total }
}

/** 对比两代单元键，得出变更集 / diff unit keys across generations. */
function diffKeys(
  previous: ReadonlyMap<UnitId, ExperimentUnit>, next: ReadonlyMap<UnitId, ExperimentUnit>,
): SnapshotChange {
  const added = [...next.keys()].filter(k => !previous.has(k)).sort(byString)
  const removed = [...previous.keys()].filter(k => !next.has(k)).sort(byString)
  const updated = [...next.keys()].filter(k => previous.has(k) && previous.get(k) !== next.get(k)).sort(byString)
  return { added, updated, removed }
}

/** 指纹表的稳定摘要（用于幂等判定）/ a stable digest of the fingerprint table. */
function fingerprintDigest(fingerprints: ReadonlyMap<string, string>): string {
  return [...fingerprints.entries()]
    .map(([path, hash]) => `${path}:${hash}`)
    .sort(byString)
    .join('|')
}
