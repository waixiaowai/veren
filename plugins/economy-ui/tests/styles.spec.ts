/**
 * The sheet's mechanically checkable promises: tokens instead of literal colours,
 * a reduced-motion rule, and both palettes reachable. The visual half still needs
 * a browser.
 *
 * 样式表可机械检查的承诺：用令牌而非字面颜色、有减少动态规则、两套调色板都可到达。视觉那一半仍需浏览器。
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enCopy, zhCopy } from '../src/client/locales.ts'

/** The sheet's text. 样式表文本。 */
const sheet = readFileSync(fileURLToPath(new URL('../src/client/styles.css', import.meta.url)), 'utf8')

describe('stylesheet', () => {
  it('uses design tokens instead of literal colours', () => {
    expect(/#[0-9a-fA-F]{3,8}\b/u.test(sheet)).toBe(false)
    expect(sheet).toContain('var(--dsw-alias-label-primary)')
  })

  it('collapses motion under the reduced-motion preference', () => {
    expect(sheet).toContain('@media (prefers-reduced-motion: reduce)')
    expect(sheet).toContain('transition: none')
  })

  it('gives the tab strip a visible focus ring', () => {
    expect(sheet).toContain('.economy-tab:focus-visible')
    expect(sheet).toContain('outline: 2px solid')
  })
})

describe('copy', () => {
  it('keeps the two dictionaries key-for-key equal and the English side English', () => {
    expect(Object.keys(enCopy).sort()).toEqual(Object.keys(zhCopy).sort())
    for (const [key, value] of Object.entries(enCopy)) {
      expect(value.length, key).toBeGreaterThan(0)
      expect(/[\u4e00-\u9fff]/u.test(value), key).toBe(false)
    }
  })
})
