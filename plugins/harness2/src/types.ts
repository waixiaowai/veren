/**
 * @veren/harness2 叶子类型面：品牌 ID、闭集联合、告警与查询契约。
 * 只放类型，不放任何运行时代码（AGENTS.md：src/types.ts 只放类型）。
 * 本文件不 import 包内任何其他模块，保证分层无环。
 *
 * @veren/harness2 leaf type surface: branded IDs, closed unions, warnings,
 * and query contracts. Types only — no runtime code. This file imports no
 * other in-package module, keeping the layering acyclic.
 *
 * 命名与 deepseek/google-research/harness2/design 数据字典一一对应，
 * 三个核心域与消费方共用同一套，禁止同物异名/影子副本。
 * Names mirror the design data dictionary; shared by all three core domains
 * and consumers — no aliases, no shadow copies.
 *
 * @module @veren/harness2/types
 */

/** 零运行时开销的品牌类型 / zero-runtime-cost brand (AGENTS: cross-boundary IDs use brand). */
declare const brand: unique symbol
export type Branded<B extends string> = string & { readonly [brand]: B }

/** 实验单元主键（命名空间串）/ experiment-unit primary key (namespace string). */
export type UnitId = Branded<'UnitId'>
/** 基准任务标识，可含 `/` / benchmark task id, may contain `/`. */
export type TaskId = Branded<'TaskId'>
/** 任务目录段（`/` 折叠为 `__`）/ task directory segment (`/` folded to `__`). */
export type TaskSlug = Branded<'TaskSlug'>
/** 阶段/候选标签 / stage/candidate label. */
export type StageLabel = Branded<'StageLabel'>
/** 运行标识 `unitId/taskId/label` / run id. */
export type RunId = Branded<'RunId'>
/** 树指纹（16 位 hex 或 base/absent）/ harness fingerprint. */
export type HarnessFingerprint = Branded<'HarnessFingerprint'>
/** 经验库条目键 / library entry key. */
export type EntryKey = Branded<'EntryKey'>

/** 基准 / benchmark. */
export type Bench = 'jb' | 'lab' | 'wb'
/** 执行器 / executor substrate. */
export type Substrate = 'oc' | 'cx'
/** 递归模式（磁盘 token）/ recursion mode (on-disk token). */
export type Mode = 'agg' | 'seq'
/** 子集（仅 wb）/ subset (wb only). */
export type Subset = 'office' | 'web' | 'code'
/** 任务单元状态 / task episode status. */
export type EpisodeStatus = 'running' | 'skipped' | 'ok' | 'partial' | 'base-failed'
/** 完成标记推导状态 / completion-marker derived state. */
export type MarkerState = 'present' | 'missing' | 'stale' | 'mismatch'
/** 阶段维度 / stage dimension. */
export type StageDim = 'INV' | 'DOM' | 'AGG' | 'COMPOSE' | 'BASE'
/** 阶段结果 / stage outcome. */
export type StageOutcome = 'final' | 'candidate' | 'base' | 'failed'
/** 阶段血缘边类型 / recursion edge kind. */
export type EdgeKind = 'inherits' | 'combines' | 'probe'
/** 血缘证据类型 / edge evidence kind. */
export type EdgeEvidence = 'label-convention' | 'finals' | 'pool-directory'
/** 对照指标 / comparison metric. */
export type Metric = 'partial' | 'allPass' | 'score'
/** 告警级别 / warning severity. */
export type Severity = 'info' | 'warning' | 'blocking'

/** catalog 一致性告警码 / catalog consistency warning codes. */
export type CatalogWarningCode =
  | 'SUMMARY_CORRUPT' | 'MARKER_MISSING' | 'MARKER_STALE' | 'MARKER_MISMATCH'
  | 'RUN_IDENTITY_MISMATCH' | 'BUDGET_DRIFT' | 'NAMESPACE_AMBIGUOUS'
  | 'INDEX_STALE' | 'RUNS_ROOT_UNREADABLE'

/** score 测量告警码 / score measurement warning codes. */
export type ScoreWarningCode =
  | 'NOISE_FLOOR' | 'FINAL_PICK_LOW' | 'BASE_PICK_HIGH' | 'FELL_BACK'
  | 'MIXED_UNITS' | 'LEDGER_DRIFT' | 'IDENTITY_MISMATCH'
  | 'SCORE_NO_GRADED' | 'JUDGE_UNGRADED'

/** recursion 不可用原因码 / recursion unavailability reason codes. */
export type UnavailableCode =
  | 'EVIDENCE_UNAVAILABLE' | 'CANDIDATE_UNRESOLVED' | 'RECURSION_INCOMPLETE'

/** 统一告警（catalog 与 score 共用一份）/ one warning shared by catalog and score. */
export interface Warning {
  readonly code: CatalogWarningCode | ScoreWarningCode
  readonly severity: Severity
  readonly scope: string
  readonly message: string
  readonly unitId?: UnitId
  readonly taskId?: TaskId
}

/** 不可用字段项（产物缺字段时带原因码，禁止补猜）/ a missing field with its reason code. */
export interface Unavailable {
  readonly path: string
  readonly code: UnavailableCode
  readonly reason: string
}

/** 快照元信息 / immutable snapshot metadata. */
export interface SnapshotMeta {
  readonly generation: number
  readonly root: string
  readonly scannedAt: string
  readonly filesSeen: number
  readonly filesChanged: number
  readonly broken: ReadonlyArray<{ path: string; code: string }>
}

/** 单元列表查询 / unit list query. */
export interface UnitQuery {
  readonly bench?: Bench
  readonly substrate?: Substrate
  readonly subset?: Subset
  readonly k?: number
  readonly mode?: Mode
  readonly seed?: number
  readonly tag?: string
  readonly status?: EpisodeStatus
  readonly q?: string
  readonly cursor?: string
  readonly limit?: number
}

/** 任务列表查询 / episode list query. */
export interface EpisodeQuery {
  readonly status?: EpisodeStatus
  readonly domain?: string
  readonly sort?: string
  readonly cursor?: string
  readonly limit?: number
}

/** 分页包装 / paged result wrapper. */
export interface Paged<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
  readonly total: number | null
}

/** 重扫范围 / reindex scope. */
export interface ReindexScope {
  readonly unitId?: UnitId
  readonly full?: boolean
}

/** 快照变更集 / snapshot change set. */
export interface SnapshotChange {
  readonly added: readonly string[]
  readonly updated: readonly string[]
  readonly removed: readonly string[]
}

/** 重扫结果 / reindex result. */
export interface ReindexResult {
  readonly ok: boolean
  readonly meta: SnapshotMeta
  readonly changed: SnapshotChange
  readonly warnings: readonly Warning[]
}

/** 聚合选项 / score summarize options. */
export interface SummarizeOptions {
  readonly mode?: Mode
  readonly k?: number
}

/** 口径一致性判定 / identity verdict. */
export interface IdentityVerdict {
  readonly ok: boolean
  readonly mismatchedKeys: readonly string[]
}

/** 基线对照 / baseline comparison. */
export interface BaseComparison {
  readonly baseScore: number | null
  readonly refinedScore: number | null
  readonly delta: number | null
  readonly baseN: number
  readonly note: string
}
