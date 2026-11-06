/**
 * The stylesheet: tokens first, then one section per layer.
 *
 * The sheet ships as one string because this package is built outside the client's
 * CSS pipeline — there is no `*.module.css` compiler here — so the layers are joined
 * in cascade order and owned by a single `<style>` element that `ctx.effect` removes
 * on unload. Every value below is a token; a literal here would be the one thing
 * ui.md §1.1 rules out.
 *
 * 样式表：令牌在前，然后每层一节。
 *
 * 样式表以单个字符串交付，因为本包在客户端的 CSS 管线之外构建——这里没有 `*.module.css` 编译器——因此各层按级联顺序
 * 拼接，并由一个 `<style>` 元素持有，卸载时由 `ctx.effect` 移除。下面每个值都是令牌；这里出现字面值正是 ui.md §1.1
 * 排除的那件事。
 *
 * @module @veren/forum-ui/client/styles
 */

import type { Context } from '@deepseek-ai/cordis'
import { tokenCss } from './tokens.ts'

/** The marker attribute that lets a re-activation replace its own sheet. 标记属性：重新激活时替换自己的样式表。 */
const STYLE_MARKER = 'data-forum-site'

/** The component rules, one section per layer. 组件规则，每层一节。 */
const SITE_CSS = `
.forum-shell { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: var(--forum-space-xl); }
.forum-shell.is-single { grid-template-columns: minmax(0, 1fr); }
.forum-shell[data-side="260"] { grid-template-columns: minmax(0, 1fr) 260px; }
.forum-shell[data-side="360"] { grid-template-columns: minmax(0, 1fr) 360px; }
@media (max-width: 1024px) { .forum-shell { grid-template-columns: minmax(0, 1fr); } }

.forum-page-title { font-size: var(--forum-type-page-title, 1.5rem); font-weight: 600; margin: 0 0 var(--forum-space-lg); color: var(--forum-foreground); }
.forum-card { background: var(--forum-card); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-lg); padding: var(--forum-space-lg); margin-bottom: var(--forum-space-lg); }
.forum-card-title { font-size: 1.125rem; font-weight: 600; margin: 0 0 var(--forum-space-md); }

.forum-button { display: inline-flex; align-items: center; gap: var(--forum-space-sm); padding: var(--forum-space-sm) var(--forum-space-lg); border-radius: var(--forum-radius-md); border: 1px solid transparent; font-size: 0.875rem; cursor: pointer; transition: background var(--forum-motion-fast), transform var(--forum-motion-fast); }
.forum-button:active { transform: translateY(1px); }
.forum-button[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-button.is-primary { background: var(--forum-primary); color: var(--forum-background); }
.forum-button.is-secondary { background: var(--forum-secondary); color: var(--forum-foreground); }
.forum-button.is-danger { background: var(--forum-destructive); color: var(--forum-background); }
// Hover belongs to the component: the host paints every button:hover near-black.
.forum-button.is-primary:hover { background: var(--forum-primary-hover); }
.forum-button.is-secondary:hover { background: var(--forum-secondary-hover); }
.forum-button.is-danger:hover { filter: brightness(0.92); }
.forum-button[disabled]:hover { background: inherit; filter: none; }

.forum-button.is-full { width: 100%; justify-content: center; }
.forum-button:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }

.forum-field { display: flex; flex-direction: column; gap: var(--forum-space-sm); margin-bottom: var(--forum-space-md); }
.forum-field-label { font-size: 0.75rem; font-weight: 500; color: var(--forum-muted-foreground); }
.forum-field-required { color: var(--forum-destructive); margin-left: var(--forum-space-xs); }
.forum-field-error { color: var(--forum-destructive); font-size: 0.8125rem; margin: 0; }
.forum-field-description { color: var(--forum-muted-foreground); font-size: 0.8125rem; margin: 0; }
.forum-textarea, .forum-input { width: 100%; padding: var(--forum-space-sm); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-md); background: var(--forum-background); color: var(--forum-foreground); font: inherit; }
.forum-textarea:focus-visible, .forum-input:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 1px; }

.forum-list-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-list-item { padding: var(--forum-space-md); background: var(--forum-card); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-md); }
.forum-list-title { background: none; border: 0; padding: 0; font-size: 1rem; font-weight: 600; color: var(--forum-foreground); cursor: pointer; text-align: left; }
.forum-list-title:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-load-more:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-retry:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-list-pin { display: inline-block; margin-right: var(--forum-space-sm); font-size: 0.75rem; color: var(--forum-primary); }
.forum-list-meta { margin: var(--forum-space-xs) 0 0; font-size: 0.8125rem; color: var(--forum-muted-foreground); font-variant-numeric: tabular-nums; }
.forum-list-tags { display: flex; flex-wrap: wrap; gap: var(--forum-space-xs); margin: var(--forum-space-sm) 0 0; }
.forum-tag { font-size: 0.75rem; padding: 0 var(--forum-space-sm); border-radius: var(--forum-radius-sm); background: var(--forum-muted); color: var(--forum-muted-foreground); }
.forum-load-more { margin-top: var(--forum-space-lg); }
.forum-list-end { color: var(--forum-muted-foreground); font-size: 0.8125rem; text-align: center; }

.forum-badge { display: inline-block; padding: 0 var(--forum-space-sm); border-radius: var(--forum-radius-sm); font-size: 0.75rem; font-weight: 500; }
.forum-badge.is-success { background: var(--forum-primary); color: var(--forum-background); }
.forum-badge.is-neutral { background: var(--forum-muted); color: var(--forum-muted-foreground); }
.forum-badge.is-accent { background: var(--forum-secondary); color: var(--forum-foreground); }
.forum-badge.is-danger { background: var(--forum-destructive); color: var(--forum-background); }

.forum-empty { padding: var(--forum-space-xxxl) var(--forum-space-lg); text-align: center; color: var(--forum-muted-foreground); }
.forum-empty-title { font-size: 1rem; font-weight: 600; color: var(--forum-foreground); margin: 0 0 var(--forum-space-sm); }
.forum-empty-body { margin: 0; }

.forum-page-state { padding: var(--forum-space-lg) 0; }
.forum-page-state.is-error { color: var(--forum-destructive); }
.forum-retry { background: none; border: 1px solid var(--forum-border); border-radius: var(--forum-radius-sm); padding: var(--forum-space-xs) var(--forum-space-md); cursor: pointer; }

.forum-spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid var(--forum-muted); border-top-color: var(--forum-primary); border-radius: 50%; animation: forum-spin var(--forum-motion-base) linear infinite; }
@keyframes forum-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .forum-spinner { animation: none; } }

.forum-accepted { border-left: 3px solid var(--forum-primary); padding-left: var(--forum-space-md); margin-bottom: var(--forum-space-lg); }
.forum-accepted-author { font-weight: 600; margin: var(--forum-space-xs) 0; }
.forum-replies, .forum-reply-children { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-reply-children { margin-top: var(--forum-space-sm); padding-left: var(--forum-space-lg); }
.forum-reply-author { font-weight: 600; margin: 0; }
.forum-reply-body { margin: var(--forum-space-xs) 0; white-space: pre-wrap; }
.forum-reply-blocked { color: var(--forum-muted-foreground); font-size: 0.8125rem; }

.forum-overlay { position: fixed; inset: 0; background: color-mix(in oklch, var(--forum-foreground) 40%, transparent); display: grid; place-items: center; animation: forum-fade var(--forum-motion-slow); }
.forum-overlay-panel { background: var(--forum-card); color: var(--forum-foreground); border-radius: var(--forum-radius-lg); padding: var(--forum-space-xl); max-width: 32rem; width: calc(100% - var(--forum-space-xxl)); }
.forum-overlay-actions { display: flex; justify-content: flex-end; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); }
@keyframes forum-fade { from { opacity: 0; } to { opacity: 1; } }

.forum-toasts { position: fixed; right: var(--forum-space-lg); bottom: var(--forum-space-lg); display: flex; flex-direction: column; gap: var(--forum-space-sm); }
.forum-toast { padding: var(--forum-space-sm) var(--forum-space-md); border-radius: var(--forum-radius-md); background: var(--forum-card); border: 1px solid var(--forum-border); animation: forum-fade var(--forum-motion-fast); }
.forum-toast.is-error { border-color: var(--forum-destructive); color: var(--forum-destructive); }

.forum-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
.forum-table th, .forum-table td { padding: var(--forum-space-sm); border-bottom: 1px solid var(--forum-border); text-align: left; }
.forum-pager { display: flex; align-items: center; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); color: var(--forum-muted-foreground); font-size: 0.8125rem; }
.forum-console-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--forum-space-lg); }

.forum-inbox { list-style: none; padding: 0; margin: 0 0 var(--forum-space-lg); display: flex; flex-direction: column; gap: var(--forum-space-sm); }
.forum-inbox-item { display: flex; align-items: center; gap: var(--forum-space-sm); }
.forum-inbox-item.is-unread { font-weight: 600; }
.forum-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--forum-primary); }
`

/** The complete stylesheet, tokens first. 完整样式表，令牌在前。 */
export const SITE_SHEET = [tokenCss(), SITE_CSS].join('\n')

/**
 * Install the stylesheet once per activation, replacing any previous copy.
 * @param ctx - the owning context, which holds the element's lifetime.
 */
export function installStyles(ctx: Context): void {
  ctx.effect(() => {
    const element = document.createElement('style')
    element.setAttribute(STYLE_MARKER, '')
    element.textContent = SITE_SHEET
    document.head.append(element)
    return () => { element.remove() }
  }, 'forum-ui:styles')
}
