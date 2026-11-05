/**
 * The design system's contract: the token table is complete, the tiers are exactly
 * the seven the design names, and both dictionaries carry every key.
 *
 * ui.md §1 fixes the token inventory and §6 makes a missing translation a defect
 * rather than a cosmetic issue. Both are structural facts about tables, so both are
 * cheap to pin — and pinning them is what stops the next component from inventing a
 * colour or hard-coding an English word.
 *
 * 设计系统的契约：令牌表完整、间距档恰好是设计点名的那七档、两个字典都携带每一个键。
 *
 * ui.md §1 固定令牌清单，§6 把漏译定为缺陷而不是外观问题。两者都是关于表格的结构事实，因此都便宜地钉住——而钉住它们正是
 * 阻止下一个组件发明颜色或硬编码英文词的原因。
 */

import { describe, expect, it } from 'vitest'
import { COLOR_TOKENS, MOTION, RADIUS, SPACING, TYPE_SCALE, tokenCss } from '../src/client/tokens.ts'
import { en, NS, zh } from '../src/client/locales.ts'
import { SITE_SHEET } from '../src/client/styles.ts'

describe('tokens (ui.md §1)', () => {
  it('defines a light and a dark value for every colour token', () => {
    for (const [name, value] of Object.entries(COLOR_TOKENS)) {
      expect(value.light, `${name} light`).toBeTruthy()
      expect(value.dark, `${name} dark`).toBeTruthy()
      expect(value.light).not.toBe(value.dark)
    }
  })

  it('uses the seven spacing tiers and nothing between them', () => {
    expect(Object.values(SPACING)).toEqual([4, 8, 12, 16, 24, 32, 48])
  })

  it('offers exactly the three motion tiers with their own curves', () => {
    expect(Object.keys(MOTION)).toEqual(['fast', 'base', 'slow'])
    expect(MOTION.fast.ms).toBe(120)
    expect(MOTION.base.ms).toBe(180)
    expect(MOTION.slow.ms).toBe(240)
  })

  it('derives the radius steps from the base', () => {
    expect(RADIUS.base).toBe(0.625)
    expect(RADIUS.sm).toBeLessThan(RADIUS.md)
    expect(RADIUS.md).toBeLessThan(RADIUS.lg)
    expect(RADIUS.lg).toBeLessThan(RADIUS.xl)
  })

  it('orders the type scale by descending size', () => {
    expect(TYPE_SCALE.pageTitle.size).toBeGreaterThan(TYPE_SCALE.sectionTitle.size)
    expect(TYPE_SCALE.sectionTitle.size).toBeGreaterThan(TYPE_SCALE.body.size)
    expect(TYPE_SCALE.body.size).toBeGreaterThan(TYPE_SCALE.label.size)
  })
})

describe('tokenCss', () => {
  it('emits every colour token as a custom property', () => {
    const css = tokenCss()
    for (const name of Object.keys(COLOR_TOKENS)) {
      const property = `--forum-${name.replaceAll(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`)}`
      expect(css).toContain(property)
    }
  })

  it('emits the dark set under a colour-scheme media query', () => {
    expect(tokenCss()).toContain('@media (prefers-color-scheme: dark)')
  })

  it('collapses every motion token when reduced motion is requested (ui.md §2)', () => {
    const css = tokenCss()
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('--forum-motion-base: 0ms linear;')
  })
})

describe('stylesheet (ui.md §1.1)', () => {
  it('starts with the token block, so no rule can precede its variables', () => {
    expect(SITE_SHEET.startsWith(':root {')).toBe(true)
  })

  it('references tokens rather than literal colours in component rules', () => {
    const componentRules = SITE_SHEET.slice(SITE_SHEET.indexOf('.forum-shell'))
    expect(componentRules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u)
    expect(componentRules).not.toMatch(/\boklch\(/u)
  })

  it('keeps a visible focus ring rather than removing outlines (ui.md §5)', () => {
    expect(SITE_SHEET).toContain('outline: 2px solid var(--forum-ring)')
    expect(SITE_SHEET).not.toMatch(/outline:\s*none/u)
  })
})

describe('dictionaries (ui.md §6)', () => {
  it('owns a namespace', () => {
    expect(NS).toBe('forum')
  })

  it('carries the same key set in both locales', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })

  it('translates every key rather than leaving one empty', () => {
    for (const [key, value] of Object.entries(zh)) expect(value, key).not.toBe('')
    for (const [key, value] of Object.entries(en)) expect(value, key).not.toBe('')
  })

  it('keeps the two languages actually different', () => {
    const identical = Object.keys(zh).filter(key => zh[key as keyof typeof zh] === en[key as keyof typeof en])
    // 专有名词（如 Console 的英文缩写）可以相同，但绝大多数键必须不同。
    expect(identical.length).toBeLessThan(4)
  })
})
