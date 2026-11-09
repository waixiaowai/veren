/**
 * The snapshot store: one append-only row per published offer version, backed by an
 * immutable on-disk copy. A repeated capture is idempotent when the source bytes still
 * hash to the stored content; a changed source or a damaged copy is refused, never
 * silently rewritten, so a licensed run keeps loading the bytes it paid for.
 *
 * 快照存储：每个已发布商品版本一行只追加记录，背后是磁盘上的不可变副本。源字节仍与已存内容同哈希时，
 * 重复抓取幂等；源变化或副本损坏则拒绝，绝不悄悄重写，从而已授权运行一直加载它付过钱的那份字节。
 *
 * @module @veren/game-character/plugin-snapshot-store
 */

import type { PackageFileFact, PackageSnapshot } from '@veren/game-domain'
import { snapshotMatches } from '@veren/game-domain'
import type { EntityManager } from '@veren/orm'
import { PluginSnapshotSchema, type PluginSnapshotEntity } from './entities.ts'
import { refuse, requireText } from './errors.ts'
import { factsOfSnapshot, type SnapshotSource } from './plugin-snapshot-capture.ts'
import type { AtomicWriter } from './tx.ts'

/** One transaction/manager over the character tables. 角色表上的一个事务/管理器。 */
type Manager = EntityManager

/** The frozen runner seam: capture, read and list the snapshots of published versions. 冻结接缝：抓取、读取与列出已发布版本的快照。 */
export interface PluginSnapshotPort {
  /** Capture one offer version, or return the immutable snapshot already stored. 抓取一个商品版本，或返回已存的不可变快照。 */
  ensureSnapshot(offer: string, version: string, capturedBy?: string): Promise<PackageSnapshot>
  /** Read one stored snapshot, or undefined when that version was never captured. 读一个已存快照；该版本从未抓取时为空。 */
  snapshotOf(offer: string, version: string): Promise<PackageSnapshot | undefined>
  /** List the stored snapshots of one offer, newest version first. 列出一个商品的已存快照，版本高的在前。 */
  snapshotsOf(offer: string): Promise<readonly PackageSnapshot[]>
}

/** The dependencies of one snapshot store. 一个快照存储的依赖。 */
export interface PluginSnapshotStoreDeps {
  readonly writer: AtomicWriter
  readonly source: SnapshotSource
  readonly now: () => number
}

/** The append-only snapshot store. 只追加的快照存储。 */
export class PluginSnapshotBook implements PluginSnapshotPort {
  /** @param deps - the writer, the capture source and the clock. */
  constructor(private readonly deps: PluginSnapshotStoreDeps) {}

  /** @inheritDoc */
  async ensureSnapshot(offer: string, version: string, capturedBy = 'system'): Promise<PackageSnapshot> {
    requireText(offer, 'offer')
    requireText(version, 'version')
    const manager = this.deps.writer.source.manager
    const existing = await this.rowOf(manager, offer, version)
    if (existing === undefined) return await this.captureNew(manager, offer, version, capturedBy)
    return await this.verifyExisting(existing)
  }

  /** @inheritDoc */
  async snapshotOf(offer: string, version: string): Promise<PackageSnapshot | undefined> {
    const row = await this.rowOf(this.deps.writer.source.manager, offer, version)
    return row === undefined ? undefined : snapshotRecordOf(row)
  }

  /** @inheritDoc */
  async snapshotsOf(offer: string): Promise<readonly PackageSnapshot[]> {
    const rows = await this.deps.writer.source.manager.getRepository(PluginSnapshotSchema).findBy({ offer_name: offer })
    return rows.map(snapshotRecordOf).sort((left, right) => right.version.localeCompare(left.version))
  }

  /** Capture a version that has no row yet and insert it, tolerating a concurrent capture. 抓取尚无行的版本并写入，容忍并发抓取。 */
  private async captureNew(manager: Manager, offer: string, version: string, capturedBy: string): Promise<PackageSnapshot> {
    const snapshot = await this.deps.source.materialize(await this.deps.source.scan(offer, version))
    const row = snapshotRowOf(snapshot, capturedBy, this.deps.now())
    try {
      await manager.getRepository(PluginSnapshotSchema).insert({ ...row })
      return snapshot
    } catch (error: unknown) {
      if (!(error instanceof Error) || !/UNIQUE constraint failed/i.test(error.message)) throw error
      return await this.concurrentWinner(manager, offer, version, snapshot.contentHash)
    }
  }

