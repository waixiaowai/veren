/**
 * The browser's wire types for the pages beyond the calendar.
 *
 * Same rule as `types.ts`: these are the browser's own copies of the gateway's
 * shapes, never imports from the Node host package.
 * 日历之外页面的浏览器线格式类型。
 *
 * 与 `types.ts` 同一条规则：这些是网关形状在浏览器里的副本，绝不从 Node 宿主包导入。
 * @module @veren/postiz-ui/client/types-extra
 */

/** 一条指标序列 / one metric series */
export interface MetricSeriesView {
  readonly label: string
  readonly points: readonly { readonly date: string, readonly total: string }[]
  readonly percentageChange: number
}

/** 一次指标读取的结果 / one analytics read */
export interface AnalyticsAnswer {
  readonly days: number
  readonly renewed: boolean
  readonly series: readonly MetricSeriesView[]
}

/** 媒体素材 / one media asset */
export interface MediaView {
  readonly id: string
  readonly name: string
  readonly type: 'image' | 'video'
  readonly fileSize: number
  readonly status: 'processing' | 'ready' | 'error'
  readonly alt?: string
  readonly thumbnail?: string
  readonly processingError?: string
  readonly createdAt: string
}

/** 成员 / one membership */
export interface MemberView {
  readonly membershipId: string
  readonly email: string
  readonly role: 'SUPERADMIN' | 'ADMIN' | 'USER'
  readonly state: 'ACTIVE' | 'DISABLED' | 'INVITED'
  readonly createdAt: string
}

/** 接口密钥（只含提示）/ one API key (hints only) */
export interface KeyView {
  readonly keyId: string
  readonly label: string
  readonly hint: string
  readonly createdAt: string
  readonly lastUsedAt?: string
}

/** Webhook 端点 / one webhook endpoint */
export interface WebhookView {
  readonly id: string
  readonly url: string
  readonly events: readonly string[]
  readonly active: boolean
}

/** 邮件偏好 / one mail preference */
export interface MailPreferenceView {
  readonly kind: string
  readonly enabled: boolean
}

/** 只读配额快照 / the read-only quota snapshot */
export interface QuotaSnapshot {
  readonly allowed: boolean
  readonly used: number
  readonly limit: number
}
