/**
 * The character route table: every route declares whether it is public game content
 * or a private resource, and a private resource is only readable by the principal it
 * belongs to. The acting identity always comes from the authenticated principal; no
 * handler trusts an id field of the request body.
 *
 * 角色路由表：每条路由声明它是公开游戏内容还是私有资源，私有资源只对其所属主体可读。执行身份始终来自已认证主体；
 * 没有任何处理函数相信请求体里的 id 字段。
 *
 * @module @veren/game-character/routes
 */

import { refuse, requireCount } from './errors.ts'
import { assertActor, assertSamePerson, type Principal } from './principal.ts'
import { PLUGIN_ROUTES } from './routes-plugin.ts'
import { actorOf, optionalNumber, optionalText, personOf, readerOf, recordOf, requestId, text } from './route-support.ts'
import { revokeStudioLicense, shareStudioLicense, studioLicensesOf } from './studio-licenses.ts'
import { leaveStudio, removeStudioMember } from './studio-membership.ts'
import type { GameCharacterService } from './service.ts'

/** One request as a handler sees it. 处理函数看到的一次请求。 */
export interface RequestView {
  readonly method: 'GET' | 'POST'
  readonly params: Readonly<Record<string, string>>
  readonly body: unknown
  readonly query: URLSearchParams
  readonly principal: Principal
}

/** One tiny route. 一条小型路由。 */
export interface Route {
  readonly method: 'GET' | 'POST'
  readonly pattern: string
  /** Whether the route serves public game content or a private resource. 该路由服务公开游戏内容还是私有资源。 */
  readonly access: 'public' | 'private'
  readonly handle: (service: GameCharacterService, request: RequestView) => Promise<unknown>
}

/** List only the principal's own character unless it is the operator. 除非是操作者，只列出主体自己的角色。 */
async function ownCharacters(service: GameCharacterService, req: RequestView): Promise<unknown> {
  if (req.principal.canActForAny) return await service.reads.summaries()
  const summary = await service.reads.summaryOf(req.principal.personId)
  return summary === undefined ? [] : [summary]
}

/** Read quests, refusing another character's per-character status. 读取委托，拒绝查看其他角色的个人状态。 */
async function questsOf(service: GameCharacterService, req: RequestView): Promise<unknown> {
  const asked = (req.query.get('personId') ?? '').trim()
  if (asked === '') return await service.reads.quests('')
  assertSamePerson(req.principal, asked, 'personId')
  return await service.reads.quests(assertActor(req.principal, asked, 'personId'))
}

/** Require the principal to belong to one studio before reading its private book. 读工作室私有簿前要求主体属于该工作室。 */
async function assertStudioMember(service: GameCharacterService, req: RequestView): Promise<string> {
  const studioId = req.params['id'] ?? ''
  if (req.principal.canActForAny) return studioId
  const members = await service.studios.listMembers(studioId)
  if (!members.some(member => member.personId === req.principal.personId)) {
    throw refuse('GAME_NOT_OWNER', `${req.principal.personId} is not a member of ${studioId}`, { studioId })
  }
  return studioId
}

/** Read one contract only as one of its parties. 只作为合同当事方读取合同。 */
async function contractOf(service: GameCharacterService, req: RequestView): Promise<unknown> {
  const contractId = req.params['id'] ?? ''
  const row = await service.studios.contract(contractId)
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
  if (req.principal.canActForAny) return row
  const parties = [row.organizer, row.worker, row.reviewer]
  if (!parties.includes(req.principal.personId)) {
    throw refuse('GAME_NOT_OWNER', `${req.principal.personId} is not a party to ${contractId}`, { contractId })
  }
  return row
}

/** Read run metrics of the principal only. 只读取主体自己的运行指标。 */
async function metricsOf(service: GameCharacterService, req: RequestView, summary: boolean): Promise<unknown> {
  const owner = ownerScope(req, req.query.get('owner') ?? '')
  return summary ? await service.metrics.summary(owner) : await service.metrics.list(owner)
}

/**
 * The owner filter of a private listing: the authenticated person for a browser
 * principal, the named owner or the whole book for the operator.
 * 私有列表的属主过滤：浏览器主体只能是自己，操作者可以点名或看全簿。
 */
function ownerScope(req: RequestView, asked: string): string | undefined {
  const trimmed = asked.trim()
  if (req.principal.canActForAny) return trimmed === '' ? undefined : trimmed
  return assertActor(req.principal, trimmed === '' ? undefined : trimmed, 'owner')
}

