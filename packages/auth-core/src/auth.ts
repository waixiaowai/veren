/**
 * 装配入口：`createAuth` 交付 `{ handler, api, context }`。
 * HTTP 路由与 `auth.api.*` 内嵌调用共用同一条钩子管线（§3.14）——两条入口
 * 的 before/after 时序完全一致。api 面按端点键生成，携带
 * `returnHeaders` / `asResponse` 形态开关；SERVER_ONLY 端点只出现在 api 面。
 *
 * The assembly entry: `createAuth` delivers `{ handler, api, context }`.
 * HTTP routes and `auth.api.*` embedded calls share one hook pipeline
 * (§3.14) — identical before/after timing on both entries. The api face is
 * keyed by endpoint key with `returnHeaders` / `asResponse` switches;
 * SERVER_ONLY endpoints appear only in the api face.
 *
 * @module @veren/auth-core/auth
 */

import { APIError } from './diagnostics/api-error.ts'
import type { AuthContext, CreateAuthContextInput } from './context/auth-context.ts'
import { createAuthContext } from './context/auth-context.ts'
import { buildRouteTable, createAuthEndpoint, matchRoute } from './endpoint/endpoint.ts'
import type { AuthEndpoint } from './endpoint/endpoint.ts'
import type { EndpointContext, EndpointTable, Middleware } from './endpoint/endpoint-types.ts'
import { dispatchAuthEndpoint, errorWithHeaders } from './endpoint/dispatch.ts'
import { createRequestHandler } from './endpoint/handler.ts'
import { collectHooksForRoute } from './endpoint/embedded.ts'
import { baseRoutes } from './routes/ok-error.ts'
import { sessionRoutes } from './routes/session-routes.ts'
import { credentialRoutes } from './routes/credential-routes.ts'
import { identityRoutes } from './routes/identity-routes.ts'

/** 核心端点全集（插件端点由装配域按键合并）。 / The core endpoint set (plugin endpoints merge by key in the context domain). */
const CORE_ENDPOINTS: readonly AuthEndpoint[] = [...sessionRoutes, ...credentialRoutes, ...identityRoutes]

/** 装配产物。 / The assembly product. */
export interface Auth {
  /** 共享上下文（只读；请求派生走克隆体）。 / The shared context (read-only; requests derive clones). */
  context: AuthContext
  /** HTTP 请求处理器。 / The HTTP request handler. */
  handler: (request: Request) => Promise<Response>
  /** 服务端内嵌调用面：`auth.api.<key>`。 / The embedded call face: `auth.api.<key>`. */
  api: Record<string, (input: EmbeddedInput) => Promise<unknown>>
  /** 路由表（诊断/自检用）。 / The route table (for diagnostics/self-check). */
  router: EndpointTable
}

/** 内嵌调用输入（§3.14）。 / The embedded call input (§3.14). */
export interface EmbeddedInput {
  body?: unknown
  query?: unknown
  headers?: Headers
  /** 以请求头身份参与校验与会话解析。 / Participate in validation and session resolution as request headers. */
  returnHeaders?: boolean
  asResponse?: boolean
}

/** 组装全部端点与路由表。 / Assemble all endpoints and the route table. */
function assembleRouter(context: AuthContext): EndpointTable {
  return buildRouteTable(context, CORE_ENDPOINTS, baseRoutes)
}

/** 构建单条路由的请求处理器（HTTP 与内嵌共用）。 / Build one route's request handler (shared by HTTP and embedded). */
function routeDispatcher(context: AuthContext, table: EndpointTable) {
  return async (routePath: string, request: Request, input: EmbeddedInput): Promise<unknown> => {
    const match = matchRoute(table, request.method, routePath)
    if (match === null || match.endpoint.metadata?.SERVER_ONLY === true) {
      throw APIError.code('NOT_FOUND', 'Route not found.', 'NOT_FOUND')
    }
    const ctx = endpointContextOf(context, routePath, request, input, match.params)
    const hooks = collectHooksForRoute(context, routePath)
    try {
      await runEndpointUse(ctx, match.endpoint.use)
      const dispatched = await dispatchAuthEndpoint(ctx, hooks, match.endpoint.handler, input)
      return input.returnHeaders === true || input.asResponse === true ? dispatched : dispatched.response
    } catch (error) {
      throw errorWithHeaders(error, ctx)
    }
  }
}

/**
 * Build the endpoint context for one call, reading body, query and headers off the input.
 * 为一次调用构造端点上下文，从输入里读出正文、查询与请求头。
 * @param context - the shared auth context (cloned per call).
 * @param routePath - the endpoint path.
 * @param request - the synthesized request.
 * @param input - the embedded input.
 * @param params - the matched path parameters.
 * @returns the context.
 */
