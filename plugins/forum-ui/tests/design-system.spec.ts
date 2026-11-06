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
import { COLOR_TOKENS, LAYOUT, MOTION, RADIUS, SPACING, TYPE_SCALE, tokenCss } from '../src/client/tokens.ts'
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
    expect(TYPE_SCALE.sectionTitle.size).toBeGreaterThan(TYPE_SCALE.bodyLarge.size)
    expect(TYPE_SCALE.bodyLarge.size).toBeGreaterThan(TYPE_SCALE.body.size)
    expect(TYPE_SCALE.body.size).toBeGreaterThan(TYPE_SCALE.label.size)
  })

  it('fixes one content maximum and one reading maximum (ui.md §1.4)', () => {
    // 内容宽度不随窗口无限拉伸：两个上限都必须存在，且阅读度量必须窄于内容度量。
    // Content width must not stretch with the window: both maxima exist, and the
    // reading measure is narrower than the content measure.
    expect(LAYOUT.contentMax).toBeGreaterThan(0)
    expect(LAYOUT.readingMax).toBeGreaterThan(0)
    expect(LAYOUT.readingMax).toBeLessThan(LAYOUT.contentMax)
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

  it('emits the layout maxima and type scale as custom properties', () => {
    // 布局与字号也从令牌取：组件规则里出现 1200px 或 1.5rem 是字面值，而 ui.md §1.1 只允许令牌。
    // Layout and type come from tokens too: a literal 1200px or 1.5rem in a component rule is
    // exactly what ui.md §1.1 rules out.
    const css = tokenCss()
    expect(css).toContain(`--forum-content-max: ${LAYOUT.contentMax}px;`)
    expect(css).toContain(`--forum-content-reading: ${LAYOUT.readingMax}px;`)
    expect(css).toContain('--forum-type-page-title-size: 1.5rem;')
    expect(css).toContain('--forum-type-body-large-size: 1rem;')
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

describe('layout contract (ui.md §1.4, composite.md §4)', () => {
  it('centres the page inside one maximum width instead of stretching with the panel', () => {
    // 内容宽度不随窗口无限拉伸：外框必须有上限且居中，两条断言缺一不可。
    // Content must not stretch with the window: the frame needs both a maximum and centring;
    // one assertion without the other would pass on a frame that still stretches.
    expect(SITE_SHEET).toMatch(/\.forum-frame\s*\{[^}]*max-width:\s*var\(--forum-content-max\)/u)
    expect(SITE_SHEET).toMatch(/\.forum-frame\s*\{[^}]*margin-inline:\s*auto/u)
  })

  it('keeps one frame width and sizes the prose column like the feed column', () => {
    // 正文页不再缩外框：外框宽度、留白与断点必须与列表页一致，否则切换页面时整页会跳动。
    // 宽容器下主列按同一网格算式取宽（外框 − 留白 − 侧栏轨位 − 栏间距），与首页主列逐像素一致。
    // Prose pages no longer narrow the frame: width, gutters and breakpoints must match list
    // pages, otherwise switching pages makes the whole page jump. In a wide container the main
    // column is solved from the same grid (frame − gutters − rail track − gap), so it matches
    // the feed's main column pixel for pixel.
    expect(SITE_SHEET).not.toMatch(/\.forum-frame\[data-width="reading"\]\s*\{[^}]*max-width/u)
    expect(SITE_SHEET).toContain('@container (min-width: 1025px)')
    expect(SITE_SHEET).toContain('--forum-rail-size: 320px')
    expect(SITE_SHEET).toMatch(/\.forum-frame\[data-width="reading"\] \.forum-shell-main\s*\{[^}]*max-width:\s*min\(\s*var\(--forum-content-reading\)/u)
  })

  it('gives the panel the only scroll container, so long pages can scroll', () => {
    // 宿主把中间列的高度固定并裁掉溢出；没有面板级滚动容器，页面既不能滚也没有滚动条。
    // The host fixes the centre column's height and clips overflow; without a panel-level
    // scroll container the page neither scrolls nor shows a scrollbar.
    expect(SITE_SHEET).toMatch(/\.forum-panel\s*\{[^}]*overflow-y:\s*auto/u)
    expect(SITE_SHEET).toMatch(/\.forum-panel\s*\{[^}]*min-height:\s*0/u)
    expect(SITE_SHEET).toMatch(/\.forum-panel\s*\{[^}]*scrollbar-gutter:\s*stable/u)
  })

  it('tiers the shell by the container width the host grants, not the viewport', () => {
    // 容器查询而不是视口查询：宿主侧栏已经吃掉宽度，视口会虚报。
    // Container queries rather than viewport queries: the host sidebar already took width,
    // and the viewport would overstate it.
    expect(SITE_SHEET).toContain('container-type: inline-size')
    expect(SITE_SHEET).toContain('@container (max-width: 1024px)')
    expect(SITE_SHEET).toContain('@container (max-width: 768px)')
    expect(SITE_SHEET).toContain('@container (max-width: 640px)')
    expect(SITE_SHEET).not.toMatch(/@media \(max-width: 1024px\)/u)
  })

  it('lays the feed head out as a title/action row instead of a stack', () => {
    // 标题与动作必须在同一行：没有 display:flex 时两块内容会上下堆叠，那正是这次要修的布局。
    // Title and action must share a row: without display:flex the two blocks stack, which is
    // exactly the layout this contract forbids coming back.
    expect(SITE_SHEET).toMatch(/\.forum-feed-head\s*\{[^}]*display:\s*flex/u)
    expect(SITE_SHEET).toMatch(/\.forum-feed-head\s*\{[^}]*justify-content:\s*space-between/u)
  })

  it('styles the community card with a type spine and a hover lift', () => {
    // 卡片的类型色脊与悬停抬升是这次重做的视觉签名；没有它们，列表又会退回纯文本行。
    // The card's type spine and hover lift are this redesign's visual signature; without them the
    // list falls back to plain text rows.
    expect(SITE_SHEET).toContain('.forum-topic-spine')
    expect(SITE_SHEET).toContain('.is-kind-qa .forum-topic-spine')
    expect(SITE_SHEET).toContain('var(--forum-shadow-hover)')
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
