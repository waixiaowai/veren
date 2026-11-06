/**
 * 组合包的自检：patch 行 id/name 与依赖一一对应，且成员不带自己的 bundle 声明。
 * The bundle's self-check: the patch rows answer the dependencies one-to-one,
 * and the member declares no bundle of its own.
 * @module @veren/postiz-bundle/tests
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { load } from 'js-yaml'

/** 本包根目录 / this package's root */
const HERE = join(import.meta.dirname, '..')

/** patch 的行形状 / the patch's row shape */
interface PatchRow {
  readonly id: string
  readonly name: string
}

/** 读 patch / reads the patch */
function patchRows(): PatchRow[] {
  const text = readFileSync(join(HERE, 'cordis.patch.yml'), 'utf8')
  const parsed = load(text) as Array<{ insert?: PatchRow[] }>
  return parsed.flatMap((block) => block.insert ?? [])
}

/** 读清单 / reads the manifest */
function manifest(): { dependencies?: Record<string, string>, dsh?: { bundle?: { patch?: string } } } {
  return JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')) as ReturnType<typeof manifest>
}

describe('postiz-bundle', () => {
  it('declares the bundle patch it ships', () => {
    expect(manifest().dsh?.bundle?.patch).toBe('./cordis.patch.yml')
  })

  it('inserts the app row and then the browser panel row', () => {
    expect(patchRows()).toEqual([
      { id: 'postiz', name: '@veren/postiz' },
      { id: 'postiz-ui', name: '@veren/postiz-ui' },
    ])
  })

  it('resolves every patch row from its own dependencies', () => {
    const dependencies = manifest().dependencies ?? {}
    for (const row of patchRows()) expect(Object.keys(dependencies)).toContain(row.name)
  })

  it('lets the application framework ride in through app-host-bundle only', () => {
    const dependencies = manifest().dependencies ?? {}
    expect(Object.keys(dependencies)).toContain('@veren/app-host-bundle')
    expect(patchRows().some((row) => row.id === 'app-host')).toBe(false)
  })

  it('keeps the member free of its own bundle declaration', () => {
    const member = JSON.parse(readFileSync(join(HERE, '..', 'postiz', 'package.json'), 'utf8')) as { dsh?: Record<string, unknown> }
    expect(member.dsh?.bundle).toBeUndefined()
  })
})
