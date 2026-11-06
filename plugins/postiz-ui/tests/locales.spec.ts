/**
 * `postiz.panel` dictionary parity.
 *
 * The key set is typed, so a missing English key already fails the type check; this
 * spec additionally pins the runtime facts the panel relies on — identical key sets,
 * no empty copy, and identical placeholders in both languages, so a translated
 * sentence cannot drop the value it interpolates.
 *
 * `postiz.panel` 词典一致性。
 *
 * 键集合有类型约束，漏掉英文键在类型检查阶段就会失败；这个测试再钉住面板依赖的运行时事实——键集合一致、
 * 没有空文案、两种语言的占位符一致，翻译过的句子不能丢掉它要插值的东西。
 */

import { describe, expect, it } from 'vitest'
import { en, NS, zh } from '../src/client/locales.ts'

/**
 * The `{name}`-style placeholders in one string.
 * @param copy - one dictionary value.
 * @returns the placeholder names, sorted.
 */
function placeholders(copy: string): string[] {
  return [...copy.matchAll(/\{(\w+)\}/g)].map(match => match[1] ?? '').sort()
}

describe('content-schedule panel dictionaries / 内容排期面板词典', () => {
  it('owns the postiz.panel namespace', () => {
    expect(NS).toBe('postiz.panel')
  })

  it('has the same keys in both locales', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  })

  it('never ships an empty string', () => {
    for (const [key, value] of Object.entries(zh)) expect(value, `zh:${key}`).not.toBe('')
    for (const [key, value] of Object.entries(en)) expect(value, `en:${key}`).not.toBe('')
  })

  it('keeps the same placeholders in both languages', () => {
    for (const key of Object.keys(zh) as Array<keyof typeof zh>) {
      expect(placeholders(en[key]), key).toEqual(placeholders(zh[key]))
    }
  })

  it('leaves no Chinese text in the English dictionary', () => {
    for (const [key, value] of Object.entries(en)) expect(/[\u4e00-\u9fff]/.test(value), key).toBe(false)
  })
})