function endpointContextOf(
  context: AuthContext,
  routePath: string,
  request: Request,
  input: EmbeddedInput,
  params: Record<string, string>,
): EndpointContext {
  const url = new URL(request.url)
  const asRecord = (value: unknown): Record<string, unknown> =>
    value !== undefined && typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  return {
    path: routePath,
    params,
    body: asRecord(input.body),
    query: input.query !== undefined && typeof input.query === 'object' ? asRecord(input.query) : Object.fromEntries(url.searchParams),
    headers: input.headers ?? new Headers(),
    request,
    setHeader: () => undefined,
    redirect: () => {
      throw new Error('redirects are unsupported in embedded calls')
    },
    context: cloneEmbeddedContext(context),
  }
}

/**
 * Run an endpoint's own middleware chain before dispatch.
 *
 * `handleUpdateUser` and its peers read `ctx.context.session` directly, and only
 * `sessionMiddleware` fills it. The HTTP face gets this from `runMiddlewares`; the embedded
 * face used to skip it entirely, so every session-requiring embedded call failed with "a
 * valid session is required" even though the caller carried a valid cookie.
 * 分派前运行端点自己的中间件链。
 *
 * `handleUpdateUser` 这类处理器直接读 `ctx.context.session`，而只有 `sessionMiddleware` 会填充它。HTTP 面由
 * `runMiddlewares` 负责这一步；内嵌面过去完全跳过，于是每个要求会话的内嵌调用都以「需要有效会话」失败——尽管调用方带着
 * 有效 cookie。
 * @param ctx - the endpoint context.
 * @param middleware - the endpoint's own middleware list.
 */
async function runEndpointUse(ctx: EndpointContext, middleware: readonly Middleware[] | undefined): Promise<void> {
  for (const each of middleware ?? []) await each(ctx)
}

/** 内嵌调用的请求期克隆体（与 HTTP 同构，决策 2）。 / The embedded clone (same shape as HTTP, decision 2). */
function cloneEmbeddedContext(context: AuthContext): EndpointContext['context'] {
  const clone = Object.create(Object.getPrototypeOf(context), Object.getOwnPropertyDescriptors(context)) as EndpointContext['context']
  clone.session = null
  clone.returned = undefined
  clone.responseHeaders = new Headers()
  return clone
}

/**
 * 装配认证实例。插件端点先按键合并进共享上下文，再随路由表参与匹配。
 * / Assemble the auth instance. Plugin endpoints merge into the shared
 * context by key first, then join route matching through the table.
 */
export async function createAuth(input: CreateAuthContextInput): Promise<Auth> {
  const context = await createAuthContext(input)
  const router = assembleRouter(context)
  const dispatch = routeDispatcher(context, router)
  const api: Record<string, (input: EmbeddedInput) => Promise<unknown>> = {}
  for (const [key, endpoint] of Object.entries(router)) {
    const routePath = endpoint.path
    api[apiMethodKey(endpoint.path)] = async (input: EmbeddedInput) => {
      const url = new URL(`${context.baseURL}${routePath}`)
      const request = new Request(url, { method: endpoint.method, headers: input.headers ?? new Headers() })
      // 端点级中间件必须在这里跑一遍：HTTP 面由 `runMiddlewares` 负责，内嵌面若跳过，任何要求会话的端点
      // （`updateUser`、`changePassword`、`listSessions` …）都会以「需要有效会话」拒绝，尽管调用方明明带着 cookie。
      // 这条差异曾让整组账号操作在论坛里全部失败，而 auth-core 自己的 HTTP 面完全正常。
      // Endpoint-level middleware has to run here too: the HTTP face gets it from `runMiddlewares`,
      // and an embedded call that skipped it made every session-requiring endpoint answer
      // "a valid session is required" even though the caller carried a valid cookie.
      return dispatch(routePath, request, input)
    }
  }
  return { context, handler: createRequestHandler(context, router), api, router }
}

/** api 键的驼峰化（`/sign-in/email` → `signInEmail`）。 / Camelize the api key (`/sign-in/email` → `signInEmail`). */
function apiMethodKey(key: string): string {
  const camel = key
    .split(/[/-]/)
    .filter((part) => part !== '')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
  return camel.charAt(0).toLowerCase() + camel.slice(1)
}

/** 端点构造器的再导出（插件作者用）。 / Re-export the endpoint constructor (for plugin authors). */
export { createAuthEndpoint }
