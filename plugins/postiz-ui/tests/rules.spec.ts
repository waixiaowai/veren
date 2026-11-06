/**
 * 本包自己的界面规则锁：仓库里那六个 UI 门禁（locales/four-states/theme-tokens/
 * focus-rings/fetch-status/hardcoded-labels）目前硬编码只审 `plugins/forum-ui`，
 * 对新包是**空过**的。本 spec 用同样四条规则机械地审本包源码，让 postiz-ui 的
 * 通过不是靠空过。
 *
 * This package's own UI-rule locks: the repository's six UI gates
 * (locales/four-states/theme-tokens/focus-rings/fetch-status/hardcoded-labels)
 * are hard-coded to `plugins/forum-ui` today and therefore pass a new package
 * **vacuously**. This spec audits this package's sources with the same rules, so
 * postiz-ui's pass never rests on a vacuous gate.
 * @module @veren/postiz-ui/tests/rules.spec
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** 包根与客户端目录 / the package root and the client directory */
const ROOT = join(import.meta.dirname, '..')
const CLIENT = join(ROOT, 'src', 'client')

/** 读客户端源码文件（跳过 spec）/ reads the client sources (specs excluded) */
function clientSources(): Array<{ name: string, text: string }> {
  return readdirSync(CLIENT)
    .filter((name) => name.endsWith('.ts') || name.endsWith('.tsx'))
    .filter((name) => !name.endsWith('.spec.ts') && !name.endsWith('.spec.tsx'))
    .map((name) => ({ name, text: readFileSync(join(CLIENT, name), 'utf8') }))
}

describe('theme tokens', () => {
  it('uses no literal colour anywhere in the client sources', () => {
    const offenders = clientSources()
      .filter((file) => /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/.test(file.text))
      .map((file) => file.name)
    expect(offenders).toEqual([])
  })

  it('drives every colour from the theme alias tokens', () => {
    const styles = clientSources().find((file) => file.name === 'styles.ts')
    expect(styles).toBeDefined()
    expect(styles?.text).toContain('--dsw-alias')
  })
})

describe('reduced motion', () => {
  it('degrades motion under prefers-reduced-motion', () => {
    const styles = clientSources().find((file) => file.name === 'styles.ts')
    expect(styles?.text).toContain('prefers-reduced-motion')
  })
})

describe('focus rings', () => {
  it('gives the native focusables a :focus-visible rule', () => {
    const styles = clientSources().find((file) => file.name === 'styles.ts')?.text ?? ''
    expect(styles).toMatch(/:focus-visible/)
  })
})

describe('layout containment', () => {
  it('never lets the page sections shrink (the real-browser overlap defect)', () => {
    const styles = clientSources().find((file) => file.name === 'styles.ts')?.text ?? ''
    /** 固定高度的页面 + 可收缩的子项 = 列表溢出、渠道段压在行上 / a fixed-height page with shrinkable children lets the list overflow and the channel section sit on the rows */
    expect(styles).toMatch(/\.pz-page > \* \{ flex: 0 0 auto; \}/)
  })
})

describe('four page states', () => {
  it('keeps loading, failed, empty and ready in one component', () => {
    const state = clientSources().find((file) => file.name === 'state.tsx')?.text ?? ''
    expect(state).toContain('role="progressbar"')
    expect(state).toContain('role="alert"')
    expect(state).toMatch(/ok|ready/)
    expect(state).toContain('onRetry')
  })

  it('declares the status union with all three read states plus the empty branch', () => {
    const state = clientSources().find((file) => file.name === 'state.tsx')?.text ?? ''
    expect(state).toContain("'loading' | 'ready' | 'error'")
    expect(state).toContain('isEmpty')
  })
})

describe('fetch judgement', () => {
  it('judges response.ok right after the awaited fetch', () => {
    const api = clientSources().find((file) => file.name === 'api.ts')?.text ?? ''
    const lines = api.split('\n')
    const awaitIndex = lines.findIndex((line) => line.includes('await fetchImpl('))
    expect(awaitIndex).toBeGreaterThan(-1)
    const window = lines.slice(awaitIndex, awaitIndex + 15).join('\n')
    expect(window).toContain('response.ok')
  })

  it('contains no bare awaited fetch outside the one transport function', () => {
    const offenders = clientSources().filter((file) => (file.text.match(/await fetch/g) ?? []).length > 1)
    expect(offenders.map((file) => file.name)).toEqual([])
  })
})

describe('bilingual dictionaries', () => {
  it('ships the same key set in both locales', () => {
    const zh = JSON.parse(readFileSync(join(ROOT, 'locale', 'zh.json'), 'utf8')) as Record<string, unknown>
    const en = JSON.parse(readFileSync(join(ROOT, 'locale', 'en.json'), 'utf8')) as Record<string, unknown>
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
    expect(Object.keys(zh).length).toBeGreaterThan(0)
  })

  it('keeps no hard-coded CJK label between JSX tags', () => {
    const offenders = clientSources()
      .filter((file) => file.name.endsWith('.tsx'))
      .filter((file) => />[^<>{}\n]*[\u4e00-\u9fff][^<>{}\n]*</.test(file.text))
      .map((file) => file.name)
    expect(offenders).toEqual([])
  })
})
