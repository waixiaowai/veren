/**
 * Package snapshot acceptance: the content hash is stable, order-independent, and changes
 * on any path, file-hash or file-set tampering, so a licensed run can prove it loaded the
 * bytes the author published.
 *
 * 版本快照验收：内容哈希稳定、与顺序无关，且任何路径、文件哈希或文件集合的篡改都会改变它，因此已授权运行能
 * 证明自己加载的是作者发布的那份字节。
 *
 * @module @veren/game-domain/tests/plugin-snapshot
 */

import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { contentHashOf, snapshotMatches, type PackageFileFact, type PackageSnapshot } from '../src/index.ts'

/** The sha256 of empty input, pinning the empty-snapshot identity. 空输入的 sha256，钉住空快照的身份。 */
const EMPTY_SHA256 = createHash('sha256').update('', 'utf8').digest('hex')

/** One built file of the package. 包的一个构建产物文件。 */
const INDEX: PackageFileFact = { path: 'dist/index.js', sha256: 'a'.repeat(64), bytes: 120 }

/** The package manifest. 包清单。 */
const MANIFEST: PackageFileFact = { path: 'package.json', sha256: 'b'.repeat(64), bytes: 80 }

/** The recorded file set. 记录的文件集合。 */
const FILES: readonly PackageFileFact[] = [MANIFEST, INDEX]

/** One recorded snapshot of the file set. 该文件集合的一份已记录快照。 */
const SNAPSHOT: PackageSnapshot = {
  offerName: '@acme/dsh-tool-deploy', version: '1.0.0', contentHash: contentHashOf(FILES),
  entryLocator: 'C:/snapshots/acme-deploy/1.0.0/dist/index.js',
  rootDir: 'C:/snapshots/acme-deploy/1.0.0',
  files: FILES, dependencies: { '@deepseek-ai/cordis': '^4.0.0' }, capturedAt: 1_760_000_000_000,
}

describe('content hash', () => {
  it('is stable for the same file set and independent of file order', () => {
    expect(contentHashOf(FILES)).toBe(contentHashOf([INDEX, MANIFEST]))
    expect(contentHashOf([...FILES].reverse())).toBe(SNAPSHOT.contentHash)
    expect(contentHashOf([])).toBe(EMPTY_SHA256)
  })

  it('pins the exact record format, so a format change is visible', () => {
    const expected = createHash('sha256')
      .update(`${INDEX.path}\u0000${INDEX.sha256}\n${MANIFEST.path}\u0000${MANIFEST.sha256}\n`, 'utf8')
      .digest('hex')
    expect(contentHashOf(FILES)).toBe(expected)
  })

  it('changes when a file hash, a path or the file set changes', () => {
    expect(contentHashOf([{ ...INDEX, sha256: 'c'.repeat(64) }, MANIFEST])).not.toBe(SNAPSHOT.contentHash)
    expect(contentHashOf([{ ...INDEX, path: 'dist/main.js' }, MANIFEST])).not.toBe(SNAPSHOT.contentHash)
    expect(contentHashOf([INDEX])).not.toBe(SNAPSHOT.contentHash)
    expect(contentHashOf([...FILES, { path: 'dist/extra.js', sha256: 'd'.repeat(64), bytes: 1 }]))
      .not.toBe(SNAPSHOT.contentHash)
  })
})

describe('snapshot matching', () => {
  it('accepts exactly the recorded bytes in any order', () => {
    expect(snapshotMatches(SNAPSHOT, FILES)).toBe(true)
    expect(snapshotMatches(SNAPSHOT, [MANIFEST, INDEX])).toBe(true)
  })

  it('rejects a tampered file, a missing file and an extra file', () => {
    expect(snapshotMatches(SNAPSHOT, [{ ...INDEX, sha256: 'c'.repeat(64) }, MANIFEST])).toBe(false)
    expect(snapshotMatches(SNAPSHOT, [INDEX])).toBe(false)
    expect(snapshotMatches(SNAPSHOT, [...FILES, { path: 'dist/extra.js', sha256: 'd'.repeat(64), bytes: 1 }])).toBe(false)
  })
})
