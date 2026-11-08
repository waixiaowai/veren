/**
 * Package snapshots: the immutable content identity of one published plugin version.
 * A snapshot records every file's path, sha256 and size plus the resolved entry module,
 * so a licensed run loads exactly the bytes the author published instead of whatever the
 * host happens to have installed. The content hash is order-independent: files are sorted
 * by path and each contributes `${path}\0${sha256}\n` to one sha256.
 *
 * 版本快照：一个已发布插件版本不可变的内容身份。快照记录每个文件的路径、sha256 与字节数，以及解析后的入口
 * 模块，因此已授权运行加载的正是作者发布的那份字节，而不是宿主碰巧安装的东西。内容哈希与顺序无关：文件按
 * 路径排序，每项向同一个 sha256 贡献 `${path}\0${sha256}\n`。
 *
 * @module @veren/game-domain/plugin-snapshot
 */

import { createHash } from 'node:crypto'

/** One file of a package snapshot. 包快照中的一个文件。 */
export interface PackageFileFact {
  /** The path relative to the package root, with `/` separators. 相对包根的路径，用 `/` 分隔。 */
  readonly path: string
  /** The lowercase hex sha256 of the file bytes. 文件字节的小写十六进制 sha256。 */
  readonly sha256: string
  readonly bytes: number
}

/** The immutable content identity of one published plugin version. 一个已发布插件版本的不可变内容身份。 */
export interface PackageSnapshot {
  readonly offerName: string
  readonly version: string
  /** The sha256 over the sorted `${path}\0${sha256}\n` records. 对排序后的 `${path}\0${sha256}\n` 记录求得的 sha256。 */
  readonly contentHash: string
  /** The absolute host path of the entry module. 入口模块在宿主上的绝对路径。 */
  readonly entryLocator: string
  /** The absolute root directory of the snapshot copy. 快照副本的绝对根目录。 */
  readonly rootDir: string
  readonly files: readonly PackageFileFact[]
  /** The package's dependencies and peerDependencies. 包的 dependencies 与 peerDependencies。 */
  readonly dependencies: Readonly<Record<string, string>>
  readonly capturedAt: number
}

/**
 * Hash one file set into the snapshot's content identity. File order never matters.
 * 把一个文件集合哈希成快照的内容身份。文件顺序无关。
 * @param files - the file facts to hash. 待哈希的文件事实。
 * @returns the lowercase hex sha256 of the sorted records. 排序记录的小写十六进制 sha256。
 */
export function contentHashOf(files: readonly PackageFileFact[]): string {
  const records = [...files].sort(comparePaths).map(file => `${file.path}\u0000${file.sha256}\n`)
  return createHash('sha256').update(records.join(''), 'utf8').digest('hex')
}

/**
 * Whether a file set is exactly the one the snapshot recorded.
 * 一个文件集合是否与快照记录的那一份完全一致。
 * @param snapshot - the recorded snapshot. 已记录的快照。
 * @param files - the files to compare. 待比较的文件。
 * @returns true only when the content hash is identical. 仅当内容哈希完全一致时为真。
 */
export function snapshotMatches(snapshot: PackageSnapshot, files: readonly PackageFileFact[]): boolean {
  return contentHashOf(files) === snapshot.contentHash
}

/** Compare two package paths in code-unit order, independent of locale. 按码元顺序比较两个包路径，与语言环境无关。 */
function comparePaths(left: PackageFileFact, right: PackageFileFact): number {
  if (left.path === right.path) return 0
  return left.path < right.path ? -1 : 1
}
