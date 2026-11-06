/**
 * The member account routes: everything auth-core already implements, exposed at the paths
 * `api.md` promises.
 *
 * auth-core owns credentials, sessions and third-party bindings; re-implementing any of it here
 * would create a second source of truth for "who may sign in". So this module is a **mapping**
 * from the design's paths to auth-core's embedded api face, plus the session header forwarding
 * that makes auth-core see the same caller the forum sees.
 *
 * 成员账号路由：auth-core 已经实现的全部能力，暴露在 `api.md` 承诺的路径上。
 *
 * auth-core 拥有凭据、会话与第三方绑定；在这里重新实现其中任何一项，都会为「谁能登录」造出第二个事实来源。因此本模块是一份
 * **映射**：从设计的路径到 auth-core 的内嵌 api 面，外加把会话头转发过去，使 auth-core 看到的调用方与论坛看到的是同一个。
 *
 * @module @veren/forum/account-routes
 */

import type { ConfigService } from '@veren/forum-config'
import type { DataSource } from '@veren/orm'
import type { Auth } from '@veren/auth-core'
import { createAuth, createOrmAdapter, getAuthTables } from '@veren/auth-core'
import { domainError } from '@veren/forum-domain'
import { grantDefaultRole } from './member-grant.ts'

/** One account operation, named as auth-core's api face names it. 一项账号操作，按 auth-core 的 api 面命名。 */
export interface AccountRoute {
  /** The design's path (`api.md`). 设计的路径。 */
  readonly path: string
  readonly method: 'GET' | 'POST'
  /** The auth-core api key this path forwards to. 该路径转发到的 auth-core api 键。 */
  readonly apiKey: string
  /** The request-body fields forwarded, when the endpoint takes a body. 转发过去的请求体字段。 */
  readonly fields?: readonly string[]
}

/**
 * Every account route the forum exposes.
 *
 * Kept as data so the mapping is auditable in one screen: a path with no api key is a route
 * that silently does nothing, and this table makes such a gap visible.
 * 写成数据，使映射可以在一屏内审阅：没有 api 键的路径就是一条静默无作为的路由，而这张表让这类缺口可见。
 */
export const ACCOUNT_ROUTES: readonly AccountRoute[] = [
  { path: '/api/user/update_avatar', method: 'POST', apiKey: 'updateUser', fields: ['image'] },
  { path: '/api/user/set_username', method: 'POST', apiKey: 'updateUser', fields: ['name'] },
  { path: '/api/user/set_email', method: 'POST', apiKey: 'changeEmail', fields: ['newEmail'] },
  { path: '/api/user/set_password', method: 'POST', apiKey: 'changePassword', fields: ['currentPassword', 'newPassword'] },
  { path: '/api/user/update_password', method: 'POST', apiKey: 'changePassword', fields: ['currentPassword', 'newPassword'] },
  { path: '/api/user/send_verify_email', method: 'POST', apiKey: 'sendVerificationEmail', fields: ['email', 'callbackURL'] },
  { path: '/api/user/verify_email', method: 'GET', apiKey: 'verifyEmail' },
  { path: '/api/login/signup', method: 'POST', apiKey: 'signUpEmail', fields: ['email', 'password', 'name'] },
  { path: '/api/login/signin', method: 'POST', apiKey: 'signInEmail', fields: ['email', 'password'] },
  { path: '/api/login/signout', method: 'POST', apiKey: 'signOut' },
]

/**
 * The api keys `@veren/auth-core` actually exposes, spelled out so a mapping typo fails a test.
 *
 * Duplicating the list is the point rather than a smell: auth-core's api face is built at
 * assembly time, so a test cannot enumerate it without a database. Writing the keys down here
 * means a rename on the auth-core side breaks this test instead of silently disabling an account
 * route on the real host.
 * `@veren/auth-core` 真正暴露的 api 键，明确写出来，使映射里的拼写错误在测试里失败。
 *
 * 这里复写这份清单是刻意的而不是坏味道：auth-core 的 api 面在装配时构造，测试不连数据库就无法枚举它。把键写在这里，
 * auth-core 一侧改名会让本测试失败，而不是在真机上静默地让一条账号路由失效。
 */
