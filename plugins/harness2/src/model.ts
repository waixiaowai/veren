/**
 * @veren/harness2 读模型实体（数据字典 1.2–1.13）。
 * 只放类型：catalog 归一化产物、recursion 投影、score 行/结论的形状。
 * 全部字段 camelCase；snake_case → camelCase 转换只发生在 catalog 扫描层。
 *
 * @veren/harness2 read-model entities (data dictionary 1.2–1.13).
 * Types only: catalog-normalized records, recursion projections, score rows.
 * All fields are camelCase; the snake_case → camelCase conversion happens
 * only in the catalog scan layer.
 *
 * @module @veren/harness2/model
 */
import type {
  Bench, EntryKey, EpisodeStatus, HarnessFingerprint, MarkerState, Mode, RunId,
  StageDim, StageLabel, StageOutcome, Subset, Substrate, TaskId, TaskSlug,
  UnitId, Warning, Unavailable, EdgeKind, EdgeEvidence, Metric,
  IdentityVerdict, BaseComparison,
} from './types.ts'

/** 预算账本 / budget ledger (data 1.9). */
export interface Ledger {
  readonly R: number
  readonly expectedR: number
  readonly P: number
  readonly expectedP: number
  readonly sessionAttempts: number
  readonly usd: number
  readonly rolloutUsd: number
  readonly sessionUsd: number
  readonly rollouts: readonly string[]
  readonly sessions: readonly string[]
  readonly identityOk: boolean
}

/** 候选多样性统计 / candidate diversity (data 1.8). */
export interface Similarity {
  readonly n: number
  readonly nDistinct: number
  readonly meanLineJaccard: number
}

/** 可迁移经验 / transferable experience (data 1.14). */
export interface Experience {
  readonly cue: string
  readonly lesson: string
  readonly evidence: string
  readonly confidence: string
}

/** 参考执行 / base run (data 1.4). 运行时字段可为 null（产物未序列化）。 */
export interface BaseRun {
  readonly label: StageLabel
  readonly runId: RunId
  readonly runDir: string
  readonly probeOk: boolean | null
  readonly delivered: boolean | null
  readonly costUsd: number | null
  readonly wallSeconds: number | null
  readonly error: string | null
  readonly markerState: MarkerState
}

/** 单个改进阶段 / one improvement stage (data 1.5). */
export interface Stage {
  readonly label: StageLabel
  readonly dim: StageDim
  readonly outcome: StageOutcome
  readonly fellBack: boolean
  readonly keptBase: boolean
  readonly executionFailed: boolean
  readonly attempts: number
  readonly usd: number
  readonly cached: boolean
  readonly notes: string | null
  readonly error: string | null
}

/** 单个模式的记录 / one mode record (data 1.5). */
export interface ModeRecord {
  readonly mode: Mode
  readonly finals: readonly string[]
  readonly ok: boolean
  readonly fellBack: readonly string[]
  readonly keptBase: readonly string[]
  readonly similarity: Similarity | null
  readonly ledger: Ledger | null
  readonly stages: readonly Stage[]
  readonly errors: readonly string[]
}

/** 采纳/选择记录 / selection record (data 1.6). */
export interface Selection {
  readonly chosenLabel: string
  readonly chosenRunId: string
  readonly chosenRunDir: string | null
  readonly chosenIsBase: boolean
  readonly chosenTreeIsBase: boolean | null
  readonly harnessFingerprint: HarnessFingerprint | null
  readonly why: string
  readonly idMap: Readonly<Record<string, string>>
  readonly dropped: readonly string[]
  readonly nCandidates: number
  readonly ok: boolean
  readonly fallback: boolean
  readonly trivial: boolean
  readonly evidence: string
  readonly experience: Experience | null
  readonly selectedAt: string | null
  readonly usd: number
  readonly error: string | null
}

/** 任务单元 / task episode (data 1.3). */
export interface TaskEpisode {
  readonly unitId: UnitId
  readonly taskId: TaskId
  readonly taskSlug: TaskSlug
  readonly domain: string
  readonly k: number
  readonly seed: number | null
  readonly episodeStatus: EpisodeStatus
  readonly inputsFingerprint: string | null
  readonly baseRuns: readonly BaseRun[]
  readonly modes: Readonly<Partial<Record<Mode, ModeRecord>>>
  readonly selections: Readonly<Partial<Record<Mode, Selection>>>
  readonly errors: readonly string[]
  readonly markerState: MarkerState
}

/** 任务列表行 / task list row. */
export interface TaskEpisodeSummary {
  readonly taskId: TaskId
  readonly taskSlug: TaskSlug
  readonly domain: string
  readonly episodeStatus: EpisodeStatus
  readonly markerState: MarkerState
  readonly scored: boolean
}

