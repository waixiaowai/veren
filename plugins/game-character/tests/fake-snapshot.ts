/**
 * A filesystem-free snapshot port for the plugin-economy fixtures. It returns deterministic
 * snapshots so the author flow (publish, detail, workbench) can be exercised without a real
 * host profile, and it can be told to fail so a test can assert publication refuses.
 *
 * 插件经济夹具使用的、不碰文件系统的快照端口。它返回确定性快照，使作者闭环（发布、详情、工作台）无需真实宿主
 * profile 即可被覆盖；也可以让它失败，以便测试断言发布被拒绝。
 *
 * @module @veren/game-character/tests/fake-snapshot
 */

import { createHash } from 'node:crypto'
import type { PackageSnapshot } from '@veren/game-domain'
import { refuse } from '../src/errors.ts'
import type { PluginSnapshotPort } from '../src/plugin-snapshot-store.ts'

/** The deterministic snapshot of one offer version. 一个商品版本的确定性快照。 */
export function fakeSnapshot(offerName: string, version: string): PackageSnapshot {
  const contentHash = createHash('sha256').update(`${offerName}\u0000${version}`, 'utf8').digest('hex')
  const rootDir = `/snapshots/${offerName}/${version}`
  return {
    offerName, version, contentHash,
    entryLocator: `${rootDir}/dist/index.js`, rootDir,
    files: [{ path: 'package.json', sha256: contentHash, bytes: 32 }],
    dependencies: {}, capturedAt: 1,
  }
}

/** A working snapshot port over {@link fakeSnapshot}. 基于 {@link fakeSnapshot} 的可用快照端口。 */
export function fakeSnapshotPort(): PluginSnapshotPort {
  const stored = new Map<string, PackageSnapshot>()
  const key = (offer: string, version: string): string => `${offer}@${version}`
  return {
    ensureSnapshot: async (offer, version) => {
      const existing = stored.get(key(offer, version))
      if (existing !== undefined) return existing
      const snapshot = fakeSnapshot(offer, version)
      stored.set(key(offer, version), snapshot)
      return snapshot
    },
    snapshotOf: async (offer, version) => stored.get(key(offer, version)),
    snapshotsOf: async offer => [...stored.values()].filter(snapshot => snapshot.offerName === offer),
  }
}

/** A snapshot port that always fails, for the "publication fails without a version row" case. 总是失败的快照端口，用于「发布失败不落版本行」用例。 */
export function failingSnapshotPort(): PluginSnapshotPort {
  const failed = (): never => {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', 'the package is not resolvable in this test host', { reason: 'package-not-resolvable' })
  }
  return { ensureSnapshot: async () => failed(), snapshotOf: async () => undefined, snapshotsOf: async () => [] }
}
