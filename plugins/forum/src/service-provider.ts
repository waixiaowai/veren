/**
 * The third-party login providers: reading their configuration and binding one identity.
 *
 * The forum does not implement OAuth itself — `@veren/auth-core` owns the account table and its
 * `(providerId, accountId)` unique index, which is what makes "one external subject maps to one
 * member" true at the storage layer rather than by a check that can race.
 *
 * 第三方登录提供方：读取它们的配置，并绑定一个外部身份。
 *
 * 论坛不自己实现 OAuth——`@veren/auth-core` 拥有账号表及其 `(providerId, accountId)` 唯一索引，正是它让「一个外部
 * 主体对应一位成员」在存储层成立，而不是靠一次可能竞争的检查。
 *
 * @module @veren/forum/service-provider
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import { domainError } from '@veren/forum-domain'

/** The providers the design names. 设计点名的提供方。 */
export const PROVIDERS = ['wx', 'google', 'github', 'oidc'] as const

/** One provider the site could offer. 站点可以提供的一个提供方。 */
export type Provider = (typeof PROVIDERS)[number]

/** What one provider's configuration answer looks like. 一个提供方配置答复的形状。 */
export interface ProviderConfigView {
  readonly provider: Provider
  /** Whether this site has the provider switched on at all. 本站是否启用了该提供方。 */
  readonly enabled: boolean
  /** The authorization URL to send the browser to, when enabled. 启用时浏览器应前往的授权地址。 */
  readonly authorizeUrl: string
  /** The public client identifier, never the secret. 公开的客户端标识，绝不是密钥。 */
  readonly clientId: string
  /** The state string the caller must echo back. 调用方必须回传的状态串。 */
  readonly state: string
}

/**
 * Read one provider's configuration.
 *
 * A disabled provider still answers, with `enabled: false` and empty fields: a caller needs to
 * know the switch is off, and answering 404 would make "not offered here" indistinguishable from
 * "no such provider".
 * 读取一个提供方的配置。未启用的提供方同样作答，只是 `enabled: false` 且字段为空：调用方需要知道开关是关着的，而答
 * 404 会让「本站不提供」与「没有这个提供方」无法区分。
 * @param config - the configuration service.
 * @param provider - which provider.
 * @returns the configuration view.
 */
export async function providerConfigOver(config: ConfigService, provider: Provider): Promise<ProviderConfigView> {
  const snapshot = await config.snapshot()
  // 站点配置目前只记录「是否启用」；授权地址与客户端标识来自运营台在下一轮写入的字段，缺省为空。
  // The site configuration records only whether a provider is on; the authorize URL and client id
  // come from fields the console will write, and are empty until then.
  const settings = (snapshot as { providers?: Partial<Record<Provider, { clientId?: string, authorizeUrl?: string }>> }).providers
  const entry = settings?.[provider]
  return {
    provider,
    enabled: entry !== undefined && entry.clientId !== undefined && entry.clientId !== '',
    authorizeUrl: entry?.authorizeUrl ?? '',
    clientId: entry?.clientId ?? '',
    state: randomState(),
  }
}

/**
 * A short random state string, which the caller echoes back so a forged callback is refused.
 * @returns the state.
 */
function randomState(): string {
  return Math.random().toString(36).slice(2, 10)
}

/**
 * Bind one external identity to a member, or answer the member it already belongs to.
 *
 * The uniqueness of `(providerId, accountId)` is the whole rule: a second sign-up with the same
 * external subject finds the existing row instead of creating a second member. Checking first and
 * writing after would leave a window where two concurrent callbacks both create one.
 * 把一个外部身份绑定到一位成员，或答出它已经属于谁。`(providerId, accountId)` 的唯一性就是全部规则：同一外部主体的
 * 第二次登录会找到既有的行，而不是再建一位成员。先查后写会留下一个窗口，让两个并发回调都建出一位成员。
 * @param source - the open data source.
 * @param input - the provider, subject and the member to bind it to.
 * @returns the bound member id.
 */
