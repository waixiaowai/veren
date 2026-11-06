/**
 * The design tokens: the one place colour, spacing, type, motion and radius are
 * named.
 *
 * ui.md §1 forbids a component from writing a hex or an `oklch` value directly, and
 * §5 forbids inventing a new size or duration without adding a token first. This
 * module is where such a value would be added, so the prohibition is enforceable
 * by reading one file instead of grepping the whole client.
 *
 * 设计令牌：颜色、间距、字体、动效与圆角被命名的唯一地点。
 *
 * ui.md §1 禁止组件直接写十六进制或 `oklch` 值，§5 禁止未先补令牌就发明新尺寸或时长。本模块正是这样一个值会被加进
 * 来的地方，因此这条禁令只需读一个文件就能执行，而不必在整个客户端里 grep。
 *
 * @module @veren/forum-ui/client/tokens
 */

/** The colour tokens, with their light and dark values (ui.md §1.1). 颜色令牌及其亮暗两套值（ui.md §1.1）。 */
export const COLOR_TOKENS: Readonly<Record<string, { readonly light: string; readonly dark: string }>> = {
  background: { light: 'oklch(1 0 0)', dark: 'oklch(0.145 0 0)' },
  foreground: { light: 'oklch(0.145 0 0)', dark: 'oklch(0.985 0 0)' },
  card: { light: 'oklch(1 0 0)', dark: 'oklch(0.205 0 0)' },
  cardRaised: { light: 'oklch(1 0 0)', dark: 'oklch(0.24 0 0)' },
  muted: { light: 'oklch(0.97 0 0)', dark: 'oklch(0.269 0 0)' },
  mutedForeground: { light: 'oklch(0.556 0 0)', dark: 'oklch(0.708 0 0)' },
  primary: { light: 'oklch(0.488 0.243 264.376)', dark: 'oklch(0.673 0.182 276.935)' },
  primaryHover: { light: 'oklch(0.42 0.243 264.376)', dark: 'oklch(0.73 0.182 276.935)' },
  secondaryHover: { light: 'oklch(0.92 0.001 286.375)', dark: 'oklch(0.33 0 0)' },
  secondary: { light: 'oklch(0.967 0.001 286.375)', dark: 'oklch(0.269 0 0)' },
  success: { light: 'oklch(0.596 0.145 163.225)', dark: 'oklch(0.696 0.17 162.48)' },
  warning: { light: 'oklch(0.681 0.162 75.834)', dark: 'oklch(0.769 0.188 70.08)' },
  info: { light: 'oklch(0.588 0.158 241.966)', dark: 'oklch(0.685 0.169 237.323)' },
  destructive: { light: 'oklch(0.577 0.245 27.325)', dark: 'oklch(0.704 0.191 22.216)' },
  border: { light: 'oklch(0.922 0 0)', dark: 'oklch(0.275 0 0)' },
  ring: { light: 'oklch(0.708 0 0)', dark: 'oklch(0.556 0 0)' },
}

/**
 * The spacing steps a business layout may use (ui.md §1.2).
 *
 * Seven values, in pixels, and nothing between them: the design's rule is "同一层级只使用
 * 一种间距档", which a free-form number cannot express.
 * 业务布局可用的间距档（ui.md §1.2）。七个像素值，中间没有别的：设计的规则是「同一层级只使用一种间距档」，一个自由
 * 数字无法表达这一点。
 */
export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const

/** The type scale (ui.md §1.3), in rem, with the weight each level uses. 字号层级（ui.md §1.3），单位 rem，附每级使用的字重。 */
export const TYPE_SCALE = {
  detailTitle: { size: 1.75, weight: 700 },
  pageTitle: { size: 1.5, weight: 600 },
  sectionTitle: { size: 1.125, weight: 600 },
  cardTitle: { size: 1.0625, weight: 600 },
  bodyLarge: { size: 1, weight: 400 },
  body: { size: 0.875, weight: 400 },
  caption: { size: 0.8125, weight: 400 },
  label: { size: 0.75, weight: 500 },
} as const

/** The three motion durations and their curves (ui.md §2). 三档动效时长与曲线（ui.md §2）。 */
export const MOTION = {
  fast: { ms: 120, curve: 'ease-out' },
  base: { ms: 180, curve: 'cubic-bezier(0.2, 0, 0, 1)' },
  slow: { ms: 240, curve: 'cubic-bezier(0.2, 0, 0, 1)' },
} as const

/** The radius base and its derived steps (ui.md §1.1). 圆角基准及其派生档（ui.md §1.1）。 */
export const RADIUS = { base: 0.625, sm: 0.375, md: 0.5, lg: 0.625, xl: 0.875 } as const

/**
 * The layout metrics ui.md §1.4 fixes: one maximum for a content page with its rail,
 * and one narrower maximum for a page that is mostly prose.
 *
 * ui.md §1.4 固定的布局度量：带侧栏的内容页一个上限，以正文为主的页面一个更窄的上限。
 */
export const LAYOUT = { contentMax: 1200, readingMax: 880, proseMax: 700 } as const

/**
 * The avatar ladder, one of the few component dimensions the design names.
 * 头像档位，设计点名的少数组件尺寸之一。
 */
export const AVATAR = { sm: 24, md: 32, lg: 40 } as const

