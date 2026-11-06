/**
 * The stylesheet: tokens first, then the layer sheets in cascade order.
 *
 * The sheet ships as one string because this package is built outside the client's
 * CSS pipeline — there is no `*.module.css` compiler here — so the layers are joined
 * and owned by a single `<style>` element that `ctx.effect` removes on unload. Every
 * value is a token; a literal here would be the one thing ui.md §1.1 rules out.
 *
 * The focus rings live in their own layer rather than beside the controls they ring:
 * the ring is one cross-cutting rule, and a control that forgot its ring would then
 * have to be noticed in two places.
 *
 * 样式表：令牌在前，然后各层样式表按级联顺序拼接。
 *
 * 样式表以单个字符串交付，因为本包在客户端的 CSS 管线之外构建——这里没有 `*.module.css` 编译器——因此各层拼接后由一个
 * `<style>` 元素持有，卸载时由 `ctx.effect` 移除。每个值都是令牌；这里出现字面值正是 ui.md §1.1 排除的那件事。
 *
 * 焦点环单独成层，而不是分散在它所环住的控件旁边：焦点环是一条横切规则，而漏掉了环的控件否则要在两处才被发现。
 *
 * @module @veren/forum-ui/client/styles
 */

import type { Context } from '@deepseek-ai/cordis'
import { tokenCss } from './tokens.ts'
import { LAYOUT_CSS } from './styles-shell.ts'
import { BASE_CSS } from './styles-base.ts'
import { FEED_CSS } from './styles-feed.ts'
import { MARKS_CSS } from './styles-marks.ts'
import { DETAIL_CSS } from './styles-detail.ts'

/** The marker attribute that lets a re-activation replace its own sheet. 标记属性：重新激活时替换自己的样式表。 */
const STYLE_MARKER = 'data-forum-site'

/**
 * The focus ring, once, for every control that takes focus.
 *
 * SYS-18 asks that the whole path be walkable by keyboard with the focus order
 * visible; a control that falls back to the browser's ring looks different from
 * every other control on the same screen, which is the defect this layer rules out.
 *
 * 所有可聚焦控件共用的那一条焦点环。
 *
 * SYS-18 要求整条路径可用键盘走通且焦点顺序可见；落到浏览器默认焦点环的控件，会与同屏其他控件长得不一样，那正是本层要排除的缺陷。
 */
export const FOCUS_CSS = `
/* ── Focus ring (SYS-18: one ring for every control) ─────────────────────────── */
.forum-button:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-textarea:focus-visible, .forum-input:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 1px; }
.forum-retry:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-load-more:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-list-title:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-topic-title:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 3px; border-radius: var(--forum-radius-sm); }
.forum-segment:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 1px; }
.forum-chip-button:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-rank-title:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; border-radius: var(--forum-radius-sm); }
.forum-back-link:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-reply-tool:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
`

/** The complete stylesheet, tokens first. 完整样式表，令牌在前。 */
export const SITE_SHEET = [tokenCss(), LAYOUT_CSS, BASE_CSS, FEED_CSS, MARKS_CSS, DETAIL_CSS, FOCUS_CSS].join('\n')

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
