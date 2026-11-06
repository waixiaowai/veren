/**
 * Mastodon 兼容适配器（自建实例优先）：真实 HTTP + 真实 OAuth，但实例地址由渠道行带入，
 * 因此同一个适配器能服务任何 Mastodon 兼容实例（channel.md C7 / 实例迁移）。
 *
 * 平台语义全部在这一层：授权地址与换取、发帖与回复、状态查询、令牌续期、字数与媒体上限。
 * 通用层只看到 PlatformFailure 的 kind。
 * The Mastodon-compatible adapter (self-hosted instances first): real HTTP and
 * real OAuth, with the instance url carried by the channel row, so one adapter
 * serves any Mastodon-compatible instance (channel.md C7 / instance migration).
 * Every platform semantic lives here: authorize and exchange, post and reply,
 * status lookup, token renewal, length and media limits. Generic layers only see
 * `PlatformFailure.kind`.
 * @module @veren/postiz/channel/mastodon
 */
import { PlatformFailure } from '../domain/errors.ts'
import { createPlatformHttp } from './http.ts'
import type { PlatformHttp } from './http.ts'
import type {
  AuthGrant, ChannelAdapter, ChannelCapability, ChannelContext, ChannelCredential,
  ChannelDescriptor, MediaRef, PendingVerdict, PlatformReceipt, PublishItem,
} from '../domain/contract.ts'

/** Mastodon 默认实例（缺省时用它）/ the default Mastodon instance (used when the channel names none) */
export const MASTODON_DEFAULT_INSTANCE = 'https://mastodon.social'

/** Mastodon 兼容适配器选项 / the Mastodon-compatible adapter options */
export interface MastodonOptions {
  /** 应用注册得到的客户端 id/secret（实例管理员侧注册）/ the client id and secret of the registered application */
  readonly clientId: string
  readonly clientSecret: string
  /** OAuth 回调地址（必须与注册时一致）/ the OAuth redirect uri (must match the registration) */
  readonly redirectUri: string
  /** 字数上限（Mastodon 默认 500，实例可调）/ the length cap (Mastodon's default is 500; instances can change it) */
  readonly maxLength?: number
  /** 媒体上限（Mastodon 默认 4）/ the media cap (Mastodon's default is 4) */
  readonly maxMedia?: number
  /** 测试注入口 / test injections */
  readonly fetchImpl?: typeof fetch
  readonly now?: () => number
}

/** 能力声明：纯文本、上限可配、媒体上限可配 / the capability: plain text, configurable length and media caps */
function capabilityOf(maxLength: number, maxMedia: number): ChannelCapability {
  return {
    identifier: 'mastodon',
    name: 'Mastodon',
    dialect: 'plain',
    acceptsComments: true,
    stripsLinks: false,
    maxLength: () => maxLength,
    validateMedia: (media: readonly MediaRef[]): Promise<string | true> =>
      Promise.resolve(media.length > maxMedia ? `Mastodon 渠道最多 ${String(maxMedia)} 个媒体，当前 ${String(media.length)}` : true),
  }
}

/** 描述符：令牌可续期，队列宽度 1 / the descriptor: renewable token, queue width 1 */
const MASTODON_DESCRIPTOR: ChannelDescriptor = {
  identifier: 'mastodon',
  name: 'Mastodon',
  dialect: 'plain',
  tokenRenewable: true,
  queueWidth: 1,
}

/** 实例根地址（去掉尾斜杠）/ the instance root (no trailing slash) */
function instanceOf(context: ChannelContext | undefined): string {
  const raw = context?.instanceUrl ?? MASTODON_DEFAULT_INSTANCE
  return raw.replace(/\/+$/, '')
}

/**
 * 构造一个 Mastodon 兼容适配器。
 * Builds one Mastodon-compatible adapter.
 */
export function createMastodonAdapter(options: MastodonOptions): ChannelAdapter {
  const http = createPlatformHttp(options.fetchImpl)
  const clock = options.now ?? (() => Date.now())
  const capability = capabilityOf(options.maxLength ?? 500, options.maxMedia ?? 4)
  return {
    capability,
    descriptor: MASTODON_DESCRIPTOR,
    publish: (item, token, context) => postStatus(http, instanceOf(context), {
      status: item.content,
      ...(item.media.length === 0 ? {} : { media_ids: item.media.map((ref) => ref.path) }),
    }, token),
    comment: (parentPlatformId, item, token, context) => postStatus(http, instanceOf(context), {
      status: item.content,
      in_reply_to_id: parentPlatformId,
    }, token),
    checkStatus: (token, pendingToken, context) => checkStatus(http, instanceOf(context), token, pendingToken),
    finalize: (token, pendingToken, context) => checkStatus(http, instanceOf(context), token, pendingToken),
    beginAuthorization: async (organizationId, instanceUrl) => beginAuthorization(http, instanceOf({ instanceUrl }), options, organizationId, clock),
    completeAuthorization: (code, context) => completeAuthorization(http, instanceOf(context), options, code, clock),
    refresh: (refreshToken, context) => refresh(http, instanceOf(context), options, refreshToken, clock),
  }
}

