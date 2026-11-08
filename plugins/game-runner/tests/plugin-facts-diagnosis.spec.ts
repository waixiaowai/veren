/**
 * The operator diagnosis must show the truth the licence assembly sees: the raw Loader
 * entries, the declared versions inside the process, and the verdict for one package.
 * It exists because a name can resolve differently inside the process and on a profile
 * disk, and a failing purchase needs one response that says which.
 *
 * operator 诊断必须显示授权装配看到的真相：原始 Loader entry、进程内声明的版本、以及某包的判定结果。
 * 同一个名字在进程内与磁盘 profile 上的解析可能不同，失败的购买需要一次响应说清楚是哪一种。
 *
 * @module @veren/game-runner/tests/plugin-facts-diagnosis
 */

import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { pluginFactsDiagnosis } from '../src/plugin-facts-diagnosis.ts'

/** The absolute base URL a real Windows Loader would report: a file URL that converts back to a path. 真实 Windows Loader 会报告的绝对 base URL：能转回路径的文件 URL。 */
const LOADER_BASE = pathToFileURL(join(tmpdir(), 'game-runner-diagnosis', 'cordis.yml')).href

/** One fake Loader entry as the diagnosis reads it. 诊断读取的一条假 Loader entry。 */
function entryOf(name: string, metadata: object | undefined, disabled = false) {
  return {
    options: { name }, disabled, moduleNamespace: metadata === undefined ? undefined : { metadata },
    parent: { tree: { ctx: { baseUrl: LOADER_BASE } } },
  }
}

/** A context stub whose only service is the fake Loader. 只提供假 Loader 的上下文桩。 */
function ctxOf(entries: readonly ReturnType<typeof entryOf>[]): Context {
  return {
    get: (key: string) => key === 'loader' ? { entries: () => entries } : undefined,
  } as unknown as Context
}

describe('plugin facts diagnosis', () => {
  it('shows the declared install facts and the verdict for one package', async () => {
    const diagnosis = await pluginFactsDiagnosis(ctxOf([
      entryOf('@veren/game-demo-tool', { moduleName: '@veren/game-demo-tool', version: '0.1.0' }),
    ]), '@veren/game-demo-tool')
    expect(diagnosis).toMatchObject({ loaderVisible: true, packageLookupVisible: false, entryCount: 1 })
    expect(diagnosis.entries).toHaveLength(1)
    expect(diagnosis.entries[0]).toMatchObject({ packageName: '@veren/game-demo-tool', version: '0.1.0', enabled: true })
    expect(diagnosis.raw[0]).toMatchObject({ moduleName: '@veren/game-demo-tool', declaredVersion: '0.1.0', baseUrl: LOADER_BASE })
    expect(diagnosis.installed).toMatchObject({ found: true, version: '0.1.0', source: 'snapshot', moduleLoaded: false })
  })

  it('leaves entries without a capability declaration out of the snapshot but keeps them raw', async () => {
    const diagnosis = await pluginFactsDiagnosis(ctxOf([
      entryOf('@deepseek-ai/dsh-tool-web', undefined),
      entryOf('@veren/game-demo-tool', { moduleName: '@veren/game-demo-tool', version: '0.1.0' }),
    ]), '@veren/game-demo-tool')
    expect(diagnosis.raw).toHaveLength(2)
    expect(diagnosis.entries).toHaveLength(1)
    expect(diagnosis.installed.found).toBe(true)
  })

  it('reports a package the process cannot see as not installed', async () => {
    const diagnosis = await pluginFactsDiagnosis(ctxOf([
      entryOf('@veren/game-demo-tool', { moduleName: '@veren/game-demo-tool', version: '0.1.0' }),
    ]), '@veren/other-tool')
    expect(diagnosis.installed).toEqual({ found: false, source: 'none', moduleLoaded: false })
  })

  it('says so when the process has no Loader at all', async () => {
    const diagnosis = await pluginFactsDiagnosis({ get: () => undefined } as unknown as Context, '@veren/game-demo-tool')
    expect(diagnosis).toMatchObject({ loaderVisible: false, entryCount: 0, entries: [], raw: [] })
    expect(diagnosis.installed.found).toBe(false)
  })
})
