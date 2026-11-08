/**
 * Snapshot and hash safety around reparse points: a junction or symbolic link is
 * never followed, so the snapshot cannot record a file outside the workspace and a
 * hash cannot read one. The lexical containment check stays lexical; the real-path
 * check is the companion that sees what the link points at.
 *
 * 重解析点周围的快照与哈希安全：junction 或符号链接永不被跟随，因此快照不会记录工作区外的文件，哈希也不会读到它。
 * 词法包含检查保持词法；真实路径检查是看见链接指向何处的配套手段。
 *
 * @module @veren/game-kernel/tests/snapshot-links
 */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { hashFile, isInside, isInsideReal, snapshotWorkspace } from '../src/snapshot.ts'

const temporary: string[] = []

afterEach(async () => {
  for (const directory of temporary.splice(0)) await rm(directory, { recursive: true, force: true })
})

/** Create one temporary directory. 创建一个临时目录。 */
async function temporaryDirectory(prefix: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  temporary.push(directory)
  return directory
}

/**
 * Build one workspace with a real file, an outside directory with a secret file and a
 * junction from the workspace to that outside directory.
 * 建一个工作区：一个真实文件、一个含秘密文件的外部目录，以及一条从工作区到该外部目录的 junction。
 */
async function escapeFixture(): Promise<{ readonly root: string; readonly outside: string; readonly linked: boolean }> {
  const root = await temporaryDirectory('game-kernel-links-')
  const outside = await temporaryDirectory('game-kernel-outside-')
  await writeFile(join(root, 'real.txt'), 'inside\n')
  await writeFile(join(outside, 'secret.txt'), 'outside-secret\n')
  const linked = await linkDirectory(outside, join(root, 'link'))
  return { root, outside, linked }
}

/** Create one directory junction; false when the platform/account cannot. 创建目录 junction；平台或账户不支持时返回 false。 */
async function linkDirectory(target: string, path: string): Promise<boolean> {
  try {
    await symlink(target, path, process.platform === 'win32' ? 'junction' : 'dir')
    return true
  } catch {
    return false
  }
}

/** Create one file symbolic link; false when the account lacks the privilege. 创建文件符号链接；账户无权限时返回 false。 */
async function linkFile(target: string, path: string): Promise<boolean> {
  try {
    await symlink(target, path, 'file')
    return true
  } catch {
    return false
  }
}

describe('snapshot and reparse points', () => {
  it('records only real workspace files and skips a junction into another tree', async context => {
    const fixture = await escapeFixture()
    if (!fixture.linked) context.skip()
    const snapshot = await snapshotWorkspace(fixture.root)
    expect(snapshot.files.map(file => file.path)).toEqual(['real.txt'])
  })

  it('refuses to hash through a junction, so an outside file yields no digest', async context => {
    const fixture = await escapeFixture()
    if (!fixture.linked) context.skip()
    expect(await hashFile(join(fixture.outside, 'secret.txt'))).toMatch(/^[0-9a-f]{64}$/u)
    expect(await hashFile(join(fixture.root, 'link', 'secret.txt'))).toBeUndefined()
  })

  it('refuses to hash a symbolic link file instead of following it (skipped when the account cannot create file symlinks)', async context => {
    const root = await temporaryDirectory('game-kernel-filelink-')
    const outside = await temporaryDirectory('game-kernel-filelink-outside-')
    await writeFile(join(outside, 'secret.txt'), 'outside-secret\n')
    if (!(await linkFile(join(outside, 'secret.txt'), join(root, 'secret-link.txt')))) context.skip()
    expect(await hashFile(join(root, 'secret-link.txt'))).toBeUndefined()
    const snapshot = await snapshotWorkspace(root)
    expect(snapshot.files.map(file => file.path)).toEqual([])
  })
})

describe('containment checks', () => {
  it('folds .. and rejects absolute and UNC targets lexically', () => {
    expect(isInside('C:\\work', 'C:\\work\\a\\b.md')).toBe(true)
    expect(isInside('C:\\work', 'C:\\work\\..\\secret.md')).toBe(false)
    expect(isInside('C:\\work', 'C:\\Windows\\win.ini')).toBe(false)
    if (process.platform === 'win32') expect(isInside('C:\\work', '\\\\server\\share\\x.md')).toBe(false)
  })

  it('sees through a junction when resolving the real path', async context => {
    const fixture = await escapeFixture()
    if (!fixture.linked) context.skip()
    expect(await isInsideReal(fixture.root, join(fixture.root, 'real.txt'))).toBe(true)
    expect(await isInsideReal(fixture.root, join(fixture.root, 'link', 'secret.txt'))).toBe(false)
  })

  it('reports a missing path as not inside', async () => {
    const root = await temporaryDirectory('game-kernel-missing-')
    expect(await isInsideReal(root, join(root, 'nope.txt'))).toBe(false)
    await mkdir(join(root, 'nested'), { recursive: true })
    expect(await isInsideReal(root, join(root, 'nested'))).toBe(true)
  })
})
