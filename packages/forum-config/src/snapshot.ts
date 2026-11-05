/**
 * The strongly typed configuration snapshot every module reads through.
 *
 * config.md §3 fixes the shape; this file adds the one rule the design insists
 * on: **a missing key is never an error** — it takes the default, so an upgrade
 * that adds a key cannot stop the site from starting (config.md key decision 1).
 *
 * 每个模块经此读取的强类型配置快照。
 *
 * config.md §3 固定了形状；本文件补上设计坚持的那条规则：**缺键不是错误**——取默认值，
 * 因此新增键的升级不会让站点起不来（config.md 关键决策 1）。
 *
 * @module @veren/forum-config/snapshot
 */

import { MESSAGE_TYPES, type MessageType } from '@veren/forum-domain'

/** The four content modules an operator can switch off. 运营者可以关闭的四个内容模块。 */
export interface ModuleSwitches {
  /** Short posts with a body only. 只有正文的短内容。 */
  readonly tweet: boolean
  /** Discussion threads. 讨论帖。 */
  readonly topic: boolean
  /** Questions with an optional bounty. 可带悬赏的问答。 */
  readonly qa: boolean
  /** Long-form articles. 长文。 */
  readonly article: boolean
}

/** Per-kind posting thresholds (trust.md §2). 按内容类型区分的发帖门槛（trust.md §2）。 */
export interface PublishThresholds {
  /** Whether topics and questions enter review unconditionally. 讨论与问答是否一律进审核。 */
  readonly topicPending: boolean
  /** Whether articles enter review unconditionally. 文章是否一律进审核。 */
  readonly articlePending: boolean
  /** Whether publishing a topic requires a captcha. 发布讨论是否要求验证码。 */
  readonly topicCaptcha: boolean
  /** Whether a verified mailbox is required to publish topics. 发布讨论是否要求邮箱已验证。 */
  readonly emailVerifiedForTopic: boolean
  /** Whether a verified mailbox is required to publish articles. 发布文章是否要求邮箱已验证。 */
  readonly emailVerifiedForArticle: boolean
  /** Whether a verified mailbox is required to comment. 发表评论是否要求邮箱已验证。 */
  readonly emailVerifiedForComment: boolean
  /** New-member observation window in seconds; `0` disables it. 新用户观察期秒数，`0` 表示关闭。 */
  readonly observeSeconds: number
  /** Session token lifetime in days. 会话令牌有效天数。 */
  readonly tokenExpireDays: number
}

/** Question bounty bounds (publish.md §2). 问答悬赏边界（publish.md §2）。 */
export interface BountyPolicy {
  readonly enabled: boolean
  readonly min: number
  readonly max: number
  /** Whether every question must carry a bounty. 每个问答是否必须带悬赏。 */
  readonly required: boolean
}

/** One login provider's switch and public identity. 一种登录方式的开关与公开标识。 */
export interface LoginProvider {
  readonly enabled: boolean
  /** Public client identifier; never the secret. 公开客户端标识，绝不含密钥。 */
  readonly clientId?: string | undefined
}

/** The login methods the site offers (config.md §2). 站点提供的登录方式（config.md §2）。 */
export interface LoginOptions {
  /** The owner always keeps password login, even when this is off. 即便关闭，站长始终保留密码登录。 */
  readonly password: boolean
  readonly sms: boolean
  readonly weixin: LoginProvider
  readonly google: LoginProvider
  readonly github: LoginProvider
  readonly oidc: readonly { readonly providerKey: string; readonly enabled: boolean }[]
}

/** Where uploaded binaries are stored (media.md §2). 上传二进制的存放位置（media.md §2）。 */
export interface UploadOptions {
  readonly driver: 'local' | 'aliyun' | 'tencent' | 'aws' | 's3-compatible'
  /** Public base URL prefixed to stored keys. 存储键前缀的公开地址。 */
  readonly baseUrl: string
}

/** Attachment policy (media.md §2). 附件策略（media.md §2）。 */
export interface AttachmentPolicy {
  readonly enabled: boolean
  /** Allowed extensions; anything else is refused (default deny). 允许的扩展名，其余一律拒绝（默认拒绝）。 */
  readonly allowedTypes: readonly string[]
  readonly maxSizeMB: number
  /** Attachments allowed per topic. 每帖允许的附件数。 */
  readonly maxCount: number
}

/** One notification type's channels. 一种通知类型的渠道开关。 */
export interface NoticeChannels {
  readonly site: boolean
  readonly email: boolean
}

