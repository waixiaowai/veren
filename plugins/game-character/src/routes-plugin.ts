/**
 * The plugin-economy route table: public storefront reads, private draft and author
 * commands, and the order/license/upgrade surface. Every handler takes its acting identity
 * from the authenticated principal and hands untrusted body fields through the shared
 * readers, so no field of a request can name another person.
 *
 * 插件经济路由表：公开商店读取、私有草稿与作者命令、以及订单/授权/升级面。每个处理函数都从已认证主体取得执行
 * 身份，不可信请求体字段一律经共享读取器处理，因此请求里没有任何字段能点名别人。
 *
 * @module @veren/game-character/routes-plugin
 */

import { refuse } from './errors.ts'
import {
  operatorOf, optionalBoolean, optionalNumber, optionalText, personOf, personTargetOf, recordOf, requestId, text, textList,
} from './route-support.ts'
import type { PluginPermissionFact, PluginSkillFact, PluginToolFact } from './plugin-facts.ts'
import type { VersionInput } from './plugin-publishing.ts'
import type { FeedbackInput } from './plugin-feedback.ts'
import type { TestCaseInput } from './plugin-testcases.ts'
import type { Route } from './routes.ts'

/** Read one required string list item as a tool fact. 把一个必填字符串列表项读成工具事实。 */
function toolFactsOf(body: unknown, key: string): readonly PluginToolFact[] {
  const value = recordOf(body)[key]
  if (value === undefined) return []
  if (!Array.isArray(value)) throw refuse('GAME_INVALID_INPUT', `${key} must be an array`, { field: key })
  return value.map(item => typeof item === 'string'
    ? { name: item.trim() }
    : { name: text(item, 'name') }).filter(tool => tool.name !== '')
}

/** Read the declared skill facts; an unknown shape is refused rather than guessed. 读取声明的技能事实；未知形状被拒绝而不是猜测。 */
function skillFactsOf(body: unknown): readonly PluginSkillFact[] {
  const value = recordOf(body)['skills']
  if (value === undefined) return []
  if (!Array.isArray(value)) throw refuse('GAME_INVALID_INPUT', 'skills must be an array', { field: 'skills' })
  return value.map(item => {
    const record = recordOf(item)
    const budgetBp = optionalNumber(record, 'budgetBp')
    return {
      id: text(record, 'id'), name: optionalText(record, 'name') || text(record, 'id'),
      levelSteps: record['levelSteps'] as Readonly<Record<string, readonly string[]>> ?? {},
      ...budgetBp === undefined ? {} : { budgetBp },
      ...record['checks'] === undefined ? {} : { checks: textList(record, 'checks') },
    }
  })
}

/** Read the declared permission set; absence is reported as an undeclared permission. 读取声明权限；缺失即报告未声明权限。 */
function permissionOf(body: unknown): PluginPermissionFact {
  const value = recordOf(body)['permissions']
  if (value === undefined) {
    return { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false }
  }
  const record = recordOf(value)
  return {
    writesOutsideWorkspace: optionalBoolean(record, 'writesOutsideWorkspace'),
    credentials: textList(record, 'credentials'), network: textList(record, 'network'),
    externalWrites: optionalBoolean(record, 'externalWrites'), declared: record['declared'] !== false,
  }
}

/** Read the declared DSH compatibility range from either spelling. 从两种写法之一读取声明的 DSH 兼容范围。 */
function compatibilityOf(body: unknown): string {
  const record = recordOf(body)
  const direct = optionalText(record, 'compatibilityDsh')
  if (direct !== '') return direct
  const nested = record['compatibility']
  if (typeof nested !== 'object' || nested === null) return ''
  return optionalText(nested, 'dsh')
}

/** Parse one version publication body. 解析一次版本发布的请求体。 */
function versionInputOf(body: unknown): VersionInput {
  const record = recordOf(body)
  return {
    version: text(record, 'version'), tools: toolFactsOf(record, 'tools'), skills: skillFactsOf(record),
    permissions: permissionOf(record), compatibilityDsh: compatibilityOf(record),
    knownIssues: textList(record, 'knownIssues'), changes: optionalText(record, 'changes'),
    issues: textList(record, 'issues'), testEvidence: textList(record, 'testEvidence'),
    tokenCost: optionalNumber(record, 'tokenCost') ?? 0, upgradeAdvice: optionalText(record, 'upgradeAdvice'),
  }
}

/** Read one offer policy from a publish body. 从发布请求体读取一套商品政策。 */
function policyOf(body: unknown) {
  const record = recordOf(body)
  return {
    priceVc: requirePositive(record, 'priceVc'), trialTokens: requirePositive(record, 'trialTokens'),
    trialMinutes: requirePositive(record, 'trialMinutes'), upgradeNotes: text(record, 'upgradeNotes'),
  }
}

/** Require one positive integer body field. 要求一个正整数请求体字段。 */
function requirePositive(body: Readonly<Record<string, unknown>>, key: string): number {
  const value = body[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw refuse('GAME_RULE_REFUSED', `${key} must be a positive integer to publish`, { field: key })
  }
  return value
}

/** Parse one feedback report body. 解析一次反馈报告的请求体。 */
function feedbackInputOf(body: unknown): FeedbackInput {
  const record = recordOf(body)
  const trialId = optionalText(record, 'trialId')
  return {
    offerName: text(record, 'offer'), version: text(record, 'version'), runId: text(record, 'runId'),
    kind: text(record, 'kind'), title: text(record, 'title'), body: optionalText(record, 'body'),
    public: optionalBoolean(record, 'public'), ...trialId === '' ? {} : { trialId },
  }
}

