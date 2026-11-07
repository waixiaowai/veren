/**
 * The character JSON surface, under its own prefix so it never competes with the
 * runner's `/game/api`: create, read, rest, apply a work outcome, equip and
 * maintain.
 *
 * 角色 JSON 面，使用独立前缀以免与运行器的 `/game/api` 竞争：创建、读取、休息、应用工作结果、装备与维护。
 *
 * @module @veren/game-character/http
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { Equipment, Recipe, SkillGate, WorkOffer } from '@veren/game-domain'
import type { ContractInput } from './studio.ts'
import type { AssetInput } from './asset.ts'
import { MARKET_FEE_BPS } from './market.ts'
import { renderGameUi } from './ui.ts'
import type { GameCharacterService } from './service.ts'

/** The prefix every character route lives under. 角色路由的公共前缀。 */
export const CHARACTER_HTTP_PREFIX = '/game/character/api'

/** One tiny route. 一条小型路由。 */
interface Route {
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  readonly handle: (
    service: GameCharacterService, params: Readonly<Record<string, string>>, body: unknown,
    query: URLSearchParams,
  ) => Promise<unknown>
}

/** The route table. 路由表。 */
const ROUTES: readonly Route[] = [
  { method: 'GET', pattern: '/characters', handle: async service => await characterSummaries(service) },
  { method: 'GET', pattern: '/characters/:id/owned-equipment', handle: async (service, params) => await service.book.ownedEquipment(params['id'] ?? '') },
  { method: 'POST', pattern: '/workspaces/check', handle: async (service, _params, body) => await service.book.validateWorkspace(textOf(body, 'path')) },
  { method: 'GET', pattern: '/catalog', handle: async service => service.catalog() },
  { method: 'POST', pattern: '/characters', handle: async (service, _params, body) => await service.book.create(characterInputOf(body)) },
  { method: 'GET', pattern: '/characters/:id', handle: async (service, params) => await service.book.read(params['id'] ?? '') },
  { method: 'GET', pattern: '/characters/:id/projects', handle: async (service, params) => await service.book.projectsOf(params['id'] ?? '') },
  { method: 'GET', pattern: '/characters/:id/capacity', handle: async (service, params) => ({ capacity: await service.book.capacityOf(params['id'] ?? '') }) },
  { method: 'GET', pattern: '/characters/:id/works', handle: async (service, params) => await service.book.worksOf(params['id'] ?? '') },
  { method: 'POST', pattern: '/projects', handle: async (service, _params, body) => await service.book.createProject(projectInputOf(body)) },
  { method: 'GET', pattern: '/characters/:id/wallet', handle: async (service, params) => await service.book.walletOf(params['id'] ?? '') },
  { method: 'POST', pattern: '/characters/:id/buy', handle: async (service, params, body) => await service.book.buy(params['id'] ?? '', textOf(body, 'key'), numberOf(body, 'quantity', 1), textOf(body, 'requestId')) },
  { method: 'POST', pattern: '/characters/:id/buy-equipment', handle: async (service, params, body) => await service.book.buyEquipment(params['id'] ?? '', textOf(body, 'key'), textOf(body, 'installRef'), textOf(body, 'requestId')) },
  { method: 'POST', pattern: '/characters/:id/rest', handle: async (service, params, body) => await service.book.rest(params['id'] ?? '', numberOf(body, 'hours')) },
  { method: 'POST', pattern: '/characters/:id/work', handle: async (service, params, body) => await service.book.applyWork(params['id'] ?? '', offerOf(body), successOf(body)) },
  { method: 'POST', pattern: '/characters/:id/equip', handle: async (service, params, body) => await service.book.equipItem(params['id'] ?? '', equipmentOf(body)) },
  { method: 'POST', pattern: '/characters/:id/maintain', handle: async (service, params, body) => await service.book.maintainItem(params['id'] ?? '', textOf(body, 'itemId'), numberOf(body, 'amount', 25), numberOf(body, 'cost', 0), optionalText(body, 'requestId')) },
  { method: 'POST', pattern: '/characters/:id/inventory', handle: async (service, params, body) => await service.book.grantItems(params['id'] ?? '', itemsOf(body)) },
  { method: 'POST', pattern: '/characters/:id/skills', handle: async (service, params, body) => await service.book.learn(params['id'] ?? '', gateOf(body), optionalText(body, 'requestId')) },
  { method: 'POST', pattern: '/characters/:id/craft', handle: async (service, params, body) => await service.book.craftRecipe(params['id'] ?? '', recipeOf(body), successOf(body), optionalText(body, 'requestId')) },
  { method: 'GET', pattern: '/quests', handle: async (service, _params, _body, query) => await service.book.listQuests(query.get('personId') ?? undefined) },
  { method: 'POST', pattern: '/quests/seed', handle: async service => await service.book.seedQuests() },
  { method: 'POST', pattern: '/quests/:id/take', handle: async (service, params, body) => await service.book.takeQuest(textOf(body, 'personId'), params['id'] ?? '') },
  { method: 'POST', pattern: '/quests/:id/complete', handle: async (service, params, body) => await service.book.completeQuest(textOf(body, 'personId'), params['id'] ?? '', successOf(body)) },
  { method: 'POST', pattern: '/studios', handle: async (service, _params, body) => await service.studios.createStudio(textOf(body, 'owner'), textOf(body, 'name')) },
  { method: 'POST', pattern: '/studios/:id/members', handle: async (service, params, body) => { await service.studios.addMember(params['id'] ?? '', textOf(body, 'actor'), textOf(body, 'personId'), textOf(body, 'role')); return { ok: true } } },
  { method: 'POST', pattern: '/studios/:id/contribute', handle: async (service, params, body) => await service.studios.contribute(params['id'] ?? '', textOf(body, 'personId'), numberOf(body, 'amount'), textOf(body, 'requestId')) },
  { method: 'GET', pattern: '/studios/:id/contracts', handle: async (service, params) => await service.studios.listContracts(params['id'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/contracts', handle: async (service, params, body) => await service.studios.createContract(contractInputOf(params['id'] ?? '', body)) },
  { method: 'GET', pattern: '/contracts/:id', handle: async (service, params) => await service.studios.contract(params['id'] ?? '') },
  { method: 'POST', pattern: '/contracts/:id/fund', handle: async (service, params, body) => await service.studios.fundContract(params['id'] ?? '', textOf(body, 'actor'), textOf(body, 'requestId')) },
  { method: 'POST', pattern: '/contracts/:id/accept', handle: async (service, params, body) => await service.studios.acceptContract(params['id'] ?? '', textOf(body, 'worker')) },
  { method: 'POST', pattern: '/contracts/:id/settle', handle: async (service, params, body) => await service.studios.settleContract(params['id'] ?? '', textOf(body, 'reviewer'), successOf(body), textOf(body, 'requestId')) },
  { method: 'GET', pattern: '/market/policy', handle: async () => ({ feeBps: MARKET_FEE_BPS }) },
  { method: 'GET', pattern: '/market/listings', handle: async (service, _params, _body, query) => await service.market.listAll(query.get('seller') ?? undefined) },
  { method: 'POST', pattern: '/market/listings', handle: async (service, _params, body) => await service.market.list(textOf(body, 'seller'), textOf(body, 'itemKey'), numberOf(body, 'quantity'), numberOf(body, 'priceVc')) },
  { method: 'POST', pattern: '/market/listings/:id/buy', handle: async (service, params, body) => await service.market.buy(textOf(body, 'buyer'), params['id'] ?? '', textOf(body, 'requestId')) },
  { method: 'POST', pattern: '/market/listings/:id/cancel', handle: async (service, params, body) => await service.market.cancel(textOf(body, 'seller'), params['id'] ?? '') },
  { method: 'GET', pattern: '/assets', handle: async service => await service.assets.list() },
  { method: 'POST', pattern: '/assets', handle: async (service, _params, body) => await service.assets.publish(assetInputOf(body)) },
  { method: 'POST', pattern: '/assets/:id/revise', handle: async (service, params, body) => await service.assets.revise(params['id'] ?? '', textOf(body, 'author'), textOf(body, 'note')) },
  { method: 'GET', pattern: '/assets/:id/usages', handle: async (service, params) => await service.assets.usages(params['id'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/stock', handle: async (service, params, body) => await service.studios.contributeStock(params['id'] ?? '', textOf(body, 'personId'), textOf(body, 'itemKey'), numberOf(body, 'quantity')) },
  { method: 'GET', pattern: '/studios', handle: async (service, _params, _body, query) => await service.studios.listStudios(query.get('owner') ?? undefined) },
  { method: 'GET', pattern: '/studios/:id/stock', handle: async (service, params) => await service.studios.studioStock(params['id'] ?? '') },
  { method: 'GET', pattern: '/studios/:id/assets', handle: async (service, params) => await service.assets.sharedIn(params['id'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/assets', handle: async (service, params, body) => { await service.assets.share(params['id'] ?? '', textOf(body, 'assetId'), textOf(body, 'actor')); return { ok: true } } },
  { method: 'POST', pattern: '/studios/:id/assets/:assetId/remove', handle: async (service, params, body) => { await service.assets.unshare(params['id'] ?? '', params['assetId'] ?? '', textOf(body, 'actor')); return { ok: true } } },
  { method: 'POST', pattern: '/studios/:id/decisions', handle: async (service, params, body) => await service.studios.proposeDecision(params['id'] ?? '', textOf(body, 'proposer'), textOf(body, 'title'), numberOf(body, 'amount', 0), textOf(body, 'recipient')) },
  { method: 'GET', pattern: '/studios/:id/decisions', handle: async (service, params) => await service.studios.listDecisions(params['id'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/decisions/:decisionId/approve', handle: async (service, params, body) => await service.studios.approveDecision(params['id'] ?? '', textOf(body, 'approver'), params['decisionId'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/decisions/:decisionId/reject', handle: async (service, params, body) => await service.studios.rejectDecision(params['id'] ?? '', textOf(body, 'approver'), params['decisionId'] ?? '') },
  { method: 'GET', pattern: '/metrics/runs', handle: async (service, _params, _body, query) => await service.metrics.list(query.get('owner') ?? undefined) },
  { method: 'GET', pattern: '/metrics/summary', handle: async (service, _params, _body, query) => await service.metrics.summary(query.get('owner') ?? undefined) },
]

/** List characters with their wallet balance and owned-equipment count. 列出角色及其钱包余额与已拥有装备数。 */
async function characterSummaries(service: GameCharacterService): Promise<readonly unknown[]> {
  const rows = await service.book.listCharacters()
  const summaries: unknown[] = []
  for (const row of rows) {
    summaries.push({
      ...row,
      walletVc: (await service.book.walletOf(row.personId)).available,
      ownedEquipmentCount: (await service.book.ownedEquipment(row.personId)).length,
    })
  }
  return summaries
}

/** Read one required record body. 读取必填对象体。 */
function recordOf(body: unknown): Readonly<Record<string, unknown>> {
  if (typeof body !== 'object' || body === null) throw new Error('a JSON object is required')
  return body as Readonly<Record<string, unknown>>
}

/** Read one required string field. 读取必填字符串字段。 */
function textOf(body: unknown, key: string): string {
  const value = recordOf(body)[key]
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${key} is required`)
  return value
}

/** Read one optional string field. 读取可选字符串字段。 */
function optionalText(body: unknown, key: string): string | undefined {
  const value = recordOf(body)[key]
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

/** Read one optional number field. 读取可选数字字段。 */
function numberOf(body: unknown, key: string, fallback?: number): number {
  const value = recordOf(body)[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (fallback !== undefined) return fallback
  throw new Error(`${key} must be a number`)
}

/** Read the create-character body. 读取创建角色请求体。 */
function characterInputOf(body: unknown): { personId: string; name: string; profession: string } {
  return { personId: textOf(body, 'personId'), name: textOf(body, 'name'), profession: textOf(body, 'profession') }
}

/** Read one work offer. 读取一份工作。 */
function offerOf(body: unknown): WorkOffer {
  const record = recordOf(body)
  const offer = record['offer']
  if (typeof offer !== 'object' || offer === null) throw new Error('offer is required')
  const value = offer as Readonly<Record<string, unknown>>
  return {
    id: String(value['id'] ?? 'work'),
    profession: String(value['profession'] ?? '') as WorkOffer['profession'],
    difficulty: Number(value['difficulty'] ?? 2),
    energyCost: Number(value['energyCost'] ?? 20),
    minCredit: Number(value['minCredit'] ?? 0),
    rewardVc: Number(value['rewardVc'] ?? 0),
  }
}

/** Read the success flag. 读取成功标记。 */
function successOf(body: unknown): boolean {
  const value = recordOf(body)['success']
  if (typeof value !== 'boolean') throw new Error('success must be a boolean')
  return value
}

/** Read one equipment item. 读取一件装备。 */
function equipmentOf(body: unknown): Equipment {
  const record = recordOf(body)
  return {
    id: textOf(record, 'id'),
    slot: textOf(record, 'slot') as Equipment['slot'],
    label: textOf(record, 'label'),
    installRef: textOf(record, 'installRef'),
    durability: numberOf(record, 'durability', 100),
  }
}

/** Read a materials/items record. 读取材料/物品记录。 */
function itemsOf(body: unknown): Readonly<Record<string, number>> {
  const items = recordOf(body)['items']
  if (typeof items !== 'object' || items === null) throw new Error('items are required')
  const record = items as Readonly<Record<string, unknown>>
  const result: Record<string, number> = {}
  for (const [key, amount] of Object.entries(record)) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error(`item ${key} must be a number`)
    result[key] = amount
  }
  return result
}

/** Read one skill gate. 读取一个技能前置。 */
function gateOf(body: unknown): SkillGate {
  const gate = recordOf(body)['gate']
  if (typeof gate !== 'object' || gate === null) throw new Error('gate is required')
  const value = gate as Readonly<Record<string, unknown>>
  return {
    skillId: String(value['skillId'] ?? ''),
    profession: String(value['profession'] ?? '') as SkillGate['profession'],
    minProficiency: Number(value['minProficiency'] ?? 0),
    materials: typeof value['materials'] === 'object' && value['materials'] !== null
      ? itemsOf({ items: value['materials'] })
      : {},
    maxLevel: Number(value['maxLevel'] ?? 3),
    ...typeof value['vc'] === 'number' ? { vc: value['vc'] } : {},
  }
}

/** Read one craft recipe. 读取一个制作配方。 */
function recipeOf(body: unknown): Recipe {
  const recipe = recordOf(body)['recipe']
  if (typeof recipe !== 'object' || recipe === null) throw new Error('recipe is required')
  const value = recipe as Readonly<Record<string, unknown>>
  const inputs = typeof value['inputs'] === 'object' && value['inputs'] !== null
    ? value['inputs'] as Readonly<Record<string, unknown>>
    : {}
  const output = typeof value['output'] === 'object' && value['output'] !== null
    ? value['output'] as Readonly<Record<string, unknown>>
    : {}
  return {
    id: String(value['id'] ?? 'recipe'),
    profession: String(value['profession'] ?? '') as Recipe['profession'],
    inputs: {
      materials: itemsOf({ items: inputs['materials'] ?? {} }),
      vc: Number(inputs['vc'] ?? 0),
      energy: Number(inputs['energy'] ?? 0),
      timeMs: Number(inputs['timeMs'] ?? 0),
    },
    output: {
      key: String(output['key'] ?? ''), amount: Number(output['amount'] ?? 0),
      asset: output['asset'] === true,
    },
    requiredSkills: Array.isArray(value['requiredSkills'])
      ? value['requiredSkills'].filter((item): item is string => typeof item === 'string')
      : [],
  }
}

/** Read one project body. 读取项目请求体。 */
function projectInputOf(body: unknown): {
  owner: string; title: string; kind: 'tidy' | 'study' | 'create'; workspace: string; acceptance: readonly string[]
} {
  const kind = textOf(body, 'kind')
  if (kind !== 'tidy' && kind !== 'study' && kind !== 'create') throw new Error('kind must be tidy, study or create')
  const acceptance = recordOf(body)['acceptance']
  if (!Array.isArray(acceptance) || acceptance.some(item => typeof item !== 'string')) {
    throw new Error('acceptance must be a string array')
  }
  return {
    owner: textOf(body, 'owner'), title: textOf(body, 'title'), kind,
    workspace: optionalText(body, 'workspace') ?? '', acceptance,
  }
}

/** Read one asset body. 读取资产请求体。 */
function assetInputOf(body: unknown): AssetInput {
  const kind = textOf(body, 'kind')
  if (kind !== 'tool' && kind !== 'skill') throw new Error('kind must be tool or skill')
  return {
    kind, name: textOf(body, 'name'), profession: textOf(body, 'profession'),
    owner: textOf(body, 'owner'), note: optionalText(body, 'note') ?? '',
  }
}

/** Read one contract body. 读取合同请求体。 */
function contractInputOf(studioId: string, body: unknown): ContractInput {
  return {
    studioId, title: textOf(body, 'title'), organizer: textOf(body, 'organizer'),
    worker: textOf(body, 'worker'), reviewer: textOf(body, 'reviewer'),
    totalVc: numberOf(body, 'totalVc'), workerBps: numberOf(body, 'workerBps', 0),
    reviewerBps: numberOf(body, 'reviewerBps', 0),
  }
}

/** Split one pattern into segments. 把模式拆成段。 */
function segmentsOf(pattern: string): readonly string[] {
  return pattern.split('/').filter(segment => segment !== '')
}

/**
 * Match one path against one pattern.
 * @param pattern - the route pattern.
 * @param pathname - the mount-relative path.
 * @returns the captured parameters, or undefined.
 */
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

/** Write one HTML response. 写出 HTML 响应。 */
function writeHtml(res: ServerResponse, html: string): void {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(html) })
  res.end(html)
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
    if (size > 256 * 1024) throw new Error('request body exceeds the cap')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text === '' ? undefined : JSON.parse(text)
}

/** Write one JSON response. 写出 JSON 响应。 */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  res.end(payload)
}

/**
 * Mount the character API.
 * @param ctx - the owning context; must carry `webServer`.
 * @param service - the character service.
 * @returns the disposer unregistering the prefix.
 */
export function mountCharacterHttp(ctx: Context, service: GameCharacterService): () => void {
  return ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix', path: CHARACTER_HTTP_PREFIX, handler: async (req, res) => { await answer(service, req, res) },
    })
    return () => { dispose() }
  }, 'game-character:http')
}

/** Read, dispatch and write one request. 读取、分发并写出一个请求。 */
async function answer(service: GameCharacterService, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(CHARACTER_HTTP_PREFIX)
    ? url.pathname.slice(CHARACTER_HTTP_PREFIX.length) || '/'
    : url.pathname
  const method = req.method === 'POST' ? 'POST' : 'GET'
  try {
    if (method === 'GET' && path === '/ui') { writeHtml(res, renderGameUi()); return }
    const token = headerOf(req, 'x-game-token')
    if (method === 'POST' && !service.authorize(token, req.headers, secureRequest(req))) {
      writeJson(res, 401, { ok: false, code: 'GAME_AUTH_REQUIRED', message: 'a write identity is required' })
      return
    }
    const body = method === 'POST' ? await readJson(req) : undefined
    const route = ROUTES.find(candidate => candidate.method === method && match(candidate.pattern, path) !== undefined)
    if (route === undefined) { writeJson(res, 404, { ok: false, message: `no route ${method} ${path}` }); return }
    const data = await route.handle(service, match(route.pattern, path) ?? {}, body, url.searchParams)
    writeJson(res, 200, { ok: true, data })
  } catch (error: unknown) {
    writeJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) })
  }
}