/** Notification switches keyed by message type (notify.md §2). 按消息类型索引的通知开关（notify.md §2）。 */
export type NoticePolicy = Readonly<Record<MessageType, NoticeChannels>>

/** One injected script tag an operator configured. 运营者配置的一条注入脚本。 */
export interface ScriptInjection {
  readonly name: string
  /** `external` loads `src`; `inline` embeds `code`. `external` 加载 `src`；`inline` 内嵌 `code`。 */
  readonly kind: 'external' | 'inline'
  readonly src?: string | undefined
  readonly code?: string | undefined
  readonly async?: boolean | undefined
  readonly defer?: boolean | undefined
  readonly crossOrigin?: string | undefined
}

/** Site identity and navigation (config.md §2). 站点标识与导航（config.md §2）。 */
export interface SiteInfo {
  readonly title: string
  readonly description: string
  readonly baseUrl: string
  readonly logo: string
  readonly keywords: string
  readonly navs: readonly { readonly label: string; readonly href: string }[]
  readonly footerLinks: readonly { readonly label: string; readonly href: string }[]
}

/** One dictionary entry for operator drop-downs. 供运营台下拉使用的字典项。 */
export interface DictEntry {
  readonly type: string
  readonly name: string
  readonly label: string
  readonly value: string
  readonly sortNo: number
}

/**
 * The whole configuration as modules read it.
 *
 * Modules receive this snapshot and never reach past it into storage
 * (architecture.md §2.3 rule 5).
 * 模块所读的整份配置。模块拿到这份快照，永不越过它去碰配置存储（architecture.md §2.3 第 5 条）。
 */
export interface ConfigSnapshot {
  readonly site: SiteInfo
  readonly modules: ModuleSwitches
  readonly publish: PublishThresholds
  readonly qa: BountyPolicy
  readonly login: LoginOptions
  readonly upload: UploadOptions
  readonly attachment: AttachmentPolicy
  readonly notice: NoticePolicy
  /** E-mail throttle in seconds; `0` means no throttle. 邮件节流秒数，`0` 表示不节流。 */
  readonly emailNoticeIntervalSeconds: number
  readonly scriptInjections: readonly ScriptInjection[]
  readonly dicts: readonly DictEntry[]
}

/** Largest number of injected scripts the operator may configure (config.md §2). 运营者可配置的注入脚本上限（config.md §2）。 */
export const MAX_SCRIPT_INJECTIONS = 20
/** Longest script name. 脚本名最大长度。 */
export const MAX_SCRIPT_NAME_CHARS = 200
/** Longest inline script body, in bytes. 内联脚本正文最大字节数。 */
export const MAX_SCRIPT_CODE_BYTES = 20 * 1024

/** Every notification type starts with both channels on, except the noisy likes. 除高频的点赞外，所有通知类型默认两渠道皆开。 */
const DEFAULT_NOTICE: NoticePolicy = {
  'topic.comment': { site: true, email: true },
  'comment.reply': { site: true, email: true },
  'topic.like': { site: true, email: false },
  'topic.favorite': { site: true, email: false },
  'topic.recommend': { site: true, email: true },
  'topic.delete': { site: true, email: false },
  'article.comment': { site: true, email: true },
  'level.up': { site: true, email: true },
  'badge.grant': { site: true, email: true },
  'qa.answer.accepted': { site: true, email: true },
}

/**
 * The snapshot a site runs with before anyone configures it.
 *
 * Conservative on purpose: review on, per-kind mail-verified threshold off,
 * captcha off, bounties allowed within a sane range. A fresh install can post
 * immediately and still be tightened by the operator.
 * 站点在任何人配置之前的快照。刻意保守：审核开、按类型邮箱门槛关、验证码关、悬赏在合理区间
 * 内可选。新装站点可以立刻发帖，同时运营者随时可以收紧。
 */
