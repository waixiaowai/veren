/**
 * Bundle metadata and patch-shape specs.
 *
 * The most expensive mistake this stack can make is silently installing as a
 * plain dependency: without `dsh.bundle.patch` the Loader never mounts the rows,
 * and the forum simply does not exist in the GUI while the install reports
 * success. These specs pin that declaration, the two member rows, and the order
 * they must be inserted in.
 *
 * 组合包元数据与 patch 形状测试。
 *
 * 本技术栈代价最高的错误是「悄悄装成普通依赖」：缺少 `dsh.bundle.patch` 时 Loader 永远不会
 * 挂载那些行，安装报告成功而 GUI 里根本没有论坛。这些测试钉住该声明、两条成员行，以及它们
 * 必须的插入顺序。
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** One loader row as a patch declares it. */
interface PatchRow {
  readonly id?: string
  readonly name?: string
  readonly disabled?: unknown
}

/** One patch layer. */
interface PatchLayer {
  readonly insert?: readonly PatchRow[]
}

/**
 * Read and parse the bundle's own patch.
 * @returns the first layer's inserted rows.
 */
function insertedRows(): readonly PatchRow[] {
  const text = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  const layers = load(text) as readonly PatchLayer[]
  return layers.flatMap(layer => layer.insert ?? [])
}

describe('forum bundle metadata', () => {
  it('declares the bundle patch so the Loader mounts its rows', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dsh?: { bundle?: { patch?: string } }
      files?: readonly string[]
    }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    // The patch must also ship: a declared file the package does not publish is
    // the same failure one step later.
    expect(manifest.files).toContain('cordis.patch.yml')
  })

  it('inserts the ORM service before the forum rows', () => {
    // `@veren/orm/cordis` throws from apply() unless it is given a data source, and it
    // registers the dialect that source needs — so one row is enough, and it must
    // precede `forum`, whose only hard inject is `verenOrm`.
    // `@veren/orm/cordis` 在没有数据源时会在 apply 里抛错，并且自己注册该数据源所需的方言——因此一行就够，
    // 且必须排在 `forum` 之前（`forum` 唯一的硬注入就是 `verenOrm`）。
    expect(insertedRows().map(row => row.id)).toEqual(['veren-orm', 'forum', 'forum-app', 'forum-ui'])
  })

  it('gives the ORM service a database to open', () => {
    const rows = insertedRows() as readonly (PatchRow & { readonly config?: unknown })[]
    const orm = rows.find(row => row.id === 'veren-orm')
    expect(orm?.config).toMatchObject({ options: { type: 'sqlite' } })
  })

  it('inserts no application-framework row (G1: app-host-bundle owns them)', () => {
    // The framework rows (app-registry / page-registry / task-center / app-host)
    // are owned by @veren/app-host-bundle; re-inserting them here would
    // double-insert whenever both bundles are installed in one profile.
    // 框架行（app-registry / page-registry / task-center / app-host）由
    // @veren/app-host-bundle 独占；在这里重插会在同装两个组合包时双插。
    expect(insertedRows().map(row => row.id).filter(id =>
      ['app-registry', 'page-registry', 'task-center', 'app-host'].includes(id ?? ''),
    )).toEqual([])
  })

  it('names the member packages that the bundle depends on', () => {
    expect(insertedRows().map(row => row.name)).toEqual([
      '@veren/orm/cordis', '@veren/forum', '@veren/forum-app', '@veren/forum-ui',
    ])
  })

  it('leaves every inserted row enabled', () => {
    for (const row of insertedRows()) expect(row.disabled).toBeUndefined()
  })

  it('depends on the framework bundle instead of framework members', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dependencies?: Readonly<Record<string, string>>
    }
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual([
      '@veren/agent-person-bundle', '@veren/app-host-bundle', '@veren/forum',
      '@veren/forum-app', '@veren/forum-ui',
    ])
  })

  it('leaves the agent-person rows to their own bundle', () => {
    // The forum consumes the roster but never inserts it: declaring the bundle
    // as a dependency makes reconciliation mount those rows as a prior layer.
    // 论坛只消费名册，绝不自己插行：把该组合包声明为依赖，reconciliation 会把那些行装成先前的层。
    const ids = insertedRows().map(row => row.id)
    expect(ids).not.toContain('agent-person')
    expect(ids).not.toContain('agent-person-ui')
  })
})
