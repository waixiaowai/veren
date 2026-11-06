/**
 * Bundle metadata and patch shape.
 *
 * The expensive mistake this stack can make is installing as a plain dependency:
 * without `dsh.bundle.patch` the Loader never mounts the rows, and the economy
 * silently does not exist in the profile while the install reports success. These
 * specs pin the declaration, the row order and the framework-row ownership rule.
 *
 * 组合包元数据与 patch 形状。
 *
 * 本技术栈代价最高的错误是「装成普通依赖」：缺少 `dsh.bundle.patch` 时 Loader 永远不会挂载那些行，
 * 安装报告成功而 profile 里根本没有经济。这些测试钉住声明、行顺序与框架行归属规则。
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

/** The package root. 包根目录。 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** One loader row as a patch declares it. 一条 patch 声明的 Loader 行。 */
interface PatchRow {
  readonly id?: string
  readonly name?: string
  readonly disabled?: unknown
  readonly config?: unknown
}

/** One patch layer. 一个 patch 层。 */
interface PatchLayer {
  readonly insert?: readonly PatchRow[]
}

/** Read the bundle's own patch rows. 读组合包自己的 patch 行。 */
function insertedRows(): readonly PatchRow[] {
  const text = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  const layers = load(text) as readonly PatchLayer[]
  return layers.flatMap(layer => layer.insert ?? [])
}

describe('economy bundle metadata', () => {
  it('declares and publishes the bundle patch', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dsh?: { bundle?: { patch?: string } }
      files?: readonly string[]
    }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.files).toContain('cordis.patch.yml')
  })

  it('inserts the ORM connection before the rows that inject it', () => {
    expect(insertedRows().map(row => row.id)).toEqual(['veren-orm', 'economy', 'economy-app', 'economy-ui'])
  })

  it('gives the ORM connection a database to open', () => {
    const orm = insertedRows().find(row => row.id === 'veren-orm')
    expect(orm?.config).toMatchObject({ options: { type: 'sqlite', filename: 'economy.sqlite' } })
  })

  it('inserts no application-framework row (G1: app-host-bundle owns them)', () => {
    const owned = ['app-registry', 'page-registry', 'task-center', 'app-host', 'app-host-ui']
    expect(insertedRows().map(row => row.id).filter(id => owned.includes(id ?? ''))).toEqual([])
  })

  it('leaves every inserted row enabled and names the member packages', () => {
    for (const row of insertedRows()) expect(row.disabled).toBeUndefined()
    expect(insertedRows().map(row => row.name)).toEqual([
      '@veren/orm/cordis', '@veren/economy', '@veren/economy-app', '@veren/economy-ui',
    ])
  })

  it('depends on the framework bundle instead of framework members', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dependencies?: Readonly<Record<string, string>>
    }
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual([
      '@veren/app-host-bundle', '@veren/economy', '@veren/economy-app', '@veren/economy-ui',
    ])
  })
})
