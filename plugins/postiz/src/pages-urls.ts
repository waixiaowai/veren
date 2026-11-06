/**
 * 应用页面的 URL 拼装（唯一出处，防三处字面量漂移）。
 * The app pages' URL assembly (the single source; keeps the literals in one place).
 * @module @veren/postiz/pages-urls
 */

/** 日历页（应用入口）/ the calendar page (the app entry) */
export const CALENDAR_URL = '/apps/postiz/calendar'

/** 编辑页 / the editor page */
export const EDITOR_URL = '/apps/postiz/editor'

/** 详情页的规范 URL / the detail page's canonical URL */
export function DETAIL_PAGE_URL(postId: string): string {
  return `/apps/postiz/post/${postId}`
}
