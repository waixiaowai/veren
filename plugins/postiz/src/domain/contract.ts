/**
 * 渠道接入的契约类型（能力声明、提交形状、平台回执、失败分类）。
 * 所有平台差异的唯一归属是适配器；通用代码只认识这里与 states.ts 的词汇。
 * The channel contract types (capability declaration, submission shapes,
 * platform receipts, failure classes). Platform differences live only inside
 * a declared adapter; generic code only knows the vocabulary from here and
 * states.ts.
 * @module @veren/postiz/domain/contract
 */

/** 编辑器方言 / the editor dialect */
export type EditorDialect = 'plain' | 'rich' | 'markdown'

/** 创建来源（创建方式闭集）/ the creation method (closed vocabulary) */
export type CreationMethod = 'UNKNOWN' | 'WEB' | 'MCP' | 'API' | 'AUTOPOST' | 'CLI'

/**
 * 半屏媒体引用。`path` 是存储内相对路径，必填。
 * A media reference; `path` is the in-storage relative path and is required.
 */
export interface MediaRef {
  readonly path: string
  readonly thumbnail?: string
  readonly alt?: string
}

/** 渠道设置对象：判别字段 `__type` + 受各适配器校验的值 / channel settings: the `__type` discriminator plus adapter-checked values */
export type ChannelSettingsValue = string | number | boolean | readonly string[]
export type ChannelSettings = { readonly __type: string } & Readonly<Record<string, ChannelSettingsValue | undefined>>

/**
 * 渠道能力声明。字数上限可依设置变化；媒体与链接规则由适配器实现。
 * The channel capability. The max length can depend on the settings; the
 * media and link rules are the adapter's own business.
 */
export interface ChannelCapability {
  readonly identifier: string
  readonly name: string
  readonly dialect: EditorDialect
  readonly acceptsComments: boolean
  readonly stripsLinks: boolean
  /** 该设置下的字数上限 / the character limit under these settings */
  maxLength(settings: ChannelSettings): number
  /** 媒体不合规返回拒绝句，合规返回 true / a rejection sentence, or true when media is fine */
  validateMedia(media: readonly MediaRef[], settings: ChannelSettings): Promise<string | true>
}

/**
 * 渠道描述符（渠道目录的一行）。
 * The channel descriptor (a row of the channel catalog).
 */
export interface ChannelDescriptor {
  readonly identifier: string
  readonly name: string
  readonly dialect: EditorDialect
  readonly tokenRenewable: boolean
  readonly queueWidth: number
  readonly hidden?: boolean
}

/**
 * 平台回执。status=pending 代表平台已受理但异步处理中（pendingToken 不透明）。
 * The platform receipt. status=pending means the platform accepted the
 * submission and processes it asynchronously (the pendingToken is opaque).
 */
export interface PlatformReceipt {
  readonly platformPostId: string
  readonly releaseUrl: string
  readonly status: 'published' | 'pending'
  readonly pendingToken?: string
}

/** 异步处理裁决 / the pending verdict of an async submission */
export interface PendingVerdict {
  readonly status: 'pending' | 'ready' | 'completed'
  readonly pendingToken?: string
  readonly platformPostId?: string
  readonly releaseUrl?: string
}

/**
 * 一次投递可写入的条目（通用代码眼中的"正文 + 引用 + 设置"）。
 * The item a delivery pass can write (what generic code sees: content plus
 * media plus settings).
 */
export interface PublishItem {
  readonly postId: string
  readonly content: string
  readonly media: readonly MediaRef[]
  readonly settings: ChannelSettings
}

/**
 * 渠道适配器。publish / comment / checkStatus / finalize 全都在实现里落地平台细节。
 * 授权三件（beginAuthorization / completeAuthorization / refresh）是可选能力：
 * 不需要 OAuth 的渠道（如内置 mock）可以只实现投递面。
 * The channel adapter; publish / comment / checkStatus / finalize all land the
 * platform details inside the concrete implementation. The three authorization
 * hooks are optional capability: a channel without OAuth (the built-in mock)
 * may implement only the delivery face.
 */
