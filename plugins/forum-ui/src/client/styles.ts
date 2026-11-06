/**
 * The stylesheet: tokens first, then the four layer sheets in cascade order.
 *
 * The sheet ships as one string because this package is built outside the client's
 * CSS pipeline — there is no `*.module.css` compiler here — so the layers are joined
 * and owned by a single `<style>` element that `ctx.effect` removes on unload. Every
 * value is a token; a literal here would be the one thing ui.md §1.1 rules out.
 *
 * 样式表：令牌在前，然后四张分层样式表按级联顺序拼接。
 *
 * 样式表以单个字符串交付，因为本包在客户端的 CSS 管线之外构建——这里没有 `*.module.css` 编译器——因此各层拼接后由一个
 * `<style>` 元素持有，卸载时由 `ctx.effect` 移除。每个值都是令牌；这里出现字面值正是 ui.md §1.1 排除的那件事。
 *
 * @module @veren/forum-ui/client/styles
 */

import type { Context } from '@deepseek-ai/cordis'
import { tokenCss } from './tokens.ts'
import { LAYOUT_CSS } from './styles-shell.ts'
import { BASE_CSS } from './styles-base.ts'
import { FEED_CSS } from './styles-feed.ts'
import { DETAIL_CSS } from './styles-detail.ts'

/** The marker attribute that lets a re-activation replace its own sheet. 标记属性：重新激活时替换自己的样式表。 */
const STYLE_MARKER = 'data-forum-site'

/** The complete stylesheet, tokens first. 完整样式表，令牌在前。 */
export const SITE_SHEET = [tokenCss(), LAYOUT_CSS, BASE_CSS, FEED_CSS, DETAIL_CSS].join('\n')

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