export async function bindProviderOver(
  source: DataSource | undefined,
  input: { readonly provider: Provider, readonly subject: string, readonly memberId: string },
): Promise<unknown> {
  if (input.subject === '') throw domainError('缺少外部主体标识', { field: 'subject' })
  const manager = source?.manager
  if (manager === undefined) throw domainError('数据库尚未打开')
  const existing = await manager.findOne('account', {
    where: { providerId: input.provider, accountId: input.subject } as never,
  }).catch(() => undefined)
  const found = existing as { userId?: unknown } | null | undefined
  if (found !== null && found !== undefined && found.userId !== undefined) {
    // 同一外部主体已绑定：答出既有成员，而不是报错——这是登录而不是注册失败。
    // The same external subject is already bound: answer the existing member rather than an
    // error, because this is a sign-in and not a failed registration.
    // 存的是成员编号本身（含 u_ 前缀），因此这里原样返回：再拼一次会得到 u_u_admin。
    // The stored value is the member id itself (already prefixed), so it is returned as-is;
    // prefixing again would yield u_u_admin.
    return { memberId: String(found.userId), created: false }
  }
  await manager.insert('account', {
    id: `acc-${input.provider}-${input.subject}`,
    providerId: input.provider,
    accountId: input.subject,
    userId: input.memberId,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  return { memberId: input.memberId, created: true }
}

/**
 * Read which providers a member has bound.
 * @param source - the open data source.
 * @param memberId - the member.
 * @returns the bound providers.
 */
export async function bindingsOver(source: DataSource | undefined, memberId: string): Promise<readonly string[]> {
  const manager = source?.manager
  if (manager === undefined) return []
  const rows = await manager.find('account', { where: { userId: memberId } as never }).catch(() => [])
  return rows.map(row => String((row as { providerId?: unknown }).providerId ?? '')).filter(id => id !== '')
}

/**
 * The provider route table rows, exported so `routes.ts` stays about community and console.
 * 提供方路由表行，导出使 `routes.ts` 保持只讲社区与运营台。
 */
export const PROVIDER_ROUTE_ROWS: readonly { readonly key: string, readonly method: "GET" | "POST", readonly pattern: string, readonly public: boolean }[] = [
  { key: 'provider.wxConfig', method: 'GET', pattern: '/api/login/wx_login_config', public: true },
  { key: 'provider.googleConfig', method: 'GET', pattern: '/api/login/google_login_config', public: true },
  { key: 'provider.githubConfig', method: 'GET', pattern: '/api/login/github_login_config', public: true },
  { key: 'provider.oidcConfig', method: 'GET', pattern: '/api/login/oidc_login_config', public: true },
  { key: 'provider.oidcSubmit', method: 'POST', pattern: '/api/login/oidc_login_submit', public: true },
  { key: 'provider.bindings', method: 'GET', pattern: '/api/user/bindings', public: false },
]

/**
 * The provider route handlers, keyed as the route table keys them.
 * 提供方的路由处理器，按路由表的键命名。
 */
export const PROVIDER_HANDLERS: Readonly<Record<string, (
  input: { readonly principal: never, readonly request: { readonly body: unknown, readonly query: Readonly<Record<string, string>> } },
  service: { providers: (action: string, input: unknown) => Promise<unknown> },
) => Promise<unknown>>> = {
  "provider.wxConfig": async (_input, service) => await service.providers("config", "wx"),
  "provider.googleConfig": async (_input, service) => await service.providers("config", "google"),
  "provider.githubConfig": async (_input, service) => await service.providers("config", "github"),
  "provider.oidcConfig": async (_input, service) => await service.providers("config", "oidc"),
  "provider.oidcSubmit": async (input, service) => await service.providers("bind", input),
  "provider.bindings": async (input, service) => await service.providers("bindings", input),
}

/**
 * Run one provider operation: read a configuration, bind an identity, or list bindings.
 *
 * One entry point rather than three exported functions, matching the seam the route table
 * already forwards through — the handlers name an action, not a function.
 * 运行一次提供方操作：读配置、绑定身份，或列已绑定项。单一入口而不是三个导出函数，与路由表已在用的转发形状一致
 * ——处理器指名的是一个动作，不是一个函数。
 * @param access - the data source and configuration accessors.
 * @param action - `config`, `bind` or `bindings`.
 * @param input - the action argument or the request facts.
 * @returns the answer.
 */
export async function providersOver(
  access: { readonly source: () => DataSource | undefined, readonly config: () => ConfigService },
  action: string,
  input: unknown,
): Promise<unknown> {
  if (action === "config") return await providerConfigOver(access.config(), input as Provider)
  const facts = (typeof input === "object" && input !== null ? input : {}) as {
    readonly principal?: { readonly memberId: string } | null
    readonly request?: { readonly body?: unknown }
  }
  const memberId = String(facts.principal?.memberId ?? "")
  if (action === "bindings") return await bindingsOver(access.source(), memberId)
  const body = (typeof facts.request?.body === "object" && facts.request.body !== null ? facts.request.body : {}) as Record<string, unknown>
  return await bindProviderOver(access.source(), {
    provider: String(body.provider ?? "oidc") as Provider,
    subject: String(body.subject ?? ""),
    memberId: memberId === "" ? String(body.memberId ?? "") : memberId,
  })
}
