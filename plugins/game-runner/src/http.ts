/**
 * The runner's small JSON surface: start a goal, read it, verify it by hand and
 * tick once. Every request resolves one principal with the same rule the character
 * service uses, so a goal's owner is the authenticated person and never a name the
 * request body supplies; run and goal records are readable only by their owner.
 *
 * 运行器的小型 JSON 面：启动目标、读取目标、手动验收与单次 tick。每个请求都用与角色服务相同的规则解析主体，
 * 因此目标的属主是已认证的人，绝不是请求体提供的名字；运行与目标记录只对其属主可读。
 *
 * @module @veren/game-runner/http
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { GameError, refuse, type Principal } from '@veren/game-character'
import type { GameRunnerService } from './service.ts'

/** The prefix every runner route lives under. 运行器路由的公共前缀。 */
export const RUNNER_HTTP_PREFIX = '/game/api'

/** One request as a handler sees it. 处理函数看到的一次请求。 */
interface RequestView {
  readonly params: Readonly<Record<string, string>>
  /** The query string, for read-only diagnostics. 查询串，供只读诊断使用。 */
  readonly query: Readonly<Record<string, string>>
  readonly principal: Principal
  /** The parsed JSON body of a POST; untrusted content. POST 的已解析 JSON 体；不可信内容。 */
  readonly body?: unknown
}

/** One tiny route. 一条小型路由。 */
interface Route {
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  /** The management plane may drive runs; a player may only read its own records. 管理面可驱动运行；玩家只能读自己的记录。 */
  readonly plane: 'management' | 'owner'
  readonly handle: (service: GameRunnerService, request: RequestView) => Promise<unknown>
}

/** The route table. 路由表。 */
const ROUTES: readonly Route[] = [
  { method: 'POST', pattern: '/goals', plane: 'owner', handle: async (service, req) => await service.start(goalInputOf(req)) },
  { method: 'POST', pattern: '/quests/:id/run', plane: 'owner', handle: questRun },
  { method: 'GET', pattern: '/goals/:id', plane: 'owner', handle: goalOf },
  { method: 'GET', pattern: '/runs/:id', plane: 'owner', handle: runOf },
  { method: 'POST', pattern: '/goals/:id/stop', plane: 'owner', handle: stopGoalOf },
  { method: 'POST', pattern: '/runs/:id/verify', plane: 'management', handle: async (service, req) => await service.verifyRun(req.params['id'] ?? '') },
  { method: 'POST', pattern: '/tick', plane: 'management', handle: async service => await service.dispatch() },
  { method: 'POST', pattern: '/replay', plane: 'management', handle: async service => ({ delivered: await service.replayOutbox() }) },
  { method: 'GET', pattern: '/plugin-facts', plane: 'management', handle: async (service, req) => await service.pluginFacts(req.query['package'] ?? '') },
]

/** Take one quest and dispatch its work as one durable command. 接取一份委托并作为一条持久命令派发其工作。 */
async function questRun(service: GameRunnerService, req: RequestView): Promise<unknown> {
  const owner = req.principal.canActForAny
    ? ownerOf(req, optionalText(req.body, 'createdBy'))
    : ownerOf(req, undefined)
  return await service.startQuestWork(owner, req.params['id'] ?? '', optionalText(req.body, 'workspace'))
}

/** Read one optional string field of an untrusted body. 读取不可信请求体的一个可选字符串字段。 */
function optionalText(body: unknown, key: string): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const value = (body as Readonly<Record<string, unknown>>)[key]
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** Refuse a private record whose owner is another person. 拒绝读取他人拥有的私有记录。 */function assertOwner(principal: Principal, owner: string): void {
  if (principal.canActForAny || owner === principal.personId) return
  throw refuse('GAME_NOT_OWNER', `${principal.personId} may not read the record of ${owner}`, { actor: owner })
}

/** Read one goal as its owner. 以属主身份读取一个目标。 */
async function goalOf(service: GameRunnerService, req: RequestView): Promise<unknown> {
  const goal = await service.kernel.goal(req.params['id'] ?? '')
  if (goal === undefined) return undefined
  assertOwner(req.principal, goal.createdBy)
  return goal
}

