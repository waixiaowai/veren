/**
 * Panel stylesheet, injected once per activation.
 *
 * The sheet is one string because this package is built outside the Client
 * bundler (no `*.module.css` pipeline). It follows `design/ui.md`: a semantic
 * token layer, a 4px spacing grid, three elevation layers, one radius per role,
 * restrained motion, and a visible focus ring. Every colour resolves through the
 * host's `--dsw-alias-*` tokens — the `--pz-*` block below is this panel's only
 * colour surface, so a theme switch follows the host instead of pinning literals.
 * Colours used to be referenced directly as `--dsw-alias-label-tertiary` /
 * `--dsw-alias-bg-l1` / `--dsw-font-*`, names this theme does not define: those
 * declarations silently died and the panel rendered flat. The audit is in
 * `research/postiz/ui-research.md`.
 * 面板样式表，每次激活注入一次。以单个字符串交付是因为本包在客户端打包器之外构建（没有
 * `*.module.css` 管线）。它遵循 `design/ui.md`：语义令牌层、4px 间距网格、三层抬升、每个角色
 * 一种圆角、克制动效、可见焦点环。所有颜色都经由宿主的 `--dsw-alias-*` 令牌解析——下面的 `--pz-*`
 * 块是本面板唯一的颜色面，因此主题切换跟随宿主而不是钉死字面量。此前直接引用了
 * `--dsw-alias-label-tertiary` / `--dsw-alias-bg-l1` / `--dsw-font-*` 等本主题并不存在的名字，
 * 那些声明静默失效、面板因此发平；审计见 `research/postiz/ui-research.md`。
 * @module @veren/postiz-ui/client/styles
 */

import type { Context } from '@deepseek-ai/cordis'

/** Marker attribute so a re-activation replaces its own sheet rather than stacking. 标记属性：重新激活时替换自己的样式表。 */
const STYLE_MARKER = 'data-postiz-panel'

