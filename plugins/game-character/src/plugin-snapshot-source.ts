/**
 * The configured capture source: one host profile base URL plus one snapshot directory,
 * wired to the raw scan/copy primitives. It is also where the snapshot's module root is
 * linked, so every materialized copy is importable by the runner before it is handed back.
 *
 * 已配置的抓取源：一个宿主 profile 基址加一个快照目录，接到原始扫描/拷贝原语上。快照模块根也在这里接好，
 * 因此每份落盘副本在被交回之前就已可被运行器 import。
 *
 * @module @veren/game-character/plugin-snapshot-source
 */

import type { PackageSnapshot } from '@veren/game-domain'
import {
  materialize, scanPackage, type ScannedPackage, type SnapshotCaptureSettings, type SnapshotSource,
} from './plugin-snapshot-capture.ts'
import { ensureModuleRoot } from './plugin-snapshot-modules.ts'

/** The production source over one host profile and one snapshot directory. 建在一个宿主 profile 与一个快照目录上的生产源。 */
export class HostSnapshotSource implements SnapshotSource {
  /** @param settings - the profile base URL, the snapshot root and the clock. */
  constructor(private readonly settings: SnapshotCaptureSettings) {}

  /** Scan one package version without copying it. 不拷贝地扫描一个包版本。 */
  async scan(offer: string, version: string): Promise<ScannedPackage> {
    return await scanPackage(this.settings, offer, version)
  }

  /** Copy one scanned package and make its module root importable. 拷贝一个已扫描包并让其模块根可被导入。 */
  async materialize(scan: ScannedPackage): Promise<PackageSnapshot> {
    const snapshot = await materialize(this.settings, scan)
    await ensureModuleRoot(snapshot.rootDir, this.settings.baseUrl, Object.keys(scan.dependencies), scan.packageRoot)
    return snapshot
  }

  /** Ensure an already materialized copy's module root is usable. 确保已落盘副本的模块根可用。 */
  async ensureModuleRoot(rootDir: string, dependencies: readonly string[], dependencySource: string): Promise<void> {
    await ensureModuleRoot(rootDir, this.settings.baseUrl, dependencies, dependencySource)
  }
}
