/**
 * 插件配置（@deepseek-ai/schemastery）：宽限窗、扫描周期、队列节拍与真实平台凭据。
 * The plugin config (@deepseek-ai/schemastery): the grace window, the sweep
 * cadence, the queue cadence and the real platform credentials.
 * @module @veren/postiz/config
 */
import z from '@deepseek-ai/schemastery'

/** 运行时配置形状 / the runtime config shape */
export interface PostizConfig {
  /** 补偿扫描的宽限窗（毫秒，缺省 5 分钟）/ the compensation sweep's grace window (ms, default 5 minutes) */
  graceMs: number
  /** 补偿扫描周期（毫秒，缺省 1 小时）/ the compensation sweep's cadence (ms, default 1 hour) */
  sweepIntervalMs: number
  /** effects 泵的 kick 节拍（毫秒，缺省 2s）/ the effects pump's kick cadence (ms, default 2s) */
  kickIntervalMs: number
  /**
   * Mastodon 兼容渠道的应用凭据（实例侧注册得到）。`clientId` 为空 = 该渠道不注册：
   * 没有凭据就没有可用的真实平台，绝不伪造一个。
   * The Mastodon-compatible channel's application credentials (registered on the
   * instance). An empty `clientId` means the channel is not registered: without
   * credentials there is no usable real platform, and none is ever faked.
   */
  mastodon: MastodonConfig
  /**
   * 计费：`auto`（缺省）在本仓这种没有支付方密钥的部署上走自建语义——全部放行并按
   * 最高档呈现（billing.md P4）；`configured` 按所配档位判定配额；`selfhost` 显式同 auto 的自建语义。
   * Billing: `auto` (the default) takes the self-hosted semantics on a deployment
   * without payment credentials — everything is allowed and the highest tier is
   * reported (billing.md P4); `configured` judges quota by the configured tier;
   * `selfhost` states the self-hosted semantics explicitly.
   */
  billing: BillingConfig
}

/** 计费配置 / the billing config */
export interface BillingConfig {
  readonly mode: 'auto' | 'configured' | 'selfhost'
  readonly plan: 'FREE' | 'STANDARD' | 'TEAM' | 'PRO' | 'ULTIMATE'
}

/** Mastodon 应用凭据 / the Mastodon application credentials */
export interface MastodonConfig {
  readonly clientId: string
  readonly clientSecret: string
  readonly redirectUri: string
  /** 字数上限（实例可调，缺省 500）/ the length cap (instances can change it; 500 by default) */
  readonly maxLength: number
}

/** "未配置"的显式值 / the explicit "not configured" value */
export const MASTODON_OFF: MastodonConfig = { clientId: '', clientSecret: '', redirectUri: '', maxLength: 500 }

/** schemastery 配置声明 / the schemastery declaration */
export const Config: z<PostizConfig> = z.object({
  graceMs: z.number().default(5 * 60_000).description('补偿扫描宽限窗（毫秒）/ the compensation sweep grace window (ms)'),
  sweepIntervalMs: z.number().default(60 * 60_000).description('补偿扫描周期（毫秒）/ the compensation sweep cadence (ms)'),
  kickIntervalMs: z.number().default(2_000).description('effects 泵 kick 节拍（毫秒）/ the effects pump kick cadence (ms)'),
  mastodon: z.object({
    clientId: z.string().default('').description('Mastodon 应用 client id（空=不启用该渠道）/ the Mastodon app client id (empty = off)'),
    clientSecret: z.string().default('').description('Mastodon 应用 client secret / the Mastodon app client secret'),
    redirectUri: z.string().default('').description('OAuth 回调地址 / the OAuth redirect uri'),
    maxLength: z.number().default(500).description('字数上限 / the length cap'),
  }).description('Mastodon 兼容渠道的应用凭据 / the Mastodon-compatible channel credentials').default(MASTODON_OFF),
  billing: z.object({
    mode: z.union([z.const('auto'), z.const('configured'), z.const('selfhost')]).default('auto')
      .description('计费模式：auto/selfhost 全部放行；configured 按档位判定 / the billing mode'),
    plan: z.union([z.const('FREE'), z.const('STANDARD'), z.const('TEAM'), z.const('PRO'), z.const('ULTIMATE')])
      .default('STANDARD').description('所配档位 / the configured tier'),
  }).description('计费与配额 / billing and quota').default({ mode: 'auto', plan: 'STANDARD' }),
})

/** 直接可用的运行时默认（测试装配用）/ ready-to-use runtime defaults (test assembly) */
export const DEFAULTS: PostizConfig = {
  graceMs: 5 * 60_000,
  sweepIntervalMs: 60 * 60_000,
  kickIntervalMs: 2_000,
  mastodon: MASTODON_OFF,
  billing: { mode: 'auto', plan: 'STANDARD' },
}