/** The panel's complete stylesheet. 面板的完整样式表。 */
export const PANEL_CSS = `
/* Border-box everywhere: rows use width 100% plus padding and border, and under
   the default content-box each row overflows its column. 面板内统一 border-box。 */
.pz-page, .pz-page *, .pz-page *::before, .pz-page *::after { box-sizing: border-box; }

/* ---- The token layer: every colour and metric below resolves through these.
   Host aliases first, then a neutral fallback so a token-less host still renders.
   ---- 令牌层：下面所有颜色与度量都经由这里解析；宿主别名优先，缺令牌的宿主也有兜底。 */
.pz-page {
  --pz-surface: var(--dsw-alias-bg-base);
  --pz-raised: var(--dsw-alias-bg-layer-1);
  --pz-sunken: var(--dsw-alias-bg-layer-2);
  --pz-overlay: var(--dsw-alias-bg-overlay);
  --pz-line: var(--dsw-alias-border-l1);
  --pz-line-strong: var(--dsw-alias-border-l2);
  --pz-text: var(--dsw-alias-label-primary);
  --pz-text-2: var(--dsw-alias-label-secondary);
  --pz-text-3: color-mix(in srgb, var(--pz-text-2) 72%, transparent);
  --pz-accent: var(--dsw-alias-brand-primary);
  --pz-accent-soft: color-mix(in srgb, var(--pz-accent) 14%, transparent);
  --pz-success: var(--dsw-alias-state-success-primary);
  --pz-warn: var(--dsw-alias-state-warn-primary);
  --pz-error: var(--dsw-alias-state-error-primary);
  --pz-idle: var(--dsw-alias-state-idle-primary);
  --pz-radius-card: 12px;
  --pz-radius-input: 8px;
  --pz-radius-pill: 999px;
  --pz-gap-1: 4px; --pz-gap-2: 8px; --pz-gap-3: 12px; --pz-gap-4: 16px; --pz-gap-6: 24px; --pz-gap-8: 32px;
  --pz-motion-fast: 120ms ease-out;
  --pz-motion-base: 200ms ease-out;
  --pz-shadow-raised: 0 1px 2px color-mix(in srgb, var(--pz-text) 8%, transparent);
}

/* ---- Dark theme: one layer up for cards, a stronger hairline, brighter tertiary
   text. Without this the card background and the page background are almost the
   same value and the boxes disappear. 深色主题：卡片升一层、细线加强、三级文本提亮，
   否则卡片与页面几乎同亮度，框线等于没有。 ---- */
body[data-ds-dark-theme] .pz-page {
  --pz-raised: var(--dsw-alias-bg-layer-2);
  --pz-line: var(--dsw-alias-border-l2);
  --pz-text-3: color-mix(in srgb, var(--pz-text-2) 84%, transparent);
}

/* The page is the only scroll container: the host clips the centre column, so
   without this a long list neither scrolls nor shows a scrollbar. 页面是唯一的滚动容器。 */
.pz-page { display: flex; flex-direction: column; gap: var(--pz-gap-4); height: 100%;
  padding: var(--pz-gap-6); overflow: auto; color: var(--pz-text); background: var(--pz-surface);
  font-family: inherit; font-size: 14px; line-height: 20px; }

/* The page's sections never shrink. Without this the tall list is squeezed by
   flex-shrink inside the fixed-height page, overflows its box, and the channel
   section is painted on top of the last rows (the defect the walkthrough caught).
   页面各段禁止收缩，否则列表被压扁、渠道段压行。 */
.pz-page > * { flex: 0 0 auto; }

/* ---- Head ---- */
.pz-head { display: flex; flex-direction: column; gap: var(--pz-gap-1); }
.pz-title { margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -0.01em; color: var(--pz-text); }
.pz-subtitle { margin: 0; font-size: 14px; line-height: 20px; color: var(--pz-text-2); }
.pz-purpose { margin: var(--pz-gap-1) 0 0; font-size: 13px; font-weight: 500; color: var(--pz-text-2); }
.pz-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--pz-text-3); }
.pz-hint-label { margin-right: 6px; font-weight: 600; color: var(--pz-text-2); }

/* ---- The three-step guide ---- */
.pz-guide { display: flex; flex-direction: column; gap: var(--pz-gap-2); margin: var(--pz-gap-2) 0 0;
  padding: var(--pz-gap-4); list-style: none; border: 1px solid var(--pz-line);
  border-radius: var(--pz-radius-card); background: var(--pz-raised); box-shadow: var(--pz-shadow-raised); }
.pz-guide-step { display: flex; gap: var(--pz-gap-3); align-items: baseline; font-size: 13px; line-height: 20px; }
.pz-guide-title { flex: 0 0 auto; min-width: 96px; font-weight: 600; color: var(--pz-text); }
.pz-guide-body { color: var(--pz-text-2); }

/* ---- Tabs: a segmented pill bar. The active pill uses the accent tint, never a
   second colour, so the theme switch keeps one authority. ---- 标签栏：分段胶囊，选中项用主色淡底。 */
.pz-tabs { display: flex; flex-wrap: wrap; gap: var(--pz-gap-1); padding: 4px;
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-pill); background: var(--pz-raised);
  width: fit-content; box-shadow: var(--pz-shadow-raised); }
.pz-tab { padding: 6px 16px; border: 0; border-radius: var(--pz-radius-pill); background: transparent;
  color: var(--pz-text-2); font: inherit; font-size: 13px; cursor: pointer;
  transition: background-color var(--pz-motion-fast), color var(--pz-motion-fast); }
.pz-tab:hover { background: var(--pz-sunken); color: var(--pz-text); }
.pz-tab-active { background: var(--pz-accent-soft); color: var(--pz-accent); font-weight: 600; }
.pz-tab-active:hover { background: var(--pz-accent-soft); color: var(--pz-accent); }

/* ---- Section frame ---- */
.pz-section { display: flex; flex-direction: column; gap: var(--pz-gap-2); }
.pz-section-title { margin: 0 0 2px; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--pz-text); }
.pz-section-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--pz-text-3); }
.pz-page-body { display: flex; flex-direction: column; gap: var(--pz-gap-4); }

/* ---- Actions and controls ---- */
.pz-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--pz-gap-2); min-width: 0; }
.pz-spacer { flex: 1 1 auto; min-width: 0; }
.pz-input { padding: 6px 10px; border: 1px solid var(--pz-line-strong); border-radius: var(--pz-radius-input);
  background: var(--pz-surface); color: var(--pz-text); font: inherit; font-size: 13px;
  transition: border-color var(--pz-motion-fast); }
.pz-input::placeholder { color: var(--pz-text-3); }
.pz-input:hover { border-color: var(--pz-text-3); }
.pz-primary { padding: 6px 14px; border: 1px solid transparent; border-radius: var(--pz-radius-input);
  background: var(--pz-accent); color: var(--pz-surface); font: inherit; font-size: 13px; font-weight: 600;
  cursor: pointer; transition: filter var(--pz-motion-fast); }
.pz-primary:hover { filter: brightness(1.08); }
.pz-row-action { padding: 4px 10px; border: 1px solid var(--pz-line); border-radius: var(--pz-radius-input);
  background: transparent; color: var(--pz-text-2); font: inherit; font-size: 12px; cursor: pointer;
  transition: background-color var(--pz-motion-fast), color var(--pz-motion-fast); }
.pz-row-action:hover { background: var(--pz-sunken); color: var(--pz-text); }
.pz-link { color: var(--pz-accent); text-decoration: none; font-size: 13px; }
.pz-link:hover { text-decoration: underline; }

/* Focus is always visible and always the same ring: 2px accent, 2px offset.
   焦点环永远可见且一致：2px 主色、偏移 2px。 */
.pz-page :is(button, input, select, textarea, a, [tabindex]):focus-visible {
  outline: 2px solid var(--pz-accent); outline-offset: 2px; border-radius: 6px; }

/* ---- Toolbar badge + notices ---- */
.pz-actions .pz-badge, .pz-badge { display: inline-flex; align-items: center; gap: 6px;
  padding: 2px 10px; border-radius: var(--pz-radius-pill); background: var(--pz-sunken);
  color: var(--pz-text-2); font-size: 12px; line-height: 18px; white-space: nowrap; }
.pz-done { color: var(--pz-success); font-size: 12px; }
.pz-error { margin: 0; color: var(--pz-error); font-size: 12px; }
.pz-note { margin: 0; color: var(--pz-text-3); font-size: 12px; line-height: 18px; }

/* ---- List rows: card per content group; hover moves one layer, selection rings
   with the accent. No scale transforms. ---- 列表行：每组一张卡，悬停升一层，选中主色描边。 */
.pz-body { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--pz-gap-3); min-height: 0; }
.pz-list-wrap { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: var(--pz-gap-2); }
.pz-detail-pane { flex: 1 1 280px; min-width: 0; }
.pz-list { display: flex; flex-direction: column; gap: var(--pz-gap-2); margin: 0; padding: 0; list-style: none; }
.pz-row { display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 14px var(--pz-gap-4);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised);
  color: var(--pz-text); text-align: left; font: inherit; cursor: pointer;
  transition: background-color var(--pz-motion-fast), border-color var(--pz-motion-fast); }
.pz-row:hover { background: var(--pz-sunken); border-color: var(--pz-line-strong); }
.pz-row[aria-current="true"] { border-color: var(--pz-accent); box-shadow: 0 0 0 1px var(--pz-accent); }
.pz-row-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--pz-gap-2); }
.pz-moment { font-size: 13px; font-weight: 600; color: var(--pz-text); font-variant-numeric: tabular-nums; }
.pz-channel { font-size: 12px; color: var(--pz-text-3); }
.pz-row-body { font-size: 14px; line-height: 20px; color: var(--pz-text); overflow-wrap: anywhere; }
.pz-row-error { font-size: 12px; color: var(--pz-error); overflow-wrap: anywhere; }

/* The status pill: dot + text, 12% tint. Colour alone never carries the state. */
.pz-row .pz-badge, .pz-channel-card .pz-badge { border: 1px solid var(--pz-line); background: var(--pz-sunken); }
.pz-badge[data-state="PUBLISHED"], .pz-badge[data-state="ready"], .pz-badge[data-state="ACTIVE"] { color: var(--pz-success); }
.pz-badge[data-state="ERROR"], .pz-badge[data-state="error"], .pz-badge[data-state="REFRESH_NEEDED"] { color: var(--pz-error); }
.pz-badge[data-state="QUEUE"], .pz-badge[data-state="processing"] { color: var(--pz-warn); }
.pz-badge[data-state="DRAFT"], .pz-badge[data-state="DISABLED"] { color: var(--pz-idle); }

/* ---- Detail pane ---- */
.pz-detail { display: flex; flex-direction: column; gap: var(--pz-gap-2); padding: var(--pz-gap-4);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised); }
.pz-detail-head { display: flex; align-items: center; gap: var(--pz-gap-2); }
.pz-detail-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }
.pz-detail-row { display: flex; flex-direction: column; gap: 2px; padding-top: var(--pz-gap-2);
  border-top: 1px solid var(--pz-line); }
.pz-detail-row:first-child { border-top: 0; padding-top: 0; }
.pz-detail-label { font-size: 12px; color: var(--pz-text-3); }
.pz-detail-value { font-size: 14px; color: var(--pz-text); overflow-wrap: anywhere; }

/* ---- Channels ---- */
.pz-channels { display: grid; gap: var(--pz-gap-3); grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
.pz-channel-card { display: flex; flex-direction: column; gap: var(--pz-gap-2); padding: var(--pz-gap-4);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised); list-style: none; }
.pz-channel-head { display: flex; align-items: center; justify-content: space-between; gap: var(--pz-gap-2); }
.pz-channel-name { font-size: 14px; font-weight: 600; color: var(--pz-text); }

/* ---- Calendar shape toggle: a small segmented control next to the count ---- */
.pz-mode { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--pz-line);
  border-radius: var(--pz-radius-pill); background: var(--pz-raised); }
.pz-mode-btn { padding: 2px 10px; border: 0; border-radius: var(--pz-radius-pill); background: transparent;
  color: var(--pz-text-2); font: inherit; font-size: 12px; cursor: pointer;
  transition: background-color var(--pz-motion-fast), color var(--pz-motion-fast); }
.pz-mode-btn:hover { background: var(--pz-sunken); color: var(--pz-text); }
.pz-mode-active { background: var(--pz-accent-soft); color: var(--pz-accent); font-weight: 600; }

/* ---- Week board: seven day columns, cards ordered by time inside each ---- */
.pz-week { display: flex; flex-direction: column; gap: var(--pz-gap-3); }
.pz-week-bar { display: flex; align-items: center; gap: var(--pz-gap-2); }
.pz-week-label { font-size: 12px; color: var(--pz-text-2); font-variant-numeric: tabular-nums; }
.pz-week-grid { display: grid; grid-template-columns: repeat(7, minmax(148px, 1fr)); gap: var(--pz-gap-2);
  overflow-x: auto; padding-bottom: var(--pz-gap-1); }
.pz-week-col { display: flex; flex-direction: column; gap: 6px; min-height: 132px; padding: var(--pz-gap-2);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised); }
.pz-week-day { display: flex; align-items: baseline; justify-content: space-between; gap: 4px;
  font-size: 12px; color: var(--pz-text-2); }
.pz-week-dow { font-weight: 600; color: var(--pz-text); }
.pz-week-col[data-today="true"] { border-color: var(--pz-accent); }
/* 拖拽期间让卡片不挡落点：指针直接命中列，drop 一定落到列上（卡片内容只在点击时需要命中）*/
/* While a drag is running the cards must not sit between the pointer and the column:
   the drop then always lands on the column (card content only needs hits for clicks). */
.pz-week-grid[data-dragging="true"] .pz-week-card { pointer-events: none; }
.pz-week-col[data-over="true"] { border-color: var(--pz-accent); border-style: dashed; background: var(--pz-accent-soft); }
.pz-week-col[data-today="true"] .pz-week-date { color: var(--pz-accent); }
.pz-week-date { color: var(--pz-text-3); font-variant-numeric: tabular-nums; }
.pz-week-empty { margin: 0; color: var(--pz-text-3); font-size: 12px; }
.pz-week-card { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 8px 8px 8px 10px; text-align: left;
  border: 1px solid var(--pz-line); border-left: 3px solid var(--pz-accent); border-radius: 8px;
  background: var(--pz-surface); color: var(--pz-text); font: inherit; cursor: pointer;
  transition: background-color var(--pz-motion-fast); }
.pz-week-card:hover { background: var(--pz-sunken); }
.pz-week-card[data-dragging="true"] { opacity: .5; }
.pz-week-card { cursor: grab; }
.pz-week-card:active { cursor: grabbing; }
.pz-week-card[data-state="PUBLISHED"] { border-left-color: var(--pz-success); }
.pz-week-card[data-state="ERROR"] { border-left-color: var(--pz-error); }
.pz-week-card[data-state="QUEUE"] { border-left-color: var(--pz-warn); }
.pz-week-card[data-state="DRAFT"] { border-left-color: var(--pz-idle); }
.pz-week-time { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pz-week-card-channel { font-size: 11px; color: var(--pz-text-3); overflow-wrap: anywhere; }
.pz-week-card-body { font-size: 12px; line-height: 18px; color: var(--pz-text-2); overflow-wrap: anywhere; }


.pz-week-open { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 0; border: 0;
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.pz-week-menu { position: absolute; top: 4px; right: 4px; width: 20px; height: 20px; padding: 0;
  border: 1px solid var(--pz-line); border-radius: 999px; background: var(--pz-raised);
  color: var(--pz-text-2); font-size: 12px; line-height: 1; cursor: pointer; }
.pz-week-menu:hover { color: var(--pz-text); border-color: var(--pz-line-strong); }
.pz-week-move { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; padding-top: 6px;
  border-top: 1px dashed var(--pz-line); }
.pz-week-move-day { padding: 2px 6px; border: 1px solid var(--pz-line); border-radius: 6px;
  background: var(--pz-raised); color: var(--pz-text-2); font: inherit; font-size: 11px; cursor: pointer; }
.pz-week-move-day:hover:not(:disabled) { background: var(--pz-accent-soft); color: var(--pz-accent); }
.pz-week-move-day:disabled { opacity: .45; cursor: not-allowed; }


/* ---- Delete confirmation inside the detail card ---- */
.pz-confirm { display: flex; flex-direction: column; gap: var(--pz-gap-2); padding: var(--pz-gap-2);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-input); background: var(--pz-sunken); }
.pz-confirm-text { margin: 0; font-size: 12px; line-height: 18px; color: var(--pz-text-2); }

/* ---- Week view: the detail floats above the grid (a squeezed column was unreadable) ---- */
.pz-body-week { position: relative; }
.pz-week-wrap { flex: 1 1 100%; min-width: 0; }
.pz-detail-float { position: absolute; top: 0; right: 0; z-index: 5; width: min(380px, 36%);
  max-height: 100%; overflow: auto; border-radius: var(--pz-radius-card);
  box-shadow: 0 12px 32px color-mix(in srgb, var(--pz-text) 18%, transparent); }
.pz-detail-float .pz-detail-pane { flex: none; width: 100%; }

/* ---- Media: cards, not a table (thumbnails are metadata-only here) ---- */
.pz-media-grid { display: grid; gap: var(--pz-gap-3); grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
.pz-media-card { display: flex; flex-direction: column; gap: 6px; padding: var(--pz-gap-3);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised); }
.pz-media-head { display: flex; align-items: center; justify-content: space-between; gap: var(--pz-gap-2); }
.pz-media-name { font-size: 13px; font-weight: 600; color: var(--pz-text); overflow-wrap: anywhere; }
.pz-media-meta { font-size: 12px; color: var(--pz-text-3); font-variant-numeric: tabular-nums; }

/* ---- Guide: foldable, because a daily user should not scroll past the tutorial ---- */
.pz-guide-wrap { display: flex; flex-direction: column; gap: var(--pz-gap-2); }
.pz-guide-toggle { align-self: flex-start; padding: 2px 8px; border: 1px solid var(--pz-line); border-radius: var(--pz-radius-pill);
  background: transparent; color: var(--pz-text-3); font: inherit; font-size: 12px; cursor: pointer; }
.pz-guide-toggle:hover { color: var(--pz-text); border-color: var(--pz-line-strong); }
.pz-guide-wrap[data-folded="true"] { gap: 0; }

/* ---- Rows: the body leads, the moment and the state follow it ---- */
.pz-row-body { font-size: 14px; line-height: 20px; font-weight: 600; color: var(--pz-text); }

/* ---- Detail actions: primary on its own line, destructive below a divider ---- */
.pz-actions-primary { margin-top: var(--pz-gap-2); }
.pz-actions-danger { margin-top: var(--pz-gap-3); padding-top: var(--pz-gap-2); border-top: 1px solid var(--pz-line); }
.pz-danger { padding: 2px 0; border: 0; background: transparent; color: var(--pz-error); font: inherit;
  font-size: 13px; cursor: pointer; }
.pz-danger:hover { text-decoration: underline; }
.pz-danger-solid { padding: 4px 12px; border: 1px solid var(--pz-error); border-radius: var(--pz-radius-input);
  background: transparent; font-weight: 600; }
.pz-danger:disabled { opacity: .5; cursor: not-allowed; }

/* ---- Loading skeletons: the shape of what is coming, not a sentence ---- */
.pz-skeleton { display: flex; flex-direction: column; gap: var(--pz-gap-2); }
.pz-skeleton-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--pz-gap-3); }
.pz-skeleton-row, .pz-skeleton-card { display: flex; flex-direction: column; gap: 6px; padding: var(--pz-gap-3);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised); }
.pz-skeleton-line { display: block; height: 10px; border-radius: var(--pz-radius-pill);
  background: color-mix(in srgb, var(--pz-text-3) 28%, transparent);
  animation: pz-shimmer 1.2s ease-in-out infinite; }
.pz-skeleton-line-wide { width: 68%; }
.pz-skeleton-line-narrow { width: 42%; }
.pz-skeleton-line-block { width: 100%; height: 26px; }
@keyframes pz-shimmer { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .pz-skeleton-line { animation: none; } }
.pz-state-loading { gap: var(--pz-gap-3); }

/* ---- List groups: today / this week / earlier, so the eye can jump ---- */
.pz-list-group { position: sticky; top: 0; z-index: 1; padding: var(--pz-gap-2) 0 4px 2px;
  font-size: 12px; font-weight: 600; letter-spacing: .02em; color: var(--pz-text-3);
  background: var(--pz-surface); }

/* ---- Week: an empty column offers the next action, and the board says how to drag ---- */
.pz-week-hint { margin: 0; }
.pz-week-empty-block { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.pz-week-empty-label { font-size: 12px; color: var(--pz-text-3); }
.pz-week-empty-create { padding: 4px 8px; border: 1px dashed var(--pz-line-strong); border-radius: 8px;
  background: transparent; color: var(--pz-text-2); font: inherit; font-size: 12px; cursor: pointer;
  transition: color var(--pz-motion-fast), border-color var(--pz-motion-fast); }
.pz-week-empty-create:hover { color: var(--pz-accent); border-color: var(--pz-accent); }

/* ---- Media: the delete icon sits in the corner; the card keeps the reading line ---- */
.pz-media-head { gap: var(--pz-gap-2); }
.pz-media-remove { width: 22px; height: 22px; padding: 0; border: 1px solid var(--pz-line);
  border-radius: var(--pz-radius-pill); background: var(--pz-raised); color: var(--pz-text-3);
  font: inherit; font-size: 11px; line-height: 1; cursor: pointer; }
.pz-media-remove:hover { color: var(--pz-error); border-color: var(--pz-error); }
.pz-ingest { display: flex; flex-direction: column; gap: 6px; }
.pz-ingest .pz-actions { flex-wrap: wrap; }
.pz-empty-compact { align-items: flex-start; padding: var(--pz-gap-4); }

/* ---- Settings: one card per section, so four blocks never smear together ---- */
.pz-settings-card { display: flex; flex-direction: column; gap: var(--pz-gap-2);
  padding: var(--pz-gap-3); border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card);
  background: var(--pz-raised); box-shadow: var(--pz-shadow-raised); }
.pz-settings-head { display: flex; align-items: flex-start; gap: var(--pz-gap-3); }
.pz-settings-titles { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pz-settings-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--pz-text-3); }
.pz-settings-body { display: flex; flex-direction: column; gap: var(--pz-gap-2); }
.pz-settings-body .pz-actions { flex-wrap: wrap; }
.pz-copy { padding: 1px 8px; border: 1px solid var(--pz-line); border-radius: var(--pz-radius-pill);
  background: transparent; color: var(--pz-text-2); font: inherit; font-size: 12px; cursor: pointer; }
.pz-copy:hover { color: var(--pz-text); border-color: var(--pz-line-strong); }
.pz-key-label { font-weight: 600; margin-right: 6px; }
.pz-key-hint { font-family: var(--pz-mono, ui-monospace, monospace); font-size: 12px; color: var(--pz-text-3); margin-right: 6px; }

/* ---- Spark line: a real trend, not a bar of blocks ---- */
.pz-spark { display: block; width: 100%; height: 32px; margin-top: var(--pz-gap-2); overflow: visible; }
.pz-spark-line { fill: none; stroke: var(--pz-accent); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
.pz-spark-dot { fill: var(--pz-accent); }
.pz-spark-empty { display: block; height: 32px; }
.pz-kpi-arrow { margin-right: 2px; font-weight: 700; }

/* ---- Moments: a local reading with UTC as its second line ---- */
.pz-moment { display: inline-flex; flex-direction: column; gap: 1px; font-variant-numeric: tabular-nums; }
.pz-moment-sub { font-size: 11px; color: var(--pz-text-3); font-weight: 400; letter-spacing: 0; }

/* ---- Moment picker: the browser's own calendar plus the few times people use ---- */
.pz-quick-row { display: flex; flex-wrap: wrap; gap: 6px; }
.pz-quick { padding: 3px 10px; border: 1px solid var(--pz-line); border-radius: var(--pz-radius-pill);
  background: var(--pz-raised); color: var(--pz-text-2); font: inherit; font-size: 12px; cursor: pointer;
  transition: background-color var(--pz-motion-fast), color var(--pz-motion-fast); }
.pz-quick:hover { background: var(--pz-accent-soft); color: var(--pz-accent); border-color: var(--pz-accent); }
.pz-field-textarea { min-height: 168px; resize: vertical; }

/* ---- Tables: a framed card so the grid reads as one object ---- */
.pz-table-wrap { border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card);
  background: var(--pz-raised); box-shadow: var(--pz-shadow-raised); overflow: hidden; }
.pz-table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.pz-table th, .pz-table td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--pz-line); }
.pz-table th { position: sticky; top: 0; z-index: 1; background: var(--pz-sunken); color: var(--pz-text-2);
  font-size: 12px; font-weight: 600; letter-spacing: .02em; }
.pz-table tbody tr:hover { background: var(--pz-sunken); }
.pz-plain-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: var(--pz-gap-1);
  font-size: 13px; color: var(--pz-text-2); }

/* ---- KPI cards and the CSS-only mini chart ---- */
.pz-kpis { display: grid; gap: var(--pz-gap-3); grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); max-width: 960px; }
.pz-kpi { display: flex; flex-direction: column; gap: 2px; padding: var(--pz-gap-4);
  border: 1px solid var(--pz-line); border-radius: var(--pz-radius-card); background: var(--pz-raised);
  box-shadow: var(--pz-shadow-raised); }
.pz-kpi-label { font-size: 12px; color: var(--pz-text-3); }
.pz-kpi-value { font-size: 24px; line-height: 32px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pz-kpi-delta { font-size: 12px; color: var(--pz-success); }
.pz-kpi-delta[data-down="true"] { color: var(--pz-error); }
.pz-spark { display: flex; align-items: flex-end; gap: 3px; height: 40px; margin-top: var(--pz-gap-2); }
.pz-spark-bar { flex: 1 1 0; min-width: 2px; border-radius: 2px 2px 0 0; background: var(--pz-accent-soft); }
.pz-spark-bar[data-last="true"] { background: var(--pz-accent); }

/* ---- Empty / loading / failed states ---- */
.pz-state { display: flex; flex-direction: column; align-items: flex-start; gap: var(--pz-gap-2);
  padding: var(--pz-gap-6); border: 1px dashed var(--pz-line-strong); border-radius: var(--pz-radius-card);
  background: var(--pz-raised); box-shadow: var(--pz-shadow-raised); }
.pz-state-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }
.pz-state-body { margin: 0; font-size: 13px; color: var(--pz-text-2); max-width: 62ch; }
.pz-state-error { border-style: solid; border-color: var(--pz-error); }
.pz-empty-steps { color: var(--pz-text-3); }

/* Skeleton pulse for the loading state; reduced motion turns it off. */
@keyframes pz-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
.pz-state[role="progressbar"] .pz-state-body { animation: pz-pulse 1.4s ease-in-out infinite; }

/* ---- Dialogs ---- */
.pz-veil { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-start;
  justify-content: center; padding: 8vh 16px; background: color-mix(in srgb, var(--pz-text) 42%, transparent);
  overflow: auto; }
.pz-dialog { display: flex; flex-direction: column; gap: var(--pz-gap-3); width: min(560px, 100%);
  padding: var(--pz-gap-6); border: 1px solid var(--pz-line); border-radius: 16px;
  background: var(--pz-overlay); box-shadow: 0 12px 32px color-mix(in srgb, var(--pz-text) 18%, transparent); }
.pz-dialog-head { display: flex; align-items: center; justify-content: space-between; gap: var(--pz-gap-2); }
.pz-dialog-title { margin: 0; font-size: 18px; line-height: 26px; font-weight: 600; }
.pz-field { display: flex; flex-direction: column; gap: var(--pz-gap-1); }
.pz-field-label { font-size: 12px; color: var(--pz-text-2); }
.pz-field-input, .pz-field-select, .pz-field-textarea { padding: 8px 10px;
  border: 1px solid var(--pz-line-strong); border-radius: var(--pz-radius-input);
  background: var(--pz-surface); color: var(--pz-text); font: inherit; font-size: 14px; }
.pz-field-textarea { min-height: 96px; resize: vertical; }
.pz-field-value { font-size: 13px; color: var(--pz-text-2); }
.pz-check { display: flex; align-items: center; gap: var(--pz-gap-2); font-size: 13px; color: var(--pz-text); }
.pz-check-input { width: 16px; height: 16px; accent-color: var(--pz-accent); }

/* ---- Narrow windows: one column, shorter page padding ---- */
@media (max-width: 1025px) {
  .pz-page { padding: var(--pz-gap-4); }
  .pz-body { flex-direction: column; }
  .pz-list-wrap, .pz-detail-pane { flex: 1 1 100%; }
}

/* Reduced motion: every transition and animation becomes a jump. 减少动效：过渡与动画直接跳变。 */
@media (prefers-reduced-motion: reduce) {
  .pz-page *, .pz-page *::before, .pz-page *::after {
    transition-duration: 0ms !important;
    animation-duration: 0ms !important;
    transform: none !important;
  }
}
`

/**
 * Inject the panel stylesheet and return its removal.
 *
 * A stale sheet from an earlier activation carries the same marker, so it is
 * replaced rather than duplicated; the returned disposer removes only the sheet
 * this activation created.
 * @param ctx - Client context owning the effect.
 * @returns nothing.
 */
export function installPanelStyles(ctx: Context): void {
  const doc = globalThis.document
  ctx.effect(() => {
    const previous = doc.querySelector(`style[${STYLE_MARKER}]`)
    previous?.remove()
    const style = doc.createElement('style')
    style.setAttribute(STYLE_MARKER, '')
    style.textContent = PANEL_CSS
    doc.head.append(style)
    return () => { style.remove() }
  }, 'postiz-ui panel styles')
}
