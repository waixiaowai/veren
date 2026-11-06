/**
 * catalog 快照存储：不可变快照的持有者，原子替换、代次递增、订阅通知。
 * 纯状态容器，不做 I/O；扫描在 catalog-scan.ts，编排在 catalog-service.ts。
 *
 * catalog snapshot store: holder of the immutable snapshot — atomic replace,
 * generation bump, subscriber notify. Pure state container, no I/O; scanning
 * lives in catalog-scan.ts and orchestration in catalog-service.ts.
 *
 * @module @veren/harness2/catalog/catalog-snapshot
 */
import type {
  SnapshotMeta, SnapshotChange, Warning, UnitId,
} from '../types.ts'
import type { ExperimentUnit, TaskEpisode } from '../model.ts'

/** 一代快照的完整内容（不可变）/ one immutable generation's full content. */
export interface SnapshotData {
  readonly meta: SnapshotMeta
  readonly units: ReadonlyMap<UnitId, ExperimentUnit>
  /** 键为 `${unitId}/${taskSlug}` / keyed by `${unitId}/${taskSlug}`. */
  readonly episodes: ReadonlyMap<string, TaskEpisode>
  readonly warnings: readonly Warning[]
}

/** 扫描产出的候选快照（尚未提交）/ a scanned, not-yet-committed snapshot. */
export interface ScannedSnapshot {
  readonly units: ReadonlyMap<UnitId, ExperimentUnit>
  readonly episodes: ReadonlyMap<string, TaskEpisode>
  readonly warnings: readonly Warning[]
  readonly filesSeen: number
}

/** 文件指纹表：路径 → 内容哈希（增量判定）/ file fingerprints: path → hash. */
export type Fingerprints = Map<string, string>

/** 空快照（generation 0，未扫描）/ the empty snapshot (generation 0, unscanned). */
export function emptySnapshot(root: string): SnapshotData {
  return {
    meta: { generation: 0, root, scannedAt: '', filesSeen: 0, filesChanged: 0, broken: [] },
    units: new Map(), episodes: new Map(), warnings: [],
  }
}

/** 快照存储：订阅、原子提交、代次管理 / store: subscribe, atomic commit, generation. */
export class CatalogSnapshot {
  private current: SnapshotData
  private readonly listeners = new Set<(meta: SnapshotMeta, changed: SnapshotChange) => void>()
  readonly fingerprints: Fingerprints = new Map()

  constructor(root: string) {
    this.current = emptySnapshot(root)
  }

  /** 当前快照（读永远看到完整一代）/ the current snapshot (readers see a full generation). */
  get data(): SnapshotData {
    return this.current
  }

  /** 当前代次 / current generation. */
  get generation(): number {
    return this.current.meta.generation
  }

  /**
   * 原子替换：复制候选内容为不可变快照，代次 +1，通知订阅者。
   * Atomic replace: freeze the scanned content, bump generation, notify.
   */
  commit(scanned: ScannedSnapshot, changed: SnapshotChange, now: string): SnapshotMeta {
    const meta: SnapshotMeta = {
      generation: this.current.meta.generation + 1,
      root: this.current.meta.root,
      scannedAt: now,
      filesSeen: scanned.filesSeen,
      filesChanged: changed.added.length + changed.updated.length + changed.removed.length,
      broken: scanned.warnings
        .filter(w => w.code === 'SUMMARY_CORRUPT')
        .map(w => ({ path: w.scope, code: w.code })),
    }
    this.current = { meta, units: scanned.units, episodes: scanned.episodes, warnings: scanned.warnings }
    for (const listener of this.listeners) listener(meta, changed)
    return meta
  }

  /** 注册订阅；返回取消函数 / register a listener; returns a cancel fn. */
  onChange(listener: (meta: SnapshotMeta, changed: SnapshotChange) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
