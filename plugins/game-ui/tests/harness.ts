/**
 * The fake server both panel specs share: canned routes for the remaining game
 * surfaces plus the fixtures they serve, and a mutable route table so a case can
 * make one write change what the next read answers. Plugin-economy facts come from
 * the Phase-A stub gateway, not from these routes.
 *
 * 两个面板测试共用的一套假服务端：剩余游戏各面的固定路由与它提供的夹具，以及一张可变路由表，让某个用例的写入
 * 改变下一次读取的答复。插件经济事实来自 Phase-A stub 网关，而不是这些路由。
 */

import { vi } from 'vitest'
import type { GameKey } from '../src/client/locales.ts'
import { enCopy } from '../src/client/locales.ts'
import type {
  CharacterState, ContractRow, MetricRow, PersonRow, PlanView, ProjectRow, QuestRow, SessionView, StudioRow, WorksRow,
} from '../src/client/types.ts'

/** One canned answer of the fake server. 假服务端的一条固定答复。 */
export interface Reply {
  readonly status: number
  readonly body: unknown
}

/** A route answer, or a thunk so a write can change later reads. 一条路由答复，或让写入改变后续读取的 thunk。 */
export type ReplySource = Reply | (() => Reply)

/** Build one accepted envelope. 构造一个成功信封。 */
export function ok(data: unknown): Reply {
  return { status: 200, body: { ok: true, data } }
}

/** Build one refused envelope. 构造一个拒绝信封。 */
export function fail(status: number, code: string, message: string): Reply {
  return { status, body: { ok: false, code, message } }
}

/** One recorded request. 一条被记录的请求。 */
export interface Call {
  /** The requested URL including its query. 含查询串的请求 URL。 */
  readonly url: string
  readonly path: string
  readonly init: RequestInit
}

/** One character the session binds. 会话绑定的一个角色。 */
export const CHARACTER: CharacterState = {
  personId: 'person_a', names: 'Alice', profession: 'engineer',
  attributes: { energy: 80, focus: 500, credit: 100, mood: 60 },
  proficiency: { engineer: 10 },
}

/** The session answer for a player with a character. 有角色玩家的会话答复。 */
export const SESSION: SessionView = {
  principal: { source: 'browser', personId: 'person_a', canActForAny: false },
  character: CHARACTER,
}

/** The quest book row. 委托簿的一行。 */
export const QUEST: QuestRow = {
  id: 'quest-1', title: 'Ship a tool', description: 'Write one file.', profession: 'engineer',
  difficulty: 1, energyCost: 5, minCredit: 0, rewardVc: 10, acceptance: ['the file exists'], status: 'open',
}

/** One measured goal. 一个已测量的目标。 */
export const METRICS: readonly MetricRow[] = [{ goalTitle: 'Ship a tool', runs: 2, successes: 1, averageDurationMs: 1200, averageTokens: 340 }]

/** The license-driven plan of the character: base tools plus the demo plugin's tool and skill. 角色由授权驱动的计划：基础工具加 demo 插件的工具与技能。 */
export const PLAN: PlanView = {
  personId: 'person_a', tools: ['grep', 'read', 'write', 'demo_assemble'],
  skills: [{
    id: 'demo-assembly', name: 'Demo assembly', plugin: '@veren/game-demo-tool',
    levelSteps: { '1': ['read', 'write'], '2': ['read', 'write', 'cite'] }, budgetBp: 500, checks: ['content-non-empty'],
  }],
  licenses: [{
    licenseId: 'license-1', personId: 'person_a', offerName: '@veren/game-demo-tool', version: '0.1.0',
    orderId: 'order-1', scope: { tools: [{ name: 'demo_assemble' }], skills: [], tokenCost: 0 }, createTime: 1,
  }],
  steps: ['sketch', 'carve'], checks: ['content-non-empty'], budget: 100000, fingerprint: 'fp-abc123',
}

/** The host person directory, including one departed person. 宿主人物目录，含一名离职者。 */
export const PERSONS: readonly PersonRow[] = [
  { id: 'person_a', name: 'Ada', profession: 'engineer', professions: ['engineer'], departed: false },
  { id: 'person_b', name: 'Grace', profession: 'operator', professions: ['operator'], departed: false },
  { id: 'person_gone', name: 'Departed Dan', profession: 'artisan', professions: ['artisan'], departed: true },
]

/** The studio the player owns. 玩家拥有的工作室。 */
export const STUDIOS: readonly StudioRow[] = [{ id: 'studio-1', name: 'Builders', owner: 'person_a' }]

