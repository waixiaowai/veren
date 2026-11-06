/**
 * The identity seams `@veren/forum-account` asks for, answered from auth-core's tables.
 *
 * auth-core owns credentials, sessions and the user row; the forum owns profiles and
 * roles. This module is the bridge and nothing more: it reads a session cookie, resolves
 * it to auth-core's user, and reads the member's role joins. No rule of its own lives
 * here — which is why `resolvePrincipal` in the account package still owns every
 * decision about what a principal means.
 *
 * auth-core 拥有凭据、会话与用户行；论坛拥有资料与角色。本模块只是那座桥，别无其他：它读会话 cookie、解析到 auth-core
 * 的用户、再读成员的角色的关联。这里没有任何自己的规则——正因如此，账户包里的 `resolvePrincipal` 仍然拥有「主体是什么
 * 意义」的每一个决定。
 *
 * @module @veren/forum/auth-gateway
 */

import type { EntityManager } from '@veren/orm'
import type { AuthGateway, AuthUser, RoleSeam } from '@veren/forum-account'
import type { MemberId } from '@veren/forum-domain'

/**
 * The auth-core entity names, which are the model names and not the table names.
 *
 * `createAuthEntities` registers each schema with `name: model`, and the models are the
 * lower-case `user` and `session`; the table names happen to be the same here, but the
 * entity manager resolves the *model* name, and using the capitalised forum convention
 * would throw `EntityMetadataNotFoundError`.
 * auth-core 的实体名，即模型名而不是表名。`createAuthEntities` 用 `name: model` 注册每个 schema，模型是小写的
 * `user` 与 `session`；这里表名恰好相同，但 entity manager 解析的是**模型**名，用论坛那套首字母大写的约定会抛
 * `EntityMetadataNotFoundError`。
 */
const AUTH_ENTITY = { user: 'user', session: 'session' } as const

/**
 * The session cookie auth-core sets.
 *
 * Read from auth-core's own naming rule rather than invented: it composes
 * `<prefix>.session_token` and defaults the prefix to `auth`, so the name is
 * `auth.session_token`. Getting this wrong is silent — every visitor simply becomes a
 * guest — which is exactly what happened on the first attempt at this proof.
 * auth-core 设置的会话 cookie。按 auth-core 自己的命名规则而不是臆造：它拼成 `<prefix>.session_token`，前缀默认
 * `auth`，因此名字是 `auth.session_token`。写错它是静默的——每个访问者都只是变成访客——这正是第一次证明时发生的事。
 */
export const DEFAULT_SESSION_COOKIE = 'auth.session_token'

/**
 * Build the auth gateway over the site's data source.
 *
 * One query answers the whole question: the session row carries `expires_at`, and the
 * user row carries the email verification state the principal needs. They are joined by
 * the token, which is what the cookie holds.
 * 在站点数据源之上构建认证网关。
 *
 * 一条查询回答整个问题：会话行携带 `expires_at`，用户行携带主体需要的邮箱验证状态。两者由 cookie 持有的 token 连接。
 * @param source - the open data source.
 * @param now - the clock.
 * @param cookieName - the session cookie's name.
 * @returns the gateway.
 */
export function createAuthGateway(options: {
  readonly source: () => EntityManager | undefined
  readonly now: () => number
  readonly cookieName?: string
}): AuthGateway {
  const cookieName = options.cookieName ?? DEFAULT_SESSION_COOKIE
  return {
    userOf: async headers => await resolveUser(headers, cookieName, options.source, options.now()),
  }
}

/**
 * Resolve the session cookie to an auth-core user.
 *
 * A missing or expired session is `null`, not an error: every public route calls this and
 * simply receives "no one". An expired session is deleted on sight, which is how the
 * table stops accumulating dead rows.
 * 把会话 cookie 解析成 auth-core 用户。缺失或过期的会话是 `null` 而不是错误：每个公开路由都会调用它，只是得到
 * 「没有人」。过期会话会被就地删除，这正是表里不再堆积死行的原因。
 * @param headers - the request headers.
 * @param cookieName - the session cookie's name.
 * @param source - the entity manager source.
 * @param now - the clock.
 * @returns the user, or `null`.
 */
async function resolveUser(
  headers: Headers,
  cookieName: string,
  source: () => EntityManager | undefined,
  now: number,
): Promise<AuthUser | null> {
  const token = readCookie(headers.get('cookie'), cookieName)
  if (token === null) return null
  const manager = source()
  if (manager === undefined) return null
  const session = await manager.findOne(AUTH_ENTITY.session, { where: { token } as never })
  await probeIdentity(headers, cookieName, token, session, manager)
  if (session === null || session === undefined) return null
  if (!(await sessionIsLive(manager, session, token, now))) return null
  return await userOf(manager, session)
}

/**
 * Log what the identity seam actually saw, when the developer asks for it.
 *
 * Three different causes all surface as a 401 — no token from the cookie, no session row, an
 * expired session — and this probe is what tells them apart.
 * 在开发者要求时记录身份接缝到底看到了什么。
 *
 * 三种不同的原因都会表现为 401——cookie 没解出 token、查不到会话行、会话已过期——而本探针正是分辨它们的东西。
 * @param headers - the request headers.
 * @param cookieName - the session cookie name.
 * @param token - the token read from the cookie.
 * @param session - the session row, if any.
 * @param manager - the entity manager.
 */
