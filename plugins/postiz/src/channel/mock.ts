/**
 * mock 渠道适配器：整条发布链在无真实平台时也能走通（评审/单测/验收注入）。
 * 行为完全由设置决定：pendingSeconds>0 走异步处理路径；failure=reject/timeout
 * 触发对应失败分类；其余一律立即受理并回发 `mock:<internalId>:<id>`。
 * The mock channel adapter: the whole delivery chain turns over without a
 * real platform (reviews, unit tests, acceptance injection). Settings drive
 * everything: pendingSeconds>0 takes the async path; failure=reject/timeout
 * trips the matching failure class; anything else is accepted at once with
 * `mock:<internalId>:<id>`.
 * @module @veren/postiz/channel/mock
 */
import type {
  ChannelAdapter,
  ChannelCapability,
  ChannelDescriptor,
  MediaRef,
  PendingVerdict,
  PlatformReceipt,
  PublishItem,
  ChannelSettings,
} from '../domain/contract.ts'
import { PlatformFailure } from '../domain/errors.ts'
import { mockAnalytics } from './mock-analytics.ts'

/** mock 渠道的能力声明：纯文本、280 上限、最多 4 图、不剥链接 / the mock capability: plain text, 280 cap, 4 media max, no link stripping */
const MOCK_CAPABILITY: ChannelCapability = {
  identifier: 'mock',
  name: 'Mock Channel',
  dialect: 'plain',
  acceptsComments: true,
  stripsLinks: false,
  maxLength: () => 280,
  validateMedia: (media: readonly MediaRef[]): Promise<string | true> =>
    Promise.resolve(media.length > 4 ? `mock 渠道最多 4 个媒体，当前 ${media.length}` : true),
}

/** mock 渠道描述符 / the mock descriptor */
const MOCK_DESCRIPTOR: ChannelDescriptor = {
  identifier: 'mock',
  name: 'Mock Channel',
  dialect: 'plain',
  tokenRenewable: false,
  queueWidth: 1,
}

/**
 * 构造一个 mock 适配器。token 即足够（mock 不校验令牌原值）。
 * 授权面也给一份假流程：授权地址指向 mock 的同意页，code 即账号标识，
 * 以便在无真实平台时把 C2/C3/C7 的渠道治理链走通。
 * Builds one mock adapter; the token counts as-is (the mock never validates
 * it). The authorization face ships a fake flow too — the url points at the
 * mock's consent page and the code doubles as the account id — so the C2/C3/C7
 * channel-governance chain can turn over without a real platform.
 */
export function createMockAdapter(options: MockOptions = {}): ChannelAdapter {
  const clock = options.now ?? (() => Date.now())
  /** 一次性未授权：只在第一次投递时拒绝令牌（C6 的刷新重试路径）/
   * a one-shot unauthorized: only the first submission rejects the token (C6's refresh-and-retry path) */
  let unauthorizedLeft = options.unauthorizedOnce === true ? 1 : 0
  const behaviors: MockOptions = options
  const onceAware: MockOptions = {
    ...behaviors,
    get failure() {
      if (unauthorizedLeft > 0) { unauthorizedLeft -= 1; return 'unauthorized' }
      return behaviors.failure
    },
  }
  return {
    capability: MOCK_CAPABILITY,
    descriptor: MOCK_DESCRIPTOR,
    publish: (item) => publishAttempt(item, clock, onceAware),
    comment: (parentPlatformId, item) => commentAttempt(parentPlatformId, item, clock, onceAware),
    checkStatus: (token, pendingToken) => checkPending(token, pendingToken, clock, behaviors),
    finalize: async (token, pendingToken) => finalizePending(token, pendingToken, clock),
    ...authorizationHooksOf(options, clock),
    ...analyticsHookOf(options),
  }
}

/** 授权三件（发起/换取/续期）：假流程也要遵守真语义——每次给新令牌、续期可被拒 /
 * the three authorization hooks (begin/exchange/refresh): the fake flow keeps
 * the real semantics — a fresh token per exchange, a renewal that can be refused */
function authorizationHooksOf(options: MockOptions, clock: () => number): Pick<ChannelAdapter, 'beginAuthorization' | 'completeAuthorization' | 'refresh'> {
  const expiresAt = (): string | undefined => options.tokenLifetimeSeconds === undefined
    ? undefined
    : new Date(clock() + options.tokenLifetimeSeconds * 1000).toISOString()
  return {
    beginAuthorization: async (organizationId) => ({
      url: `https://mock.platform/oauth?org=${encodeURIComponent(organizationId)}`,
      stateToken: `mock-state-${clock()}`,
      expiresInSeconds: options.authStateSeconds ?? 600,
    }),
    completeAuthorization: async (code) => ({
      internalId: code,
      /** 每次换取都发新访问令牌（与真实平台一致）/ a fresh access token per exchange (as a real platform does) */
      accessToken: `mock-access-${code}-${clock()}`,
      refreshToken: `mock-refresh-${code}`,
      expiresAtUtc: expiresAt(),
      profileName: `Mock ${code}`,
    }),
    refresh: async (refreshToken) => {
      if (options.refreshDenied === true || refreshToken === undefined) return undefined
      return {
        internalId: refreshToken.replace('mock-refresh-', ''),
        accessToken: `mock-access-refreshed-${clock()}`,
        refreshToken,
        expiresAtUtc: expiresAt(),
      }
    },
  }
}

/** 指标面：缺省可用；`analytics:false` 时该渠道不声明能力（N3 的空态路径）/
 * the analytics face: available by default; with `analytics:false` the channel
 * declares no capability (N3's empty-state path) */