/** One draft studio contract organized by the player. 玩家组织的一份草稿合同。 */
export const CONTRACT: ContractRow = {
  id: 'contract-1', studioId: 'studio-1', title: 'Ship the tool', organizer: 'person_a',
  worker: 'person_b', reviewer: 'person_a', totalVc: 10, workerBps: 6000, reviewerBps: 2000, status: 'draft',
}

/** One delivered work. 一件交付作品。 */
export const WORK: WorksRow = { id: 'work-1', goalId: 'goal-1', title: 'Ship a tool', workspace: 'C:/work', evidence: ['file exists'] }

/** One open project. 一个开放项目。 */
export const PROJECT: ProjectRow = { id: 'project-1', title: 'Tool project', kind: 'quest', workspace: 'C:/work', status: 'open' }

/** The mutable route table and the recorded calls of the fake server. 假服务端可变的路由表与已记录请求。 */
export const routes: Map<string, ReplySource> = new Map<string, ReplySource>()
export const calls: Call[] = []
export const fetchMock = vi.fn(async (input: string, init: RequestInit): Promise<Response> => {
  const pathname = new URL(input, 'http://127.0.0.1').pathname
  calls.push({ url: input, path: pathname, init })
  const entry = routes.get(`${init.method ?? 'GET'} ${pathname}`)
  const reply = typeof entry === 'function' ? entry() : entry
  if (reply === undefined) {
    return new Response(JSON.stringify({ ok: false, code: 'GAME_NOT_FOUND', message: `no route ${pathname}` }), { status: 404 })
  }
  return new Response(JSON.stringify(reply.body), { status: reply.status })
})

/** The route table every case starts from. 每个用例起始的路由表。 */
function defaultRoutes(): Readonly<Record<string, ReplySource>> {
  return {
    'GET /game/character/api/session': ok(SESSION),
    'GET /game/character/api/persons': ok(PERSONS),
    'GET /game/character/api/quests': ok([QUEST]),
    'GET /game/character/api/metrics/summary': ok(METRICS),
    'GET /game/character/api/studios': ok(STUDIOS),
    'GET /game/character/api/studios/studio-1/stock': ok({}),
    'GET /game/character/api/studios/studio-1/members': ok([{ personId: 'person_a', role: 'owner' }]),
    'GET /game/character/api/studios/studio-1/decisions': ok([]),
    'GET /game/character/api/studios/studio-1/contracts': ok([CONTRACT]),
    'GET /game/character/api/characters/person_a/wallet': ok({ ownerId: 'person_a', available: 30 }),
    'GET /game/character/api/characters/person_a/plan': ok(PLAN),
    'GET /game/character/api/characters/person_a/works': ok([WORK]),
    'GET /game/character/api/characters/person_a/projects': ok([PROJECT]),
    'POST /game/character/api/characters': ok(CHARACTER),
    'POST /game/api/quests/quest-1/run': ok({ goal: { id: 'goal-1', title: 'Ship a tool', status: 'active' }, run: { id: 'run-1', state: 'leased' } }),
    'POST /game/api/goals/goal-1/stop': ok({ stopped: true }),
    'POST /game/character/api/characters/person_a/quests/quest-1/cancel': ok({ status: 'open' }),
    'POST /game/character/api/characters/person_a/projects/project-1/cancel': ok({ status: 'cancelled' }),
    'POST /game/character/api/studios/studio-1/members': ok({ ok: true }),
    'POST /game/character/api/studios/studio-1/contribute': ok({ contributed: 10 }),
    'POST /game/character/api/contracts/contract-1/cancel': ok({ status: 'cancelled' }),
  }
}

/** Reset the route table and the recorded calls before one case. 在一个用例前重置路由表与已记录请求。 */
export function resetServer(): void {
  routes.clear()
  for (const [key, value] of Object.entries(defaultRoutes())) routes.set(key, value)
  calls.length = 0
}

/** Read the session header one recorded call sent. 读取一条已记录请求发送的会话头。 */
export function sessionHeaderOf(call: Call): string | null {
  return new Headers(call.init.headers).get('x-game-session')
}

/** The v4 UUID shape `crypto.randomUUID()` produces. `crypto.randomUUID()` 产生的 v4 UUID 形状。 */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Interpolate the panel copy the way the locale service does. 按本地化服务的方式插值面板文案。 */
export function translate(key: GameKey, params?: Readonly<Record<string, string | number>>): string {
  const template = enCopy[key]
  if (params === undefined) return template
  return Object.entries(params).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), template)
}
