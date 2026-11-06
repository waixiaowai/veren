/**
 * The bundle's patch, read with the entry-list dialect DSH reads bundle patches
 * with, and the plugin row it inserts.
 * 组合包的 patch，按 DSH 读取 bundle patch 的 entry-list 方言解析，以及它插入的插件行。
 */

import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseDocument } from 'yaml'

/** The bundle's patch rows. 组合包的 patch 行。 */
const rows = (parseDocument(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'cordis.patch.yml'), 'utf8')).toJS() as {
  insert?: { id?: string; name?: string; config?: Record<string, unknown> }[]
}[]) ?? []

/** The one inserted host-plugin row. 唯一插入的主机插件行。 */
const row = rows.find(entry => entry.insert !== undefined)?.insert?.find(item => item.id === 'agent-person')

describe('agent-person bundle patch | agent-person 组合包 patch', () => {
  it('inserts exactly one host-plugin row with the default policy | 恰好插入一行主机插件并带默认策略', () => {
    expect(rows).toHaveLength(1)
    expect(row?.name).toBe('@veren/agent-person')
    expect(row?.config).toMatchObject({
      autoBind: true,
      injectStory: true,
      // 年龄永不进提示词，这是组合包钉住的默认。Age never enters the prompt; the bundle pins it.
      injectAge: false,
    })
  })

  it('never enables the prompt-level age switch | 永不打开提示词级年龄开关', () => {
    expect(row?.config?.injectAge).toBe(false)
  })
})
