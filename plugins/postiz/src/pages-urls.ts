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

/** 指标页 / the analytics page */
export const ANALYTICS_URL = '/apps/postiz/analytics'

/** 媒体页 / the media page */
export const MEDIA_URL = '/apps/postiz/media'

/** 设置页 / the settings page */
export const SETTINGS_URL = '/apps/postiz/settings'

/** 账单页 / the billing page */
export const BILLING_URL = '/apps/postiz/billing'

/** 智能体页 / the agent page */
export const AGENT_URL = '/apps/postiz/agent'

/** 预览页的规范 URL / the preview page's canonical URL */
export function PREVIEW_PAGE_URL(postId: string): string {
  return '/apps/postiz/preview/' + postId
}