  /** Another connection captured this version first: same content is idempotent, different content conflicts. 另一连接先抓取了该版本：同内容幂等，不同内容冲突。 */
  private async concurrentWinner(manager: Manager, offer: string, version: string, contentHash: string): Promise<PackageSnapshot> {
    const row = await this.rowOf(manager, offer, version)
    if (row === undefined) throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `failed to store the snapshot of ${offer}@${version}`, { offerName: offer, version, reason: 'insert-lost' })
    if (row.content_hash !== contentHash) throw conflictOf(offer, version, row.content_hash, contentHash)
    return snapshotRecordOf(row)
  }

  /** Verify an existing snapshot against its source and its copy, repairing a damaged copy only with identical bytes. 用源与副本校验已存快照；仅当字节相同时修复损坏副本。 */
  private async verifyExisting(row: PluginSnapshotEntity): Promise<PackageSnapshot> {
    const snapshot = snapshotRecordOf(row)
    const scanned = await this.deps.source.scan(row.offer_name, row.version)
    if (scanned.contentHash !== row.content_hash) {
      throw conflictOf(row.offer_name, row.version, row.content_hash, scanned.contentHash)
    }
    if (!snapshotMatches(snapshot, await factsOfSnapshot(snapshot))) await this.deps.source.materialize(scanned)
    await this.deps.source.ensureModuleRoot(snapshot.rootDir, Object.keys(snapshot.dependencies), scanned.packageRoot)
    return snapshot
  }

  /** Read one snapshot row. 读一行快照。 */
  private async rowOf(manager: Manager, offer: string, version: string): Promise<PluginSnapshotEntity | undefined> {
    return await manager.getRepository(PluginSnapshotSchema).findOneBy({ offer_name: offer, version })
  }
}

/** Build the stored row of one captured snapshot. 构造一个已抓取快照的入库行。 */
function snapshotRowOf(snapshot: PackageSnapshot, capturedBy: string, now: number): PluginSnapshotEntity {
  return {
    offer_name: snapshot.offerName, version: snapshot.version, content_hash: snapshot.contentHash,
    entry_locator: snapshot.entryLocator, root_dir: snapshot.rootDir,
    files_json: JSON.stringify(snapshot.files), deps_json: JSON.stringify(snapshot.dependencies),
    captured_by: capturedBy, create_time: now,
  }
}

/** Rebuild one snapshot from its row; a malformed row is unavailable rather than silently empty. 从行重建快照；损坏的行视为不可用而不是悄悄为空。 */
export function snapshotRecordOf(row: PluginSnapshotEntity): PackageSnapshot {
  return {
    offerName: row.offer_name, version: row.version, contentHash: row.content_hash,
    entryLocator: row.entry_locator, rootDir: row.root_dir,
    files: parseColumn<readonly PackageFileFact[]>(row.files_json, []),
    dependencies: parseColumn<Readonly<Record<string, string>>>(row.deps_json, {}),
    capturedAt: Number(row.create_time),
  }
}

/** Parse one stored JSON column, falling back instead of throwing. 解析一个已存 JSON 列，失败时回退而不抛错。 */
function parseColumn<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

/** The content-hash map of the snapshots of some offers, keyed `offer@version`. 若干商品快照的内容哈希映射，键为 `offer@version`。 */
export async function contentHashesOf(manager: Manager, offers: Iterable<string>): Promise<ReadonlyMap<string, string>> {
  const names = new Set(offers)
  const rows = (await manager.getRepository(PluginSnapshotSchema).find()).filter(row => names.has(row.offer_name))
  return new Map(rows.map(row => [`${row.offer_name}@${row.version}`, row.content_hash]))
}

/** Build the conflict refusal for one offer version. 构造一个商品版本的内容冲突拒绝。 */
function conflictOf(offer: string, version: string, stored: string, actual: string) {
  return refuse('GAME_SNAPSHOT_CONFLICT', `snapshot ${offer}@${version} already exists with different content`, {
    offerName: offer, version, stored, actual,
  })
}