/** 实验单元 / experiment unit (data 1.2). */
export interface ExperimentUnit {
  readonly unitId: UnitId
  readonly bench: Bench
  readonly substrate: Substrate
  readonly subset: Subset | null
  readonly mode: Mode
  readonly k: number
  readonly seed: number | null
  readonly tag: string
  readonly modes: readonly Mode[]
  readonly episodeCount: number
  readonly scoredCount: number
  readonly lastWriteAt: string
  readonly identityOk: boolean
  readonly mismatchedKeys: readonly string[]
  readonly warnings: readonly Warning[]
}

/** 递归节点 / recursion node (recursion contract 1.3). */
export interface RecursionNode {
  readonly label: StageLabel
  readonly dim: StageDim
  readonly outcome: StageOutcome
  readonly harnessFingerprint: HarnessFingerprint | null
  readonly fellBack: boolean
  readonly keptBase: boolean
  readonly executionFailed: boolean
  readonly efforts: { readonly attempts: number; readonly usd: number; readonly cached: boolean }
  readonly notes: string | null
  readonly error: string | null
  readonly probe: {
    readonly ok: boolean | null
    readonly delivered: boolean | null
    readonly costUsd: number | null
    readonly wallSeconds: number | null
  }
}

/** 递归血缘边 / recursion lineage edge. */
export interface RecursionEdge {
  readonly from: string
  readonly to: string
  readonly kind: EdgeKind
  readonly evidence: EdgeEvidence
}

/** 证据引用 / evidence reference. */
export interface EvidenceRef {
  readonly label: string
  readonly poolDir: string | null
  readonly decisionNote: string | null
  readonly diffAvailable: boolean
  readonly rolloutAvailable: boolean
  readonly fingerprintMatches: boolean | null
}

/** 采纳归属 / adoption attribution. */
export interface Adopted {
  readonly label: string | null
  readonly runId: string | null
  readonly isBase: boolean
  readonly reason: string
  readonly idMap: Readonly<Record<string, string>>
}

/** 递归过程投影 / recursion projection. */
export interface RecursionProjection {
  readonly unitId: UnitId
  readonly taskId: TaskId
  readonly mode: Mode
  readonly k: number
  readonly nodes: readonly RecursionNode[]
  readonly edges: readonly RecursionEdge[]
  readonly adopted: Adopted
  readonly evidence: readonly EvidenceRef[]
  readonly similarity: Similarity | null
  readonly experience: Experience | null
  readonly unavailable: readonly Unavailable[]
}

/** 判分行 / scored row (score contract 1.3 / data 1.10). */
export interface ScoreRow {
  readonly taskId: TaskId
  readonly mode: Mode
  readonly k: number
  readonly label: string
  readonly runId: string
  readonly chosenIsBase: boolean
  readonly selectedAt: string | null
  readonly nPassed: number | null
  readonly nCriteria: number | null
  readonly allPass: boolean
  readonly metric: string | null
  readonly frac: number | null
  readonly graded: boolean
  readonly error: string | null
  readonly stale: boolean
}

/** 每组 (mode,k) 的测量结论 / score summary per (mode,k) (data 1.10). */
export interface ScoreSummary {
  readonly mode: Mode
  readonly k: number
  readonly n: number
  readonly nUngraded: number
  readonly score: number | null
  readonly allPass: number | null
  readonly keptBase: number
  readonly choseFinal: number
  readonly choseCandidate: number
  readonly fellBack: number
  readonly usd: number
  readonly metrics: readonly string[]
}

/** 对照矩阵单元 / comparison-matrix cell. */
export interface CompareCell {
  readonly unitId: UnitId
  readonly taskSlug: TaskSlug
  readonly value: number | null
  readonly graded: boolean
  readonly n: number | null
  readonly warnings: readonly Warning[]
}

/** 对照矩阵 / comparison matrix. */
export interface CompareMatrix {
  readonly units: readonly UnitId[]
  readonly tasks: readonly TaskId[]
  readonly cells: readonly CompareCell[]
  readonly caliberMismatch: boolean
  readonly calibers: Readonly<Record<string, string>>
}

/** 单元聚合返回 / summarize return. */
export interface ScoresResponse {
  readonly summaries: readonly ScoreSummary[]
  readonly warnings: readonly Warning[]
  readonly base: BaseComparison
  readonly identity: IdentityVerdict
  readonly generatedAt: string
}

/** 经验库条目键占位（供 export 外围模块复用）/ library entry key forwarded for export module. */
export type { EntryKey, Metric, Substrate, Bench, Subset, UnitId, TaskId, TaskSlug, HarnessFingerprint, Warning }