export const AUTH_API_KEYS: readonly string[] = [
  'getSession', 'signOut', 'listSessions', 'revokeSession', 'revokeSessions', 'revokeOtherSessions',
  'updateSession', 'signUpEmail', 'signInEmail', 'changePassword', 'requestPasswordReset',
  'verifyPassword', 'updateUser', 'changeEmail', 'sendVerificationEmail', 'verifyEmail',
  'listAccounts', 'unlinkAccount',
]

/** The route key the API table uses for each design path. API 表为每条设计路径使用的路由键。 */
export const ACCOUNT_KEYS: Readonly<Record<string, string>> = {
  '/api/user/update_avatar': 'user.updateAvatar',
  '/api/user/set_username': 'user.setUsername',
  '/api/user/set_email': 'user.setEmail',
  '/api/user/set_password': 'user.setPassword',
  '/api/user/update_password': 'user.updatePassword',
  '/api/user/send_verify_email': 'user.sendVerifyEmail',
  '/api/user/verify_email': 'user.verifyEmail',
  '/api/login/signup': 'login.signup',
  '/api/login/signin': 'login.signin',
  '/api/login/signout': 'login.signout',
}

/**
 * The route-table rows for the account end, so `routes.ts` stays about community and console.
 *
 * `public` is written per row rather than derived: sign-up, sign-in and the e-mail verification
 * link are how a caller *obtains* a session, so they must answer before one exists.
 * 账号端的路由表行，使 `routes.ts` 保持只讲社区与运营台。`public` 逐行写出而不是推导：注册、登录与邮箱验证链接正是
 * 调用方**取得**会话的方式，因此它们必须在会话存在之前就能应答。
 */
export const ACCOUNT_ROUTE_ROWS: readonly { readonly key: string, readonly method: 'GET' | 'POST', readonly pattern: string, readonly public: boolean }[] =
  ACCOUNT_ROUTES.map(route => ({
    key: ACCOUNT_KEYS[route.path] ?? route.path,
    method: route.method,
    pattern: route.path,
    public: route.path === '/api/login/signup' || route.path === '/api/login/signin' || route.path === '/api/user/verify_email',
  }))

/**
 * One forwarder per account route key, generated instead of written ten times.
 *
 * Ten copies of the same three-line lambda is not clarity, it is ten places to forget to update.
 * 每个账号路由键一个转发器，由生成而不是手写十遍。同一段三行 lambda 抄十份不是清晰，是十个忘了改的地方。
 */
export const ACCOUNT_FORWARDERS: Readonly<Record<string, (
  input: { readonly request: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> } },
  service: { account: (key: string, input: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> }) => Promise<unknown> },
) => Promise<unknown>>> = Object.fromEntries(
  Object.values(ACCOUNT_KEYS).map(key => [key, async (
    input: { readonly request: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> } },
    service: { account: (key: string, input: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> }) => Promise<unknown> },
  ) => await service.account(key, {
    headers: input.request.headers, body: input.request.body, query: input.request.query,
  })]),
)

/**
 * Build the auth assembly over the site's data source.
 *
 * The same `DataSource` the forum uses, so an account and its profile live in one database and
 * one transaction scope — the arrangement the whole design rests on.
 * 在站点数据源之上构建认证装配。与论坛是同一个 `DataSource`，因此账号与它的资料活在同一个数据库、同一个事务范围里——正是
 * 整个设计赖以成立的那件事。
 * @param source - the open data source.
 * @param config - the configuration service.
 * @returns the assembly, or `undefined` when the database is not open.
 */
export async function buildAuth(source: DataSource | undefined, config: ConfigService): Promise<Auth | undefined> {
  if (source === undefined) return undefined
  void config
  return await createAuth({
    adapter: createOrmAdapter(source, getAuthTables({})),
    options: forumAuthOptions(source),
  })
}

/**
 * The auth options this site assembles with.
 *
 * E-mail + password sign-in is off by default in auth-core and has to be switched on
 * explicitly; otherwise every sign-in answers "Sign-in is not enabled.", which is a
 * configuration fact rather than an error.
 * 本站点装配认证所用的选项。
 *
 * auth-core 的邮箱密码登录默认关闭，必须显式打开——否则每一次登录都会被回成「Sign-in is not enabled.」，
 * 而那是配置事实，不是错误。
 * @param source - the open data source, read by the sign-up hook.
 * @returns the options.
 */