/**
 * Stop one goal as its owner (or any goal as the operator), releasing its runs and its
 * business claims. A delivered goal is refused rather than erased.
 * 以属主身份停止一个目标（操作者可停任意目标），释放其运行与业务认领。已交付的目标被拒绝而不是被抹除。
 * @param service - the runner service.
 * @param req - the authenticated request.
 * @returns the stopped goal, its runs and the released business keys.
 */
async function stopGoalOf(service: GameRunnerService, req: RequestView): Promise<unknown> {
  const goalId = req.params['id'] ?? ''
  const goal = await service.kernel.goal(goalId)
  if (goal === undefined) throw refuse('GAME_NOT_FOUND', `no goal ${goalId}`, { goalId })
  assertOwner(req.principal, goal.createdBy)
  return await service.stopGoal(goalId, optionalText(req.body, 'reason') ?? 'stopped by its owner')
}

/** Read one run only through the goal that owns it. 只通过拥有它的目标读取一次运行。 */
async function runOf(service: GameRunnerService, req: RequestView): Promise<unknown> {
  const run = await service.kernel.run(req.params['id'] ?? '')
  if (run === undefined) return undefined
  await requireOwnerOfRun(service, req.principal, run.goalId)
  return run
}

/** Refuse a run whose goal belongs to another person. 拒绝读取目标属于他人的运行。 */
async function requireOwnerOfRun(service: GameRunnerService, principal: Principal, goalId: string): Promise<void> {
  const goal = await service.kernel.goal(goalId)
  if (goal === undefined) throw refuse('GAME_NOT_FOUND', `no goal ${goalId}`, { goalId })
  assertOwner(principal, goal.createdBy)
}

/**
 * Read the goal fields out of an untrusted body, with the owner fixed by the
 * authenticated principal.
 * @param req - the authenticated request.
 * @returns the start input.
 */
function goalInputOf(req: RequestView): Parameters<GameRunnerService['start']>[0] {
  const body = req.body
  if (typeof body !== 'object' || body === null) throw refuse('GAME_INVALID_INPUT', 'a goal body is required')
  const record = body as Readonly<Record<string, unknown>>
  const acceptance = record['acceptance']
  if (typeof record['title'] !== 'string' || typeof record['description'] !== 'string') {
    throw refuse('GAME_INVALID_INPUT', 'title and description are required')
  }
  if (!Array.isArray(acceptance) || acceptance.some(item => typeof item !== 'string')) {
    throw refuse('GAME_INVALID_INPUT', 'acceptance must be a string array')
  }
  const optional = (key: string): string | undefined => {
    const value = record[key]
    return typeof value === 'string' && value !== '' ? value : undefined
  }
  const budgetVc = integerOf(record, 'budgetVc')
  const budgetTokens = integerOf(record, 'budgetTokens')
  const maxRuns = integerOf(record, 'maxRuns')
  const createdBy = ownerOf(req, optional('createdBy'))
  return {
    title: record['title'], description: record['description'], acceptance, createdBy,
    ...optional('workspace') === undefined ? {} : { workspace: optional('workspace') as string },
    ...optional('questId') === undefined ? {} : { questId: optional('questId') as string },
    ...optional('contractId') === undefined ? {} : { contractId: optional('contractId') as string },
    ...optional('projectId') === undefined ? {} : { projectId: optional('projectId') as string },
    ...budgetVc === undefined ? {} : { budgetVc },
    ...budgetTokens === undefined ? {} : { budgetTokens },
    ...maxRuns === undefined ? {} : { maxRuns },
  }
}

/**
 * The goal owner: the authenticated person; the operator may name one, a player may
 * not name anybody.
 * @param req - the authenticated request.
 * @param asked - the body's `createdBy`, if any.
 * @returns the owner the goal is created for.
 */
