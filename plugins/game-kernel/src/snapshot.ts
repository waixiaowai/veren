/**
 * The pre-dispatch workspace snapshot: a bounded, deterministic record of what
 * the workspace held before the run started. Acceptance compares against it, so
 * a file that already existed cannot be passed off as this run's delivery.
 *
 * 派发前工作区快照：对运行开始前工作区内容的有限、确定性记录。验收以它为基准，因此运行前就存在的文件不能冒充
 * 本次交付。
 *
 * @module @veren/game-kernel/snapshot
 */

import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import type { SnapshotFile, WorkspaceSnapshot } from './types.ts'

/** The bounds one snapshot respects. 一份快照遵守的上限。 */
export interface SnapshotCaps {
  /** The most files recorded; extra files are skipped and reported as truncated. 记录的最大文件数。 */
  readonly maxFiles: number
  /** Files larger than this get no hash, only a size and mtime. 超过此大小的文件只记大小与修改时间，不算哈希。 */
  readonly maxHashBytes: number
  /** Directory names never descended into. 永不进入的目录名。 */
  readonly ignore: readonly string[]
}

/** The snapshot caps a deployment starts from. 部署的起始快照上限。 */
export const DEFAULT_SNAPSHOT_CAPS: SnapshotCaps = {
  maxFiles: 2_000,
  maxHashBytes: 2 * 1024 * 1024,
  ignore: ['.git', 'node_modules', '.dsh-build', 'dist', '.design-doc'],
}

/**
 * Refuse a path that escapes its workspace by lexical containment.
 *
 * This check only folds `..` and compares strings; it cannot see a Windows junction
 * or any other reparse point. Physical containment therefore has to be checked by the
 * reader itself: {@link hashFile}, {@link snapshotWorkspace} and the acceptance
 * verifier all use `lstat` and skip or refuse links, and {@link isInsideReal} is the
 * resolved-path companion of this function.
 *
 * 拒绝逃出工作区的路径（词法包含）。本检查只折叠 `..` 再比较字符串，看不见 Windows junction 或其他重解析点。
 * 因此物理包含必须由读取方自行检查：{@link hashFile}、{@link snapshotWorkspace} 与验收器都用 `lstat`
 * 跳过或拒绝链接，{@link isInsideReal} 是本函数的“解析后路径”版本。
 * @param workspace - the authorised root.
 * @param target - the path to check.
 * @returns whether the lexical path is inside the root.
 */
export function isInside(workspace: string, target: string): boolean {
  const root = resolve(workspace)
  const candidate = resolve(target)
  return candidate === root || candidate.startsWith(root + sep)
}

/**
 * Refuse a path that escapes its workspace after the filesystem resolves every link.
 * A junction inside the workspace can point anywhere; lexical containment misses it,
 * a real-path comparison does not. The target must exist.
 * 拒绝经文件系统解析全部链接后仍逃出工作区的路径。工作区内的 junction 可以指向任意位置：词法包含看不见它，
 * 真实路径比较能看见。目标必须存在。
 * @param workspace - the authorised root.
 * @param target - the path to check; it must exist.
 * @returns whether the resolved target is still inside the resolved root.
 */
export async function isInsideReal(workspace: string, target: string): Promise<boolean> {
  try {
    const [root, candidate] = await Promise.all([realpath(resolve(workspace)), realpath(resolve(target))])
    return isInside(root, candidate)
  } catch {
    return false
  }
}

/**
 * Hash one file, or return undefined when it is missing or any link leads to it.
 * Neither the file itself nor any ancestor may be a symbolic link or junction:
 * following one would read bytes outside the workspace, so the file is unreadable.
 * @param path - the absolute file path.
 * @returns the SHA-256 hex digest, or undefined.
 */
export async function hashFile(path: string): Promise<string | undefined> {
  try {
    if (await linkOnPath(path)) return undefined
    const bytes = await readFile(path)
    return createHash('sha256').update(bytes).digest('hex')
  } catch {
    return undefined
  }
}

/**
 * Whether the path itself or any ancestor is a link. A component walk is required
 * because `lstat` on the final path already resolves every intermediate junction.
 * 判断路径自身或任一祖先是否为链接。必须逐级检查，因为对末级路径做 `lstat` 时中间的 junction 已被解析。
 */
async function linkOnPath(path: string): Promise<boolean> {
  let current = resolve(path)
  for (;;) {
    const info = await lstat(current).catch(() => undefined)
    if (info === undefined) return false
    if (info.isSymbolicLink()) return true
    const parent = dirname(current)
    if (parent === current) return false
    current = parent
  }
}

/**
 * Take one bounded snapshot of a workspace.
 * @param workspace - the absolute workspace directory.
 * @param caps - the bounds; defaults to {@link DEFAULT_SNAPSHOT_CAPS}.
 * @returns the files present when the snapshot was taken.
 */
export async function snapshotWorkspace(
  workspace: string, caps: SnapshotCaps = DEFAULT_SNAPSHOT_CAPS,
): Promise<WorkspaceSnapshot> {
  const root = resolve(workspace)
  const files: SnapshotFile[] = []
  await walk(root, root, caps, files)
  files.sort((left, right) => left.path.localeCompare(right.path))
  return { workspace: root, takenAt: Date.now(), files }
}

/** Walk one directory depth-first, appending files until the cap is hit. 深度优先遍历目录，达到上限即停止。 */
async function walk(root: string, dir: string, caps: SnapshotCaps, out: SnapshotFile[]): Promise<void> {
  if (out.length >= caps.maxFiles) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (out.length >= caps.maxFiles) return
    if (caps.ignore.includes(entry.name)) continue
    // A junction or symbolic link is a reparse point that may point outside the
    // workspace; descending into it would record foreign files as workspace content.
    // junction 或符号链接是可能指向工作区外的重解析点；进入它会把外部文件记成工作区内容。
    if (entry.isSymbolicLink()) continue
    const absolute = join(dir, entry.name)
    if (entry.isDirectory()) { await walk(root, absolute, caps, out); continue }
    if (!entry.isFile()) continue
    out.push(await describeFile(root, absolute, caps))
  }
}

/** Describe one file for the snapshot, hashing only small ones. 为快照描述一个文件，只对较小文件求哈希。 */
async function describeFile(root: string, absolute: string, caps: SnapshotCaps): Promise<SnapshotFile> {
  const info = await lstat(absolute)
  const path = relative(root, absolute).split(sep).join('/')
  const hash = info.size > caps.maxHashBytes ? '' : await hashFile(absolute) ?? ''
  return { path, size: info.size, hash, mtimeMs: Math.round(info.mtimeMs) }
}