function forumAuthOptions(source: DataSource): Parameters<typeof createAuth>[0]['options'] {
  return {
    appName: 'forum',
    baseURL: 'http://127.0.0.1',
    emailAndPassword: { enabled: true, autoSignIn: true },
    databaseHooks: { user: { create: { before: async data => await grantOnCreate(source, data) } } },
  }
}

/**
 * Grant the default role to a user that is about to be created.
 *
 * The grant lives on the create hook rather than after the sign-up route so it shares one chain
 * with session creation: there is no window where the user exists and the role does not.
 * 给即将被创建的账号授予默认角色。授权挂在创建钩子上而不是注册路由之后，使它与会话创建处在同一条链上：不存在
 * 「用户已建、角色未给」的中间态。
 * @param source - the open data source.
 * @param data - the user row being created.
 * @returns the same data, unchanged.
 */
async function grantOnCreate(source: DataSource, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  await grantDefaultRole(source, String(data.id ?? ''), String(data.email ?? ''))
  return data
}

/**
 * Forward one account request to auth-core's api face.
 *
 * The caller's headers travel with the call so auth-core resolves the same session the forum
 * already resolved: passing only the body would make every account operation look anonymous.
 * 把一次账号请求转发到 auth-core 的 api 面。调用方的请求头随调用一起走，使 auth-core 解析出论坛已经解析出的同一个会话：
 * 只传请求体的话，每个账号操作看起来都会是匿名调用。
 * @param auth - the assembly.
 * @param route - which account operation.
 * @param input - the request facts.
 * @returns what auth-core answered.
 */
export async function forwardAccount(
  auth: Auth,
  route: AccountRoute,
  input: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> },
): Promise<unknown> {
  const call = auth.api[route.apiKey]
  if (call === undefined) throw domainError('该账号操作尚未接线')
  const fields = typeof input.body === 'object' && input.body !== null
    ? input.body as Record<string, unknown>
    : {}
  const kept: Record<string, unknown> = route.fields === undefined
    ? {}
    : Object.fromEntries(route.fields.filter(field => Object.hasOwn(fields, field)).map(field => [field, fields[field]]))
  // 查询参数同样转发：`verify-email` 的令牌就带在查询串里。
  // Query parameters are forwarded too: `verify-email`'s token rides the query string.
  const query: Record<string, string> = { ...input.query }
  try {
    return await call({ headers: input.headers, body: route.method === 'POST' ? kept : undefined, query } as never)
  } catch (error: unknown) {
    // auth-core 用 `APIError` 表达拒绝，论坛用 `ForumError`。两个形状不互通，若不在这里转换，一次密码错误就会被
    // 信封兜底成「服务器内部错误」——把正常的认证失败伪装成故障。
    // auth-core expresses a refusal as `APIError`, the forum as `ForumError`. The shapes do not
    // interoperate, and without this translation the envelope falls back to "internal error",
    // dressing a routine authentication failure up as an outage.
    throw translateAuthError(error)
  }
}

/**
 * Translate an auth-core rejection into the forum's own error shape.
 *
 * The mapping is deliberately coarse: the forum's codes are a small closed set, and what matters
 * to a client is *which class* of refusal it hit — sign in again, fix the request, or wait.
 * 把 auth-core 的拒绝转换成论坛自己的错误形状。映射刻意粗粒度：论坛的错误码是一个很小的闭集，而客户端真正需要知道的是
 * 它撞上了**哪一类**拒绝——重新登录、修请求、还是等一等。
 * @param error - the thrown value.
 * @returns the forum error to throw.
 */
function translateAuthError(error: unknown): unknown {
  const status = (error as { status?: unknown, statusCode?: unknown }).status
    ?? (error as { statusCode?: unknown }).statusCode
  const message = error instanceof Error ? error.message : '认证服务拒绝了这次请求'
  if (status === 401 || status === 403) return domainError('请重新登录')
  if (status === 429) return domainError('操作过于频繁，请稍后再试')
  return domainError(message)

}