/** 授权地址：state 由本适配器生成（服务端保存的那份就是它）/ the authorize url (this adapter mints the state the service stores) */
async function beginAuthorization(
  http: PlatformHttp,
  instance: string,
  options: MastodonOptions,
  organizationId: string,
  clock: () => number,
): Promise<AuthGrant> {
  /** 一次性状态：组织与时刻编码进去，便于排查（真正的有效性由服务端状态行把关）/
   * the one-time state encodes the org and the moment for diagnostics (real validity rides on the server-side state row) */
  const stateToken = `mastodon-${organizationId}-${String(clock())}`
  const query = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: 'code',
    scope: 'read write',
    state: stateToken,
  })
  return { url: `${instance}/oauth/authorize?${query.toString()}`, stateToken, expiresInSeconds: 600 }
}

/** 授权码换令牌 → 再读账号信息（internalId/名字/头像）/ code → token, then the account (internalId/name/avatar) */
async function completeAuthorization(
  http: PlatformHttp,
  instance: string,
  options: MastodonOptions,
  code: string,
  clock: () => number,
): Promise<ChannelCredential> {
  const token = await http.send<{ access_token: string, refresh_token?: string, expires_in?: number }>({
    url: `${instance}/oauth/token`,
    form: { ...formBase(options, instance), grant_type: 'authorization_code', code, scope: 'read write' },
  })
  const account = await verifyCredentials(http, instance, token.access_token)
  return {
    internalId: account.id,
    accessToken: token.access_token,
    ...(token.refresh_token === undefined ? {} : { refreshToken: token.refresh_token }),
    ...(token.expires_in === undefined ? {} : { expiresAtUtc: new Date(clock() + token.expires_in * 1000).toISOString() }),
    profileName: account.display_name ?? account.username,
    ...(account.avatar === undefined ? {} : { pictureUrl: account.avatar }),
  }
}

/** 续期：被拒（4xx）返回 undefined，网络/5xx 才算不可判定 / renewal: a 4xx refusal answers undefined; network/5xx is unjudgeable */
async function refresh(
  http: PlatformHttp,
  instance: string,
  options: MastodonOptions,
  refreshToken: string | undefined,
  clock: () => number,
): Promise<ChannelCredential | undefined> {
  if (refreshToken === undefined) return undefined
  try {
    const token = await http.send<{ access_token: string, refresh_token?: string, expires_in?: number }>({
      url: `${instance}/oauth/token`,
      form: { ...formBase(options, instance), grant_type: 'refresh_token', refresh_token: refreshToken },
    })
    const account = await verifyCredentials(http, instance, token.access_token)
    return {
      internalId: account.id,
      accessToken: token.access_token,
      refreshToken: token.refresh_token ?? refreshToken,
      ...(token.expires_in === undefined ? {} : { expiresAtUtc: new Date(clock() + token.expires_in * 1000).toISOString() }),
      profileName: account.display_name ?? account.username,
    }
  } catch (error: unknown) {
    if (error instanceof PlatformFailure && (error.kind === 'rejected' || error.kind === 'unauthorized')) return undefined
    throw error
  }
}

/** 发帖（含回复）/ posts a status (a reply when in_reply_to_id is present) */
async function postStatus(
  http: PlatformHttp,
  instance: string,
  body: { status: string, in_reply_to_id?: string, media_ids?: readonly string[] },
  token: string,
): Promise<PlatformReceipt> {
  const status = await http.send<{ id: string, url?: string, uri?: string }>({
    url: `${instance}/api/v1/statuses`,
    token,
    body,
  })
  return {
    platformPostId: status.id,
    releaseUrl: status.url ?? status.uri ?? `${instance}/@me/${status.id}`,
    status: 'published',
  }
}

/** 只读状态查询：存在即可发布（Mastodon 没有异步处理队列）/ a read-only check: presence counts as published */
async function checkStatus(http: PlatformHttp, instance: string, token: string, statusId: string): Promise<PendingVerdict> {
  const status = await http.send<{ id: string, url?: string, uri?: string }>({
    url: `${instance}/api/v1/statuses/${encodeURIComponent(statusId)}`,
    token,
  })
  return { status: 'completed', platformPostId: status.id, releaseUrl: status.url ?? status.uri ?? `${instance}/@me/${status.id}` }
}

/** 账号信息 / the account information */
interface MastodonAccount {
  readonly id: string
  readonly username: string
  readonly display_name?: string
  readonly avatar?: string
}

/** 读当前账号 / reads the current account */
async function verifyCredentials(http: PlatformHttp, instance: string, token: string): Promise<MastodonAccount> {
  return await http.send<MastodonAccount>({ url: `${instance}/api/v1/accounts/verify_credentials`, token })
}

/** OAuth 表单的公共字段 / the OAuth form's common fields */
function formBase(options: MastodonOptions, instance: string): Record<string, string> {
  return { client_id: options.clientId, client_secret: options.clientSecret, redirect_uri: `${options.redirectUri || instance}` }
}