/** Create one character that the caller owns, plus its first legal package. 创建一个属于调用方的角色，并发放首份合法起步包。 */
async function createCharacter(service: GameCharacterService, req: RequestView): Promise<unknown> {
  const actor = assertActor(req.principal, optionalText(req.body, 'personId'), 'personId')
  return await service.createCharacter({
    personId: actor, profession: optionalText(req.body, 'profession'), requestId: requestId(req.body),
  })
}

/** The route table. 路由表。 */
/** The core character routes: characters, quests, market, studios and metrics. 核心角色路由：角色、委托、市场、工作室与指标。 */
const CORE_ROUTES: readonly Route[] = [
  /** Phase C2: the storefront is the plugin-economy offers plus the host base tool table. Phase C2：商店是插件经济商品加宿主基础工具表。 */
  { method: 'GET', pattern: '/catalog', access: 'public', handle: async service => await service.catalog() },
  { method: 'GET', pattern: '/diagnostics', access: 'public', handle: async service => ({
    identity: service.identityDiagnosis, professions: await service.roster.list(),
  }) },
  { method: 'GET', pattern: '/quests', access: 'private', handle: questsOf },
  { method: 'GET', pattern: '/session', access: 'private', handle: async (service, req) => await service.sessionView(req.principal) },
  { method: 'GET', pattern: '/persons', access: 'private', handle: async service => await service.persons() },
  { method: 'GET', pattern: '/characters', access: 'private', handle: ownCharacters },
  { method: 'GET', pattern: '/characters/:id', access: 'private', handle: async (service, req) => await service.reads.state(readerOf(req)) },
  { method: 'GET', pattern: '/characters/:id/wallet', access: 'private', handle: async (service, req) => await service.reads.wallet(readerOf(req)) },
  /** Phase C2: the plan lists the base tools and the tools/skills the character's licenses grant. Phase C2：计划列出基础工具与角色授权授予的工具/技能。 */
  { method: 'GET', pattern: '/characters/:id/plan', access: 'private', handle: async (service, req) => await service.reads.plan(readerOf(req)) },
  { method: 'GET', pattern: '/characters/:id/works', access: 'private', handle: async (service, req) => await service.works(readerOf(req)) },
  { method: 'GET', pattern: '/characters/:id/projects', access: 'private', handle: async (service, req) => await service.projects(readerOf(req)) },
  { method: 'GET', pattern: '/studios', access: 'private', handle: async (service, req) => {
    const owner = ownerScope(req, req.query.get('owner') ?? '')
    return await service.studios.listStudios(owner)
  } },
  { method: 'GET', pattern: '/studios/:id/stock', access: 'private', handle: async (service, req) => await service.studios.studioStock(await assertStudioMember(service, req)) },
  { method: 'GET', pattern: '/studios/:id/members', access: 'private', handle: async (service, req) => await service.studios.listMembers(await assertStudioMember(service, req)) },
  { method: 'GET', pattern: '/studios/:id/decisions', access: 'private', handle: async (service, req) => await service.studios.listDecisions(await assertStudioMember(service, req)) },
  { method: 'GET', pattern: '/studios/:id/contracts', access: 'private', handle: async (service, req) => await service.studios.listContracts(await assertStudioMember(service, req)) },
  { method: 'GET', pattern: '/studios/:id/licenses', access: 'private', handle: async (service, req) => await studioLicensesOf({ writer: service.writer }, await assertStudioMember(service, req)) },
  { method: 'GET', pattern: '/contracts/:id', access: 'private', handle: contractOf },
  { method: 'GET', pattern: '/metrics/runs', access: 'private', handle: async (service, req) => await metricsOf(service, req, false) },
  { method: 'GET', pattern: '/metrics/summary', access: 'private', handle: async (service, req) => await metricsOf(service, req, true) },
  { method: 'POST', pattern: '/characters', access: 'private', handle: createCharacter },
  { method: 'POST', pattern: '/characters/:id/rest', access: 'private', handle: async (service, req) => await service.rest(actorOf(req), optionalNumber(req.body, 'hours') ?? 1) },
  { method: 'POST', pattern: '/quests/:questId/take', access: 'private', handle: async (service, req) => await service.takeQuest(assertActor(req.principal, undefined), req.params['questId'] ?? '') },
  { method: 'POST', pattern: '/characters/:id/quests/:questId/cancel', access: 'private', handle: async (service, req) => await service.cancelQuest(actorOf(req), req.params['questId'] ?? '', optionalText(req.body, 'reason')) },
  { method: 'POST', pattern: '/contracts/:contractId/cancel', access: 'private', handle: async (service, req) => await service.studios.cancelContract(req.params['contractId'] ?? '', assertActor(req.principal, undefined), optionalText(req.body, 'reason')) },
  { method: 'POST', pattern: '/characters/:id/projects/:projectId/cancel', access: 'private', handle: async (service, req) => await service.cancelProject(actorOf(req), req.params['projectId'] ?? '', optionalText(req.body, 'reason')) },
  { method: 'POST', pattern: '/studios', access: 'private', handle: async (service, req) => await service.studios.createStudio(assertActor(req.principal, undefined), text(req.body, 'name'), requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/members', access: 'private', handle: async (service, req) => { await service.studios.addMember(req.params['id'] ?? '', assertActor(req.principal, undefined), text(req.body, 'personId'), text(req.body, 'role')); return { ok: true } } },
  { method: 'POST', pattern: '/studios/:id/members/:personId/remove', access: 'private', handle: async (service, req) => await removeStudioMember({ writer: service.writer }, req.params['id'] ?? '', assertActor(req.principal, undefined), req.params['personId'] ?? '', requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/leave', access: 'private', handle: async (service, req) => await leaveStudio({ writer: service.writer }, req.params['id'] ?? '', personOf(req), requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/licenses', access: 'private', handle: async (service, req) => await shareStudioLicense({ writer: service.writer }, assertActor(req.principal, undefined), req.params['id'] ?? '', text(req.body, 'offer'), text(req.body, 'version'), requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/licenses/:grantId/revoke', access: 'private', handle: async (service, req) => await revokeStudioLicense({ writer: service.writer }, assertActor(req.principal, undefined), req.params['id'] ?? '', req.params['grantId'] ?? '', requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/contribute', access: 'private', handle: async (service, req) => await service.studios.contribute(req.params['id'] ?? '', assertActor(req.principal, undefined), requireCount(recordOf(req.body)['amount'], 'amount'), requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/decisions', access: 'private', handle: async (service, req) => await service.studios.proposeDecision(req.params['id'] ?? '', assertActor(req.principal, undefined), text(req.body, 'title'), optionalNumber(req.body, 'amount') ?? 0, text(req.body, 'recipient'), requestId(req.body)) },
  { method: 'POST', pattern: '/studios/:id/decisions/:decisionId/approve', access: 'private', handle: async (service, req) => await service.studios.approveDecision(req.params['id'] ?? '', assertActor(req.principal, undefined), req.params['decisionId'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/decisions/:decisionId/reject', access: 'private', handle: async (service, req) => await service.studios.rejectDecision(req.params['id'] ?? '', assertActor(req.principal, undefined), req.params['decisionId'] ?? '') },
  { method: 'POST', pattern: '/studios/:id/contracts', access: 'private', handle: async (service, req) => await service.studios.createContract({
    studioId: req.params['id'] ?? '', title: text(req.body, 'title'), organizer: assertActor(req.principal, undefined), worker: text(req.body, 'worker'),
    reviewer: text(req.body, 'reviewer'), totalVc: requireCount(recordOf(req.body)['totalVc'], 'totalVc'),
    workerBps: optionalNumber(req.body, 'workerBps') ?? 0, reviewerBps: optionalNumber(req.body, 'reviewerBps') ?? 0,
  }, requestId(req.body)) },
  { method: 'POST', pattern: '/contracts/:contractId/fund', access: 'private', handle: async (service, req) => await service.studios.fundContract(req.params['contractId'] ?? '', assertActor(req.principal, undefined), requestId(req.body)) },
  { method: 'POST', pattern: '/contracts/:contractId/accept', access: 'private', handle: async (service, req) => await service.studios.acceptContract(req.params['contractId'] ?? '', assertActor(req.principal, undefined)) },
  { method: 'POST', pattern: '/contracts/:contractId/settle', access: 'private', handle: async (service, req) => await service.studios.settleContract(req.params['contractId'] ?? '', assertActor(req.principal, undefined), recordOf(req.body)['success'] === true, requestId(req.body)) },
]

/** The full character route table: core routes plus plugin-economy commands. 完整角色路由表：核心路由加插件经济命令。 */
export const ROUTES: readonly Route[] = [...CORE_ROUTES, ...PLUGIN_ROUTES]
