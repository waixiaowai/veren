/**
 * @veren/harness2 服务契约与令牌：三个核心域的固定门面。
 * 这是所有域实现共享的唯一契约面——接口 + defineToken + 构造依赖，
 * 不含任何实现，保证 catalog / recursion / score 可以独立实现、并行开发。
 *
 * @veren/harness2 service contracts and tokens: the fixed face of the three
 * core domains. This is the single shared contract — interfaces + defineToken
 * + constructor deps, no implementation — so catalog / recursion / score can
 * be implemented independently and in parallel.
 *
 * @module @veren/harness2/contracts
 */
import { defineToken } from '@veren/core'
import type { Context } from '@deepseek-ai/cordis'
import type { ArtifactSource } from './artifact-source.ts'
import type {
  EpisodeQuery, IdentityVerdict, Mode, Paged, ReindexResult, ReindexScope,
  SnapshotChange, SnapshotMeta, StageLabel, SummarizeOptions, UnitId, UnitQuery,
  TaskId, TaskSlug, Warning,
} from './types.ts'
import type {
  CompareMatrix, ExperimentUnit, RecursionNode, RecursionProjection,
  ScoreRow, ScoresResponse, TaskEpisode, TaskEpisodeSummary,
} from './model.ts'

/** 所有域服务共享的最小依赖 / the minimal deps shared by every domain service. */
export interface ServiceDeps {
  /** 宿主 context（用于 emit 变更事件）/ host context (to emit change events). */
  readonly ctx: Context
  /** 运行根只读产物源 / the read-only runs-root artifact source. */
  readonly source: ArtifactSource
}

/** catalog 构造依赖 / catalog constructor deps. */
export interface CatalogDeps extends ServiceDeps {
  /** 列表默认分页 / default page size for list queries. */
  readonly defaultLimit: number
}

/** recursion 构造依赖（内部依赖 catalog 契约）/ recursion deps (depends on catalog). */
export interface RecursionDeps extends ServiceDeps {
  readonly catalog: CatalogService
}

/** score 构造依赖（内部依赖 catalog 契约）/ score deps (depends on catalog). */
export interface ScoreDeps extends ServiceDeps {
  readonly catalog: CatalogService
}

/**
 * catalog 服务：事实入口，可查询、可判定一致性、可重建的读模型。
 * catalog service: the fact entry — a queryable, consistency-checked,
 * rebuildable read model. Mirrors design/modules/catalog.md §1.3.
 */
export interface CatalogService {
  /** 读取当前快照；不触发扫描 / read the current snapshot without scanning. */
  snapshot(): SnapshotMeta
  /** 按查询分页列出单元 / list units by query (paged). */
  listUnits(query: UnitQuery): Paged<ExperimentUnit>
  /** 取单个单元；不存在返回 null / get one unit; null when missing. */
  getUnit(unitId: UnitId): ExperimentUnit | null
  /** 列出单元下的任务摘要 / list episode summaries of a unit. */
  listEpisodes(unitId: UnitId, query: EpisodeQuery): Paged<TaskEpisodeSummary>
  /** 取单个任务记录；不存在返回 null / get one episode; null when missing. */
  getEpisode(unitId: UnitId, taskSlug: TaskSlug): TaskEpisode | null
  /** 重扫；同 scope 并发返回同一 Promise / reindex; same scope shares one Promise. */
  reindex(scope?: ReindexScope): Promise<ReindexResult>
  /** 关注快照代次变化；返回取消函数 / observe generation changes; returns a cancel fn. */
  onChange(listener: (meta: SnapshotMeta, changed: SnapshotChange) => void): () => void
  /** 一致性报告（按单元/任务/全局三级）/ the consistency report. */
  warnings(): readonly Warning[]
  /** 口径一致性判定 / the identity verdict of one unit. */
  identity(unitId: UnitId): IdentityVerdict
}

/** catalog 服务令牌 / catalog service token. */
export const CatalogToken = defineToken<CatalogService>('harness2-catalog')

/**
 * recursion 服务：从产物重建提议/探针/组合/反思过程。
 * recursion service: rebuild the propose/probe/compose/reflect process.
 * Mirrors design/modules/recursion.md §1.3.
 */
export interface RecursionService {
  /** 构建投影；依据不足返回部分投影 + unavailable / project; partial on thin evidence. */
  project(unitId: UnitId, taskSlug: TaskSlug, mode: Mode): Promise<RecursionProjection>
  /** 单阶段详情；不存在返回 null / one node; null when missing. */
  node(unitId: UnitId, taskSlug: TaskSlug, label: StageLabel): Promise<RecursionNode | null>
}

/** recursion 服务令牌 / recursion service token. */
export const RecursionToken = defineToken<RecursionService>('harness2-recursion')

/**
 * score 服务：把判分记录合成为测量结论、告警与花费。
 * score service: aggregate judged rows into conclusions, warnings and spend.
 * Mirrors design/modules/score.md §1.3.
 */
export interface ScoreService {
  /** 单元聚合 / summarize one unit. */
  summarize(unitId: UnitId, options?: SummarizeOptions): Promise<ScoresResponse>
  /** 单任务两模式判分行 / the two mode rows of one task. */
  row(unitId: UnitId, taskSlug: TaskSlug): Promise<{ agg: ScoreRow | null; seq: ScoreRow | null }>
  /** 多单元对照矩阵 / compare multiple units into a matrix. */
  compare(units: readonly UnitId[], metric: string, tasks?: readonly TaskId[]): Promise<CompareMatrix>
}

/** score 服务令牌 / score service token. */
export const ScoreToken = defineToken<ScoreService>('harness2-score')