function analyticsHookOf(options: MockOptions): Pick<ChannelAdapter, 'analytics'> {
  if (options.analytics === false) return {}
  return { analytics: async (token, days) => mockAnalytics(token, days) }
}

/** mock 行为开关 / the mock behavior switches */
export interface MockOptions {
  /** 受理后异步处理的秒数；0=立即发布 / seconds the platform stays in async processing; 0 = instant publish */
  readonly pendingSeconds?: number
  /** 注入失败：reject=平台拒绝；timeout=投递超时（结果未知）；unauthorized=运行时未授权（触发刷新重试）/
   * the injected failure: reject = platform rejection; timeout = unknown outcome; unauthorized = a runtime 401 (drives the refresh-and-retry path) */
  readonly failure?: 'reject' | 'timeout' | 'unauthorized'
  /** 平台拒绝时给回的原文 / the raw body returned on rejection */
  readonly rejectBody?: string
  /** 一次性未授权：第一次投递被平台拒令牌，刷新后重投即成功（C6）/
   * a one-shot unauthorized: the first submission rejects the token and the retry after a refresh succeeds (C6) */
  readonly unauthorizedOnce?: boolean
  /** 续期被拒（C4：转"需重连"）/ a refused renewal (C4: becomes "reconnect needed") */
  readonly refreshDenied?: boolean
  /** 令牌寿命（秒；缺省=永久令牌）/ the token lifetime in seconds (absent = permanent) */
  readonly tokenLifetimeSeconds?: number
  /** 一次性状态的有效期（秒）/ the one-time state's lifetime in seconds */
  readonly authStateSeconds?: number
  /** 是否声明指标能力（缺省 true；false=该渠道不支持指标）/ whether the analytics capability is declared (true by default; false = unsupported) */
  readonly analytics?: boolean
  /** 可注入时钟 / the injectable clock */
  readonly now?: () => number
}

/**
 * 平台不透明令牌：`p:<受理时刻ms>`，checkStatus 以受理起算 pendingSeconds。
 * The opaque pending token: `p:<acceptedUnixMs>`; checkStatus counts pendingSeconds from acceptance.
 */
function issueReceipt(item: PublishItem, clock: () => number, options: MockOptions): PlatformReceipt {
  /** 只读一次 failure：它可能是一次性 getter（consumes the one-shot getter exactly once） */
  const failure = options.failure
  if (failure === 'reject') {
    throw new PlatformFailure('rejected', '平台拒绝受理这条内容', { platformBody: options.rejectBody ?? 'platform said no' })
  }
  if (failure === 'timeout') {
    throw new PlatformFailure('unknown_outcome', '投递超出时限且平台未给出结果')
  }
  if (failure === 'unauthorized') {
    throw new PlatformFailure('unauthorized', '平台未接受当前访问令牌')
  }
  const now = clock()
  return {
    platformPostId: `mock:${now}`,
    releaseUrl: `https://mock.platform/post/${now}`,
    status: (options.pendingSeconds ?? 0) > 0 ? 'pending' : 'published',
    pendingToken: (options.pendingSeconds ?? 0) > 0 ? `p:${now}` : undefined,
  }
}

/** 投递一次：失败注入直抛，受理即可发布 / one submission: an injected failure throws, an acceptance publishes */
function publishAttempt(item: PublishItem, clock: () => number, options: MockOptions): Promise<PlatformReceipt> {
  return Promise.resolve(issueReceipt(item, clock, options))
}

/** 转发链一次：同投递，平台 id 记为引用 / one chain step: same as publish, recorded as a reply */
function commentAttempt(parentPlatformId: string, item: PublishItem, clock: () => number, options: MockOptions): Promise<PlatformReceipt> {
  const receipt = issueReceipt(item, clock, options)
  return Promise.resolve({ ...receipt, releaseUrl: `${receipt.releaseUrl}?reply=${encodeURIComponent(parentPlatformId)}` })
}

/** 只读状态查询：到点即 ready→completed / the read-only status check: ready at the due moment */
function checkPending(_token: string, pendingToken: string, clock: () => number, options: MockOptions): Promise<PendingVerdict> {
  const acceptedAt = Number.parseInt(pendingToken.slice(2), 10)
  const due = Number.isFinite(acceptedAt) ? acceptedAt + (options.pendingSeconds ?? 0) * 1000 : clock()
  if (clock() < due) return Promise.resolve({ status: 'pending', pendingToken })
  return Promise.resolve({ status: 'completed', platformPostId: `mock:${acceptedAt}`, releaseUrl: `https://mock.platform/post/${acceptedAt}` })
}

/** 收尾：mock 无真实封面动作 / the finalize: the mock has no real cover action */
function finalizePending(_token: string, pendingToken: string, clock: () => number): Promise<PendingVerdict> {
  const acceptedAt = Number.parseInt(pendingToken.slice(2), 10)
  if (!Number.isFinite(acceptedAt)) {
    return Promise.resolve({ status: 'completed', platformPostId: `mock:${clock()}`, releaseUrl: `https://mock.platform/post/${clock()}` })
  }
  return Promise.resolve({ status: 'completed', platformPostId: `mock:${acceptedAt}`, releaseUrl: `https://mock.platform/post/${acceptedAt}` })
}

/** 类型断言：设置判别字段必须是 mock / the settings discriminator must be mock */
export function isMockSettings(settings: ChannelSettings): boolean {
  return settings.__type === 'mock'
}
