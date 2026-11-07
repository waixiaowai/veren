/**
 * Locale completeness: every key exists in both languages, so a missing
 * translation fails the build instead of showing a raw key in the panel.
 *
 * 本地化完整性：每个键在中英两边都存在，漏译在构建期失败而不是在面板上显示原始键。
 *
 * @module @veren/game-ui/tests/locales
 */

import { describe, expect, it } from 'vitest'
import { dictionaries } from '../src/client/locales.ts'

describe('game panel dictionaries', () => {
  it('covers both languages with the same keys and non-empty copy', () => {
    const en = Object.entries(dictionaries.en)
    const zh = Object.entries(dictionaries.zh)
    expect(zh.map(([key]) => key).sort()).toEqual(en.map(([key]) => key).sort())
    for (const [, value] of [...en, ...zh]) expect(value.trim().length).toBeGreaterThan(0)
  })
})