/** The breakpoints, unchanged from the design's four tiers (ui.md §1.4). 断点，与设计的四档一致（ui.md §1.4）。 */
export const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const

/**
 * Render the token block as CSS declarations.
 *
 * Emitted once per activation into the page's stylesheet, so every rule below can
 * write `var(--forum-primary)` and never a literal. The dark palette follows the host
 * two ways: `body[data-ds-dark-theme]` is what the host's theme presenter writes, and
 * the media query covers a guest preview outside the host shell — the attribute wins
 * because it appears later and names the host's actual choice.
 * 把令牌块渲染成 CSS 声明。每次激活注入页面样式表一次，因此下面每条规则都可以写 `var(--forum-primary)` 而永不写
 * 字面值。暗色调色板以两种方式跟随宿主：`body[data-ds-dark-theme]` 是宿主主题呈现器写入的属性，媒体查询则覆盖宿主外壳
 * 之外的访客预览——属性写在后面且直接指名宿主的真实选择，因此属性获胜。
 * @returns the `:root` and dark-theme declarations.
 */
export function tokenCss(): string {
  return [
    ':root {',
    colourBlock('light'), spacingBlock(), radiusBlock(), motionBlock(), layoutBlock(), typeBlock(), shadowBlock(),
    '}',
    '@media (prefers-color-scheme: dark) {',
    ':root {', colourBlock('dark'), '}',
    '}',
    // 宿主暗色主题：跟随 `body[data-ds-dark-theme]`（ThemePresenter 写入），亮色令牌在宿主明确选暗时被覆盖。
    // Host dark theme: follow `body[data-ds-dark-theme]` (written by the ThemePresenter); the
    // light tokens are overridden when the host has explicitly chosen dark.
    'body[data-ds-dark-theme] {',
    colourBlock('dark'),
    '}',
    // 减少动态效果时全部动画降级为直接切换（ui.md §2）。
    '@media (prefers-reduced-motion: reduce) {',
    ':root {', '  --forum-motion-fast: 0ms linear;', '  --forum-motion-base: 0ms linear;', '  --forum-motion-slow: 0ms linear;', '}',
    '}',
  ].join('\n')
}

/**
 * The colour tokens as declarations, for one theme.
 * 一套主题下的颜色令牌声明。
 * @param theme - which of the two sets to emit.
 * @returns the declarations.
 */
function colourBlock(theme: 'light' | 'dark'): string {
  return Object.entries(COLOR_TOKENS)
    .map(([name, value]) => `  --forum-${kebab(name)}: ${value[theme]};`)
    .join('\n')
}

/**
 * The spacing steps as declarations.
 * 间距档的声明。
 * @returns the declarations.
 */
function spacingBlock(): string {
  return Object.entries(SPACING)
    .map(([name, value]) => `  --forum-space-${name}: ${value}px;`)
    .join('\n')
}

/**
 * The radius steps as declarations.
 * 圆角档的声明。
 * @returns the declarations.
 */
function radiusBlock(): string {
  return Object.entries(RADIUS)
    .map(([name, value]) => `  --forum-radius-${name}: ${value}rem;`)
    .join('\n')
}

/**
 * The motion tiers as declarations.
 * 动效档的声明。
 * @returns the declarations.
 */
function motionBlock(): string {
  return Object.entries(MOTION)
    .map(([name, value]) => `  --forum-motion-${name}: ${value.ms}ms ${value.curve};`)
    .join('\n')
}

/**
 * The layout metrics and the avatar ladder as declarations.
 * 布局度量与头像档的声明。
 * @returns the declarations.
 */
function layoutBlock(): string {
  return [
    `  --forum-content-max: ${LAYOUT.contentMax}px;`,
    `  --forum-content-reading: ${LAYOUT.readingMax}px;`,
    `  --forum-content-prose: ${LAYOUT.proseMax}px;`,
    `  --forum-avatar-sm: ${AVATAR.sm}px;`,
    `  --forum-avatar-md: ${AVATAR.md}px;`,
    `  --forum-avatar-lg: ${AVATAR.lg}px;`,
  ].join('\n')
}

/**
 * The type scale as declarations: a size and a weight per level.
 * 字号层级的声明：每一级一个字号与一个字重。
 * @returns the declarations.
 */
function typeBlock(): string {
  return Object.entries(TYPE_SCALE)
    .map(([name, value]) => `  --forum-type-${kebab(name)}-size: ${value.size}rem;\n  --forum-type-${kebab(name)}-weight: ${value.weight};`)
    .join('\n')
}

/**
 * The three elevation shadows as declarations.
 * 三档高程阴影的声明。
 * @returns the declarations.
 */
function shadowBlock(): string {
  return [
    '  --forum-shadow-card: 0 1px 2px color-mix(in oklch, var(--forum-foreground) 6%, transparent);',
    '  --forum-shadow-hover: 0 6px 20px color-mix(in oklch, var(--forum-foreground) 10%, transparent);',
    '  --forum-shadow-overlay: 0 18px 48px color-mix(in oklch, var(--forum-foreground) 20%, transparent);',
  ].join('\n')
}

/**
 * Turn a camelCase token name into the kebab-case CSS custom property suffix.
 * @param name - the camelCase name.
 * @returns the kebab-case form.
 */
function kebab(name: string): string {
  return name.replaceAll(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`)
}