export const DEFAULT_CONFIG: ConfigSnapshot = {
  site: {
    title: '社区',
    description: '一个可自托管的社区站点',
    baseUrl: '',
    logo: '',
    keywords: '',
    navs: [],
    footerLinks: [],
  },
  modules: { tweet: true, topic: true, qa: true, article: true },
  publish: {
    topicPending: false,
    articlePending: false,
    topicCaptcha: false,
    emailVerifiedForTopic: false,
    emailVerifiedForArticle: false,
    emailVerifiedForComment: false,
    observeSeconds: 0,
    tokenExpireDays: 7,
  },
  qa: { enabled: true, min: 0, max: 10_000, required: false },
  login: {
    password: true,
    sms: false,
    weixin: { enabled: false },
    google: { enabled: false },
    github: { enabled: false },
    oidc: [],
  },
  upload: { driver: 'local', baseUrl: '/uploads' },
  attachment: { enabled: true, allowedTypes: ['zip', 'pdf', 'txt', 'md'], maxSizeMB: 10, maxCount: 5 },
  notice: DEFAULT_NOTICE,
  emailNoticeIntervalSeconds: 0,
  scriptInjections: [],
  dicts: [],
}

/**
 * Deep-merge one stored patch over a base snapshot.
 *
 * Merging, not replacing, is what makes a partial patch safe: an operator
 * saving only `publish.topicPending` cannot silently reset the login providers.
 * 把一份已存补丁深合并到基线快照上。用合并不是替换，正是部分补丁安全的原因：运营者只保存
 * `publish.topicPending`，不会顺手把登录方式重置掉。
 * @param base - the snapshot to build on.
 * @param patch - the stored patch; absent keys keep the base value.
 * @returns a new snapshot.
 */
export function mergeConfig(base: ConfigSnapshot, patch: ConfigPatch): ConfigSnapshot {
  return {
    site: { ...base.site, ...patch.site },
    modules: { ...base.modules, ...patch.modules },
    publish: { ...base.publish, ...patch.publish },
    qa: { ...base.qa, ...patch.qa },
    login: mergeLogin(base.login, patch.login),
    upload: { ...base.upload, ...patch.upload },
    attachment: { ...base.attachment, ...patch.attachment },
    notice: mergeNotice(base.notice, patch.notice),
    emailNoticeIntervalSeconds: patch.emailNoticeIntervalSeconds ?? base.emailNoticeIntervalSeconds,
    scriptInjections: patch.scriptInjections ?? base.scriptInjections,
    dicts: patch.dicts ?? base.dicts,
  }
}

/**
 * Merge the notice switches entry by entry, so a patch touching one message
 * type cannot blank the other nine.
 * 逐条合并通知开关，因此只动一种消息类型的补丁不会把其余九种清空。
 * @param base - current switches.
 * @param patch - a possibly partial switch map.
 * @returns merged switches.
 */
function mergeNotice(base: NoticePolicy, patch: Partial<NoticePolicy> | undefined): NoticePolicy {
  if (patch === undefined) return base
  const merged: Record<MessageType, NoticeChannels> = { ...base }
  for (const type of MESSAGE_TYPES) {
    const channels = patch[type]
    if (channels !== undefined) merged[type] = { ...base[type], ...channels }
  }
  return merged
}

/**
 * Merge the login section, keeping provider fields that the patch omits.
 * @param base - current login options.
 * @param patch - a possibly partial login patch.
 * @returns merged login options.
 */
function mergeLogin(base: LoginOptions, patch: PartialLoginOptions | undefined): LoginOptions {
  if (patch === undefined) return base
  return {
    password: patch.password ?? base.password,
    sms: patch.sms ?? base.sms,
    weixin: { ...base.weixin, ...patch.weixin },
    google: { ...base.google, ...patch.google },
    github: { ...base.github, ...patch.github },
    oidc: patch.oidc ?? base.oidc,
  }
}

/** A partial login patch, one level shallower than the section. 登录段的一层浅补丁。 */
export type PartialLoginOptions = {
  readonly [K in keyof LoginOptions]?: K extends 'weixin' | 'google' | 'github'
    ? Partial<LoginProvider>
    : LoginOptions[K] | undefined
}

/** A patch over a configuration; every section is optional. 配置补丁，每段都可选。 */
export interface ConfigPatch {
  readonly site?: Partial<SiteInfo> | undefined
  readonly modules?: Partial<ModuleSwitches> | undefined
  readonly publish?: Partial<PublishThresholds> | undefined
  readonly qa?: Partial<BountyPolicy> | undefined
  readonly login?: PartialLoginOptions | undefined
  readonly upload?: Partial<UploadOptions> | undefined
  readonly attachment?: Partial<AttachmentPolicy> | undefined
  readonly notice?: Partial<NoticePolicy> | undefined
  readonly emailNoticeIntervalSeconds?: number | undefined
  readonly scriptInjections?: readonly ScriptInjection[] | undefined
  readonly dicts?: readonly DictEntry[] | undefined
}