/** Parse one test-case body. 解析一个测试案例的请求体。 */
function testCaseInputOf(body: unknown): TestCaseInput {
  const record = recordOf(body)
  const feedbackId = optionalText(record, 'feedbackId')
  return {
    offerName: text(record, 'offer'), version: text(record, 'version'),
    steps: text(record, 'steps'), expected: text(record, 'expected'),
    assertions: record['assertions'], ...feedbackId === '' ? {} : { feedbackId },
  }
}

/** The plugin-economy routes. 插件经济路由。 */
export const PLUGIN_ROUTES: readonly Route[] = [
  { method: 'GET', pattern: '/plugins', access: 'public', handle: async service => await service.plugins.publicOffers() },
  { method: 'GET', pattern: '/plugins/drafts', access: 'private', handle: async (service, req) => await service.plugins.draftsFor(req.principal) },
  { method: 'GET', pattern: '/plugins/:name', access: 'public', handle: async (service, req) => await service.plugins.offerDetail(req.params['name'] ?? '') },
  { method: 'GET', pattern: '/licenses', access: 'private', handle: async (service, req) => await service.plugins.licensesOf(personTargetOf(req)) },
  { method: 'GET', pattern: '/orders', access: 'private', handle: async (service, req) => await service.plugins.ordersOf(personTargetOf(req)) },
  { method: 'GET', pattern: '/author/workbench', access: 'private', handle: async (service, req) => await service.plugins.workbenchOf(personOf(req)) },
  { method: 'POST', pattern: '/plugins/refresh', access: 'private', handle: async (service, req) => { operatorOf(req); return await service.refreshPluginDrafts() } },
  { method: 'POST', pattern: '/plugins/:name/claims', access: 'private', handle: async (service, req) => await service.plugins.declareClaim(personOf(req), req.params['name'] ?? '', requestId(req.body), text(req.body, 'evidence')) },
  { method: 'POST', pattern: '/plugins/:name/claims/verify', access: 'private', handle: async (service, req) => await service.plugins.verifyClaim(operatorOf(req), req.params['name'] ?? '', requestId(req.body)) },
  { method: 'POST', pattern: '/plugins/:name/versions', access: 'private', handle: async (service, req) => await service.plugins.publishVersion(personOf(req), req.params['name'] ?? '', requestId(req.body), versionInputOf(req.body)) },
  { method: 'POST', pattern: '/plugins/:name/publish', access: 'private', handle: async (service, req) => await service.plugins.publishOffer(personOf(req), req.params['name'] ?? '', optionalText(req.body, 'version'), requestId(req.body), policyOf(req.body)) },
  { method: 'POST', pattern: '/plugins/:name/delist', access: 'private', handle: async (service, req) => await service.plugins.delistOffer(personOf(req), req.params['name'] ?? '', requestId(req.body)) },
  { method: 'POST', pattern: '/plugins/:name/upgrade', access: 'private', handle: async (service, req) => await service.plugins.upgrade(personOf(req), req.params['name'] ?? '', text(req.body, 'version'), requestId(req.body)) },
  { method: 'POST', pattern: '/plugins/:name/trials', access: 'private', handle: async (service, req) => await service.plugins.startTrial(
    personOf(req), req.params['name'] ?? '', requestId(req.body), optionalText(req.body, 'version'),
  ) },
  { method: 'POST', pattern: '/orders', access: 'private', handle: async (service, req) => {
    const result = await service.plugins.purchase(personOf(req), text(req.body, 'offer'), text(req.body, 'version'), requestId(req.body))
    return { ...result, reused: result.alreadyOwned }
  } },
  { method: 'GET', pattern: '/feedback', access: 'public', handle: async (service, req) => {
    const offer = (req.query.get('offer') ?? '').trim()
    if (offer === '') throw refuse('GAME_INVALID_INPUT', 'the public feedback list needs an offer name', { field: 'offer' })
    return await service.plugins.publicFeedback(offer)
  } },
  { method: 'GET', pattern: '/feedback/:id', access: 'private', handle: async (service, req) => await service.plugins.feedbackFor(
    { personId: req.principal.personId, canActForAny: req.principal.canActForAny }, req.params['id'] ?? '',
  ) },
  { method: 'POST', pattern: '/feedback', access: 'private', handle: async (service, req) => await service.plugins.reportFeedback(personOf(req), feedbackInputOf(req.body), requestId(req.body)) },
  { method: 'POST', pattern: '/feedback/:id/share', access: 'private', handle: async (service, req) => await service.plugins.shareFeedback(personOf(req), req.params['id'] ?? '', requestId(req.body)) },
  { method: 'POST', pattern: '/feedback/:id/ack', access: 'private', handle: async (service, req) => await service.plugins.actOnFeedback(personOf(req), req.params['id'] ?? '', 'ack', requestId(req.body), optionalText(req.body, 'resolution')) },
  { method: 'POST', pattern: '/feedback/:id/resolve', access: 'private', handle: async (service, req) => await service.plugins.actOnFeedback(personOf(req), req.params['id'] ?? '', 'resolve', requestId(req.body), optionalText(req.body, 'resolution')) },
  { method: 'POST', pattern: '/feedback/:id/close', access: 'private', handle: async (service, req) => await service.plugins.actOnFeedback(personOf(req), req.params['id'] ?? '', 'close', requestId(req.body), optionalText(req.body, 'resolution')) },
  { method: 'POST', pattern: '/testcases', access: 'private', handle: async (service, req) => await service.plugins.createTestCase(personOf(req), testCaseInputOf(req.body), requestId(req.body)) },
  { method: 'POST', pattern: '/testcases/:id/run', access: 'private', handle: async (service, req) => await service.plugins.startTestCaseRun(personOf(req), req.params['id'] ?? '', requestId(req.body)) },
]