export interface ChannelAdapter {
  readonly capability: ChannelCapability
  readonly descriptor: ChannelDescriptor
  publish(item: PublishItem, token: string, context?: ChannelContext): Promise<PlatformReceipt>
  comment(parentPlatformId: string, item: PublishItem, token: string, context?: ChannelContext): Promise<PlatformReceipt>
  checkStatus(token: string, pendingToken: string, context?: ChannelContext): Promise<PendingVerdict>
  finalize(token: string, pendingToken: string, context?: ChannelContext): Promise<PendingVerdict>
  /** 生成授权地址（一次性状态由渠道服务保存）/ begins authorization (the one-time state is owned by the channel service) */
  beginAuthorization?(organizationId: string, instanceUrl?: string): Promise<AuthGrant>
  /** 用授权码换取凭据；状态无效/过期一律拒绝 / exchanges the code for a credential; an invalid or expired state is refused */
  completeAuthorization?(code: string, context?: ChannelContext): Promise<ChannelCredential>
  /** 续期令牌；被拒返回 undefined（由此转"需重连"）/ renews the token; a refusal answers undefined (which becomes "reconnect needed") */
  refresh?(refreshToken: string | undefined, context?: ChannelContext): Promise<ChannelCredential | undefined>
  /**
   * 渠道指标（可选能力：平台支持才有）。实现内部负责把平台字段翻成统一指标；
   * 通用层只认识 label/points/percentageChange。
   * The channel metrics (optional: only when the platform supports them). The
   * implementation translates the platform fields into the unified metrics; generic
   * code only knows label/points/percentageChange.
   */
  analytics?(token: string, days: number, context?: ChannelContext): Promise<MetricSeries[]>
}


/**
 * 一次适配器调用的上下文：目前只有自建实例地址（channel.md C7 / 实例迁移）。
 * 通用层只转交，不解释——平台怎么用它由适配器决定。
 * The context of one adapter call: today only the custom instance url (channel.md
 * C7 / instance migration). Generic code forwards it without interpreting it —
 * how a platform uses it belongs to the adapter.
 */
export interface ChannelContext {
  /** 自建实例地址（缺省=平台官方实例）/ the custom instance url (absent = the platform's own instance) */
  readonly instanceUrl?: string
}

/** 一个指标序列（analytics.md §3）/ one metric series (analytics.md §3) */
export interface MetricSeries {
  /** 指标名（impressions / followers …）/ the metric's name */
  readonly label: string
  /** 按日的点（total 用字符串承载大数）/ the daily points (total carries big numbers as strings) */
  readonly points: ReadonlyArray<{ readonly date: string, readonly total: string }>
  /** 相对上一期的变化率（负值=下降）/ the change against the previous period (negative = a drop) */
  readonly percentageChange: number
}

/** 授权发起回执 / the authorization start's grant */
export interface AuthGrant {
  /** 浏览器要跳转的授权地址 / the authorization url the browser opens */
  readonly url: string
  /** 一次性状态（仅服务端保存）/ the one-time state (kept server-side only) */
  readonly stateToken: string
  /** 有效期（秒）/ the lifetime in seconds */
  readonly expiresInSeconds: number
}

/** 渠道凭据（机密字段永不出口到页面/工具）/ a channel credential (secret fields never leave the host face) */
export interface ChannelCredential {
  /** 平台侧账号标识（与组织联合唯一）/ the platform-side account id (unique per organization) */
  readonly internalId: string
  readonly accessToken: string
  readonly refreshToken?: string
  /** 过期时刻（UTC ISO；缺省=永久令牌）/ the expiry (UTC ISO; absent = a permanent token) */
  readonly expiresAtUtc?: string
  readonly profileName?: string
  readonly pictureUrl?: string
}

/** 渠道健康（health() 的回执）/ the channel health (health()'s answer) */
export interface ChannelHealth {
  readonly channelId: string
  readonly state: IntegrationStateName
  readonly lastCheckedAtUtc: string
  readonly reason?: 'TOKEN_EXPIRED' | 'USER_REVOKED' | 'SCOPE_MISSING' | 'PLATFORM_ERROR'
}

/** 渠道状态名（与 states.ts 同集，避免两个文件互相拖家带口）/ the channel state names (same set as states.ts, kept local to avoid a module cycle) */
export type IntegrationStateName = 'ACTIVE' | 'REFRESH_NEEDED' | 'DISABLED' | 'IN_BETWEEN_STEPS' | 'DELETED'