function ownerOf(req: RequestView, asked: string | undefined): string {
  if (!req.principal.canActForAny) {
    if (asked !== undefined && asked !== req.principal.personId) {
      throw refuse('GAME_NOT_OWNER', `${req.principal.personId} cannot create a goal for ${asked}`, { actor: asked, field: 'createdBy' })
    }
    return req.principal.personId
  }
  const owner = (asked ?? '').trim()
  if (owner === '') throw refuse('GAME_AUTH_REQUIRED', 'an operator must name the goal owner', { field: 'createdBy' })
  return owner
}

/** Read one optional non-negative integer field. 读取一个可选的非负整数字段。 */
function integerOf(record: Readonly<Record<string, unknown>>, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/** Split one pattern into its static and parameter segments. 把模式拆成静态段与参数段。 */
function segmentsOf(pattern: string): readonly string[] {
  return pattern.split('/').filter(segment => segment !== '')
}

/** Match one path against one pattern. 把路径与模式匹配。 */
function match(pattern: string, pathname: string): Readonly<Record<string, string>> | undefined {
  const wanted = segmentsOf(pattern)
  const actual = segmentsOf(pathname)
  if (wanted.length !== actual.length) return undefined
  const params: Record<string, string> = {}
  for (const [index, segment] of wanted.entries()) {
    const value = actual[index] ?? ''
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(value)
    else if (segment !== value) return undefined
  }
  return params
}

/** Whether one request arrived over TLS. 一次请求是否经 TLS 到达。 */
function secureRequest(req: IncomingMessage): boolean {
  return (req.socket as { readonly encrypted?: boolean }).encrypted === true
}

/** Read one request header as a string. 把一个请求头读成字符串。 */
function headerOf(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/** Read one JSON body with a hard cap. 带硬上限读取 JSON 体。 */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > 64 * 1024) throw refuse('GAME_INVALID_INPUT', 'request body exceeds the cap')
    chunks.push(buffer)
  }
  const body = Buffer.concat(chunks).toString('utf8')
  return body === '' ? undefined : JSON.parse(body)
}

/** Write one JSON response. 写出 JSON 响应。 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  res.end(payload)
}

/**
 * Mount the runner API.
 * @param ctx - the owning context; must carry `webServer`.
 * @param service - the runner service.
 * @returns the disposer unregistering the prefix.
 */
export function mountRunnerHttp(ctx: Context, service: GameRunnerService): () => void {
  return ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix', path: RUNNER_HTTP_PREFIX, handler: async (req, res) => { await answer(service, req, res) },
    })
    return () => { dispose() }
  }, 'game-runner:http')
}

/**
 * Answer one request: authenticate it, check the plane, run the route.
 * @param service - the runner service.
 * @param req - the incoming request.
 * @param res - the response to write.
 */
async function answer(service: GameRunnerService, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(RUNNER_HTTP_PREFIX) ? url.pathname.slice(RUNNER_HTTP_PREFIX.length) || '/' : url.pathname
  const method = req.method === 'POST' ? 'POST' : 'GET'
  try {
    const route = ROUTES.find(candidate => candidate.method === method && match(candidate.pattern, path) !== undefined)
    if (route === undefined) throw refuse('GAME_NOT_FOUND', `no route ${method} ${path}`)
    const principal = await service.principalOfRequest(headerOf(req, 'x-game-token'), req.headers, secureRequest(req))
    if (route.plane === 'management' && !principal.canActForAny) {
      throw refuse('GAME_FORBIDDEN', 'this route is part of the operator management plane', { route: path })
    }
    const body = method === 'POST' ? await readJson(req) : undefined
    const params = match(route.pattern, path) ?? {}
    const query: Record<string, string> = {}
    for (const [key, value] of url.searchParams) query[key] = value
    const data = await route.handle(service, { params, query, principal, body })
    writeJson(res, 200, { ok: true, data })
  } catch (error: unknown) {
    if (error instanceof GameError) {
      writeJson(res, error.status, { ok: false, code: error.code, message: error.message, details: error.details })
      return
    }
    writeJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) })
  }
}
