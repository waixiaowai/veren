/**
 * Panel stylesheet, injected once per activation.
 *
 * The stylesheet ships as one string rather than CSS Modules because this package
 * is built outside the Client bundler: there is no CSS pipeline to compile
 * `*.module.css` here. Colours come only from the shared `--dsw-alias-*` semantic
 * tokens, so the panel follows every theme — the sheet carries no literal colour at
 * all. The `<style>` element is owned by `ctx.effect`, so disposing the plugin
 * removes it.
 *
 * 面板样式表，每次激活注入一次。它以单个字符串交付而不是 CSS Module，因为本包在客户端打包器
 * 之外构建：这里没有编译 `*.module.css` 的 CSS 管线。颜色只取自共享的 `--dsw-alias-*` 语义
 * token，因此面板跟随所有主题——样式表里没有任何字面颜色。`<style>` 元素由 `ctx.effect` 持有，
 * 插件卸载即移除。
 *
 * @module @veren/postiz-ui/client/styles
 */

import type { Context } from '@deepseek-ai/cordis'

/** Marker attribute so a re-activation replaces its own sheet rather than stacking. 标记属性：重新激活时替换自己的样式表。 */
const STYLE_MARKER = 'data-postiz-panel'

/** The panel's complete stylesheet. 面板的完整样式表。 */
export const PANEL_CSS = `
/* Border-box everywhere: rows use width 100% plus padding and border, and under
   the default content-box each row overflows its column. 面板内统一 border-box：
   行使用 width:100% 再加内边距与边框，默认 content-box 下每行都会溢出所在列。 */
.pz-page, .pz-page *, .pz-page *::before, .pz-page *::after { box-sizing: border-box; }

/* The page is the only scroll container: the host clips the centre column, so
   without this a long list neither scrolls nor shows a scrollbar. 页面是唯一的
   滚动容器：宿主裁掉中间列溢出，没有它长列表既不能滚也看不到滚动条。 */
.pz-page { display: flex; flex-direction: column; gap: 12px; height: 100%;
  padding: 16px; overflow: auto; font-family: var(--dsw-font-family);
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }

/* The page's sections never shrink. Without this rule the tall list is squeezed by
   flex-shrink inside the fixed-height page: it then overflows its own box and the
   channel section below is drawn on top of the last rows (real-browser defect found
   by scripts/verify-panel.mjs). 页面各段禁止收缩：没有这条规则时，列表在固定高度的页面里
   被 flex-shrink 压扁，溢出自己的盒子，下面的渠道段便画在最后几行上面（真机走查脚本
   scripts/verify-panel.mjs 抓到的缺陷）。 */
.pz-page > * { flex: 0 0 auto; }

.pz-head { display: flex; flex-direction: column; gap: 4px; }
.pz-title { margin: 0; font-size: var(--dsw-font-m-18-font-size); font-weight: 600;
  line-height: var(--dsw-font-m-18-line-height); color: var(--dsw-alias-label-primary); }
.pz-subtitle { margin: 0; font-size: var(--dsw-font-xxs-12-font-size);
  line-height: var(--dsw-font-xxs-12-line-height); color: var(--dsw-alias-label-tertiary); }
.pz-hint { margin: 0; font-size: var(--dsw-font-xxxs-11-font-size);
  color: var(--dsw-alias-label-tertiary); }
.pz-hint-label { margin-right: 6px; font-weight: 600; }
.pz-purpose { margin: 0; font-size: var(--dsw-font-xxs-12-font-size); font-weight: 600;
  color: var(--dsw-alias-label-secondary); }

/* 三步上手：编号在左、说明在右，一行一步，读者不用猜先后 / the three steps: number left,
   explanation right, one line each, so the order is never guessed. */
.pz-guide { display: flex; flex-direction: column; gap: 4px; margin: 4px 0 0; padding: 10px 12px;
  list-style: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-l1); }
.pz-guide-step { display: flex; gap: 8px; align-items: baseline; font-size: var(--dsw-font-xxs-12-font-size); }
.pz-guide-title { flex: 0 0 auto; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.pz-guide-body { color: var(--dsw-alias-label-secondary); }

.pz-section { display: flex; flex-direction: column; gap: 6px; }
.pz-section-title { margin: 0; font-size: var(--dsw-font-s-14-font-size); font-weight: 600;
  line-height: var(--dsw-font-s-14-line-height); color: var(--dsw-alias-label-primary); }
.pz-section-hint { margin: 0; font-size: var(--dsw-font-xxs-12-font-size);
  line-height: var(--dsw-font-xxs-12-line-height); color: var(--dsw-alias-label-tertiary); }
.pz-empty-steps { margin-top: 4px; }

/* One bar of actions: wrapping is the rule, because a translation may be twice
   as long as the source and a fixed width would cut a verb in half. 一行动作：
   换行是规则，因为译文可能比原文长一倍，而固定宽度会把动词切断。 */
.pz-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.pz-spacer { flex: 1 1 auto; min-width: 0; }

/* The two columns: the list and, when a row is open, its detail. Below 720px the
   detail wraps under the list instead of squeezing both. 两列：列表，以及行打开时的
   详情。720px 以下详情换到列表下方，而不是把两列都挤扁。 */
.pz-body { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px; min-height: 0; }
.pz-list-wrap { flex: 1 1 320px; min-width: 0; }
.pz-detail-pane { flex: 1 1 280px; min-width: 0; }

.pz-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.pz-row { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 8px 10px;
  text-align: left; font: inherit; color: inherit; cursor: pointer;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px; transition: background-color 120ms ease-out, border-color 120ms ease-out; }
.pz-row:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l3); }
.pz-row[aria-current="true"] { border-color: var(--dsw-alias-state-business-primary); }
.pz-row-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; min-width: 0; }
.pz-moment { font-size: var(--dsw-font-xxs-strong-12-font-size); font-weight: 600;
  color: var(--dsw-alias-label-primary); }
.pz-channel { font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-label-secondary); }
.pz-badge { display: inline-flex; align-items: center; gap: 4px; padding: 0 6px;
  font-size: var(--dsw-font-xxxs-11-font-size); line-height: 18px; border-radius: 999px;
  color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-3); }
.pz-badge-inflight { color: var(--dsw-alias-state-warn-label); }
.pz-row-body { font-size: var(--dsw-font-xs-13-font-size); line-height: var(--dsw-font-xs-13-line-height);
  color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.pz-row-error { font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-state-error-primary);
  overflow-wrap: anywhere; }

.pz-state { display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 24px 16px; text-align: center; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); }
.pz-state-title { margin: 0; font-size: var(--dsw-font-s-14-font-size); font-weight: 600;
  color: var(--dsw-alias-label-primary); }
.pz-state-body { margin: 0; font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-label-tertiary); }
.pz-state-error { border-color: var(--dsw-alias-state-error-primary); }

.pz-detail { display: flex; flex-direction: column; gap: 8px; padding: 12px;
  border-radius: 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); }
.pz-detail-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pz-detail-title { margin: 0; font-size: var(--dsw-font-s-strong-14-font-size);
  font-weight: 600; color: var(--dsw-alias-label-primary); }
.pz-field { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pz-field-label { font-size: var(--dsw-font-xxxs-11-font-size); color: var(--dsw-alias-label-tertiary); }
.pz-field-value { font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere; }
.pz-link { color: var(--dsw-alias-link); font-size: var(--dsw-font-xxs-12-font-size);
  overflow-wrap: anywhere; }

/* Fields: full width, never a fixed pixel width, so a long label or a long value
   never truncates the control that acts on it. 字段：占满宽度，从不固定像素宽，
   因此长标签或长取值都不会截断作用于它的控件。 */
.pz-field-input, .pz-field-textarea, .pz-field-select { width: 100%; padding: 5px 8px;
  font-family: inherit; font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; }
.pz-field-textarea { min-height: 72px; resize: vertical; }
.pz-check { display: flex; align-items: flex-start; gap: 6px; font-size: var(--dsw-font-xxs-12-font-size);
  color: var(--dsw-alias-label-secondary); }

.pz-error { margin: 0; font-size: var(--dsw-font-xxs-12-font-size);
  color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.pz-note { margin: 0; font-size: var(--dsw-font-xxxs-11-font-size); color: var(--dsw-alias-label-tertiary); }
.pz-done { margin: 0; font-size: var(--dsw-font-xxs-12-font-size); color: var(--dsw-alias-state-success-primary); }

/* Channels: one card per channel, actions wrapping beneath. 渠道：每个渠道一张卡片，
   动作在下方换行。 */
.pz-channels { display: flex; flex-direction: column; gap: 8px; }
.pz-channel-card { display: flex; flex-direction: column; gap: 6px; padding: 10px;
  border-radius: 10px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); }
.pz-channel-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pz-channel-name { font-size: var(--dsw-font-s-strong-14-font-size); font-weight: 600;
  color: var(--dsw-alias-label-primary); }

/* The dialog: a sheet on a dimming veil, with its own scroll body. 对话框：变暗遮罩上的面板，
   自带滚动体。 */
.pz-veil { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-start;
  justify-content: center; padding: 10vh 16px 16px;
  background: var(--dsw-alias-bg-mask-2); }
.pz-dialog { display: flex; flex-direction: column; gap: 10px; width: min(520px, 100%);
  max-height: 80vh; padding: 14px; overflow: auto; border-radius: 12px;
  background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2);
  box-shadow: 0 18px 48px var(--dsw-alias-bg-mask-3); }
.pz-dialog-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pz-dialog-title { margin: 0; font-size: var(--dsw-font-s-strong-14-font-size); font-weight: 600;
  color: var(--dsw-alias-label-primary); }

/* SYS-18: one ring for every focusable control in the panel, so keyboard order is
   visible and every control looks the same when it holds focus. SYS-18：面板里每个
   可聚焦控件共用一条焦点环，键盘顺序因此可见，且聚焦时的外观一致。 */
.pz-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.pz-field-input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.pz-field-textarea:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.pz-field-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.pz-check-input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.pz-link:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }

/* SYS-22: with reduced motion requested, every transition and animation becomes a
   jump; only the opacity change survives, as a direct cut. SYS-22：请求减少动效时，
   所有过渡与动画变成跳变；只保留透明度变化，且是直接切换。 */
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