async function probeIdentity(
  headers: Headers,
  cookieName: string,
  token: string,
  session: object | null | undefined,
  manager: EntityManager,
): Promise<void> {
  if (process.env.FORUM_DEBUG_IDENTITY !== '1') return
  process.stderr.write(`[forum] cookie=${String(headers.get('cookie'))} name=${cookieName} token=${token}\n`)
  process.stderr.write(`[forum] session row=${session === null || session === undefined ? 'none' : JSON.stringify(session)}\n`)
  const all = await manager.find(AUTH_ENTITY.session, { where: {} as never }).catch(() => [])
  process.stderr.write(`[forum] total session rows=${String(all.length)}\n`)
}

/**
 * Whether a session row has not yet expired, deleting it when it has.
 *
 * The ORM decodes a row into **entity property names** (`userId`, `expiresAt`), not table
 * columns, and `datetime` columns decode to a `Date` — `Number(...)` on one gives `NaN`, so the
 * instant is compared directly.
 * 会话行是否尚未过期；已过期则就地删除。
 *
 * ORM 把行解码成**实体属性名**（`userId`、`expiresAt`）而不是表列名，且 `datetime` 列解码为 `Date`——对它做
 * `Number(...)` 会得到 `NaN`，因此直接比较时刻。
 * @param manager - the entity manager.
 * @param session - the session row.
 * @param token - its token, for the deletion.
 * @param now - the current instant.
 * @returns true when the session may be used.
 */
async function sessionIsLive(manager: EntityManager, session: object, token: string, now: number): Promise<boolean> {
  const expiresAt = (session as { expiresAt?: unknown }).expiresAt
  const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(String(expiresAt ?? ''))
  if (Number.isFinite(expiresMs) && expiresMs >= now) return true
  await manager.delete(AUTH_ENTITY.session, { token } as never).catch(() => undefined)
  return false
}

/**
 * Read the user a session belongs to.
 * @param manager - the entity manager.
 * @param session - the session row.
 * @returns the user, or `null` when the row is gone.
 */
async function userOf(manager: EntityManager, session: object): Promise<AuthUser | null> {
  const userId = String((session as { userId?: unknown }).userId)
  const user = await manager.findOne(AUTH_ENTITY.user, { where: { id: userId } as never })
  if (user === null || user === undefined) return null
  const stored = user as { id?: unknown, name?: unknown, email?: unknown, emailVerified?: unknown }
  return {
    id: String(stored.id),
    name: String(stored.name ?? ''),
    email: String(stored.email ?? ''),
    emailVerified: Boolean(stored.emailVerified),
  }
}

/**
 * Read one cookie out of a `Cookie` header.
 *
 * Hand-parsed because Node's `Headers` carries the raw string and there is no cookie jar
 * in a server context. A malformed pair is skipped rather than throwing: one bad cookie
 * must not take the whole request down.
 * 从 `Cookie` 头里读一个 cookie。手工解析，因为 Node 的 `Headers` 携带原始字符串，而服务端上下文里没有 cookie 仓库。
 * 畸形的键值对被跳过而不是抛错：一个坏 cookie 不该拖垮整个请求。
 * @param header - the header value.
 * @param name - the cookie name.
 * @returns the value, or `null`.
 */
export function readCookie(header: string | null, name: string): string | null {
  if (header === null || header === '') return null
  for (const pair of header.split(';')) {
    const index = pair.indexOf('=')
    if (index < 0) continue
    if (pair.slice(0, index).trim() !== name) continue
    return decodeURIComponent(pair.slice(index + 1).trim())
  }
  return null
}

/**
 * Build the role seam over the site's role joins.
 *
 * Grants are read per request rather than cached, because the console changes roles and
 * a cached grant set is a permission that outlives its revocation.
 * 在站点的角色关联之上构建角色接缝。授权按请求读取而不是缓存，因为运营台会改角色，而缓存下来的授权集就是一条活得比撤销更久的
 * 权限。
 * @param source - the entity manager source.
 * @returns the seam.
 */
export function createRoleSeam(source: () => EntityManager | undefined): RoleSeam {
  return {
    grants: async (memberId: MemberId) => await readGrants(source, String(memberId)),
  }
}

/**
 * Read one member's active role codes and their permission codes.
 * @param source - the entity manager source.
 * @param memberId - the member.
 * @returns the codes.
 */
async function readGrants(
  source: () => EntityManager | undefined,
  memberId: string,
): Promise<{ readonly roles: readonly string[], readonly permissions: readonly string[] }> {
  const manager = source()
  if (manager === undefined) return { roles: [], permissions: [] }
  const links = await manager.find('MemberRole', { where: { member_id: memberId } as never })
  const roleIds = links.map(link => String((link as { role_id?: unknown }).role_id ?? '')).filter(id => id !== '')
  if (roleIds.length === 0) return { roles: [], permissions: [] }
  const roles: string[] = []
  const permissions = new Set<string>()
  for (const roleId of roleIds) {
    const role = await manager.findOne('Role', { where: { id: roleId } as never })
    if (role === null || role === undefined) continue
    const stored = role as { code?: unknown, status?: unknown }
    // 只认启用中的角色：停用的角色是被撤销的权限，不该继续生效。
    // Only active roles count: a disabled role is a revoked grant and must stop applying.
    if (Number(stored.status ?? 0) !== 0) continue
    roles.push(String(stored.code ?? ''))
    const pairs = await manager.find('RolePermission', { where: { role_id: roleId } as never })
    for (const pair of pairs) {
      const permissionId = String((pair as { permission_id?: unknown }).permission_id ?? '')
      if (permissionId === '') continue
      const permission = await manager.findOne('Permission', { where: { id: permissionId } as never })
      const code = (permission as { code?: unknown } | undefined)?.code
      if (typeof code === 'string' && code !== '') permissions.add(code)
    }
  }
  return { roles, permissions: [...permissions] }
}

