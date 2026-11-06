/**
 * 工具门禁：28 件工具逐件跑快乐路径（断言真的调到了服务方法），并覆盖结构化拒绝
 * ——主体缺失、服务侧结构化错误原码透出、报价过期不扣款、未知异常收敛到稳定码。
 * Tool gates: every one of the 28 tools runs its happy path (asserting the real
 * service method is reached) plus structured refusals — missing actor, service
 * codes passed through, a stale quote charging nothing, and an unknown exception
 * folding into the stable code.
 */
import { describe, expect, it } from 'vitest'
import { economyError } from '@veren/economy-domain'
import type { LocalToolName } from '../src/tools.ts'
import { toolOf } from '../src/tools.ts'
import { createFakeEconomy } from './helpers/fake-economy.ts'
import { actorFixture, callTool, portsOf } from './helpers/harness.ts'

/** 一条快乐路径用例 / one happy-path case */
interface Case {
  readonly tool: LocalToolName
  readonly args: Record<string, unknown>
  /** 期望触达的服务方法（open_quest 只走注册表导航，不读经济面）/ the service method reached, if any */
  readonly call?: string
}

/** 详情页作用域（questId 与 assetId 都给上，便于同一夹具驱动十页工具）*/
const FOCUS = { questId: 'q-1', assetId: 'l-1' } as const

/** 28 件工具的快乐路径矩阵 / the 28 tools' happy-path matrix */
const CASES: readonly Case[] = [
  { tool: 'list_quests', args: {}, call: 'quests.list' },
  { tool: 'publish_quest', args: { title: '新任务', acceptance: '可运行', reward: 100, idempotency_key: 'k-1' }, call: 'quests.publish' },
  { tool: 'open_quest', args: { quest_id: 'q-1' } },
  { tool: 'get_page_quest', args: {}, call: 'quests.read' },
  { tool: 'claim_page_quest', args: {}, call: 'quests.claim' },
  { tool: 'submit_delivery', args: { summary: '做完了' }, call: 'quests.submit' },
  { tool: 'settle_page_quest', args: { verdict: 'approved', reason: '验收通过' }, call: 'quests.settle' },
  { tool: 'cancel_page_quest', args: {}, call: 'quests.cancel' },
  { tool: 'search_market', args: {}, call: 'market.search' },
  { tool: 'quote_listing', args: { listing_id: 'l-1' }, call: 'market.quote' },
  { tool: 'buy_listing', args: { listing_id: 'l-1', expected_total: 82, idempotency_key: 'k-2' }, call: 'market.buy' },
  { tool: 'get_asset', args: { asset_id: 'l-1' }, call: 'market.search' },
  { tool: 'create_craft', args: { kind: 'tool', title: '作品', artifact_ref: 'file://x', price: 50, idempotency_key: 'k-3' }, call: 'crafts.create' },
  { tool: 'fund_craft', args: { craft_id: 'c-1' }, call: 'crafts.fund' },
  { tool: 'advance_craft', args: { craft_id: 'c-1', to: 'testing' }, call: 'crafts.advance' },
  { tool: 'review_craft', args: { craft_id: 'c-1', verdict: 'approve' }, call: 'crafts.review' },
  { tool: 'list_crafts', args: {}, call: 'crafts.list' },
  { tool: 'list_licenses', args: {}, call: 'rights.list' },
  { tool: 'consume_license', args: { license_id: 'lic-1', execution_id: 'exec-1' }, call: 'rights.consume' },
  { tool: 'get_budget', args: {}, call: 'patron.budget' },
  {
    tool: 'set_allowance',
    args: { person_id: 'p-2', person_controller_id: 'c-2', vc_limit: 500, model_token_limit: 50_000, requires_approval_above: 200, period: 'day' },
    call: 'patron.setAllowance',
  },
  { tool: 'fund_person', args: { person_id: 'p-2', person_controller_id: 'c-2', amount: 50, idempotency_key: 'k-4' }, call: 'patron.fund' },
  { tool: 'record_usage', args: { reported: true, output_tokens: 20 }, call: 'patron.recordUsage' },
  { tool: 'propose_change', args: { reference_kind: 'quest', reference_id: 'q-1', revision: 1, body: '降到 80' }, call: 'social.propose' },
  { tool: 'decide_proposal', args: { negotiation_id: 'n-1', accepted: true }, call: 'social.decide' },
  { tool: 'apply_proposal', args: { negotiation_id: 'n-1' }, call: 'social.apply' },
  { tool: 'get_health', args: {}, call: 'policy.health' },
  { tool: 'get_parameters', args: {}, call: 'policy.parameters' },
]

/** 构造工具（带假服务）/ build one tool over a fake service */
function toolOn(tool: LocalToolName, fake: ReturnType<typeof createFakeEconomy>, actor = true): ReturnType<typeof toolOf> {
  return toolOf(tool, portsOf(fake, actor ? actorFixture() : undefined, FOCUS))
}

describe('工具快乐路径 / tool happy paths', () => {
  for (const testCase of CASES) {
    it(`${testCase.tool} 快乐路径`, async () => {
      const fake = createFakeEconomy()
      fake.state.delivery = undefined
      fake.state.settlement = undefined
      const outcome = await callTool(toolOn(testCase.tool, fake), testCase.args)
      expect(outcome.ok, JSON.stringify(outcome)).toBe(true)
      if (testCase.call !== undefined) expect(fake.calls).toContain(testCase.call)
    })
  }

  it('open_quest 走注册表导航并把主体带进 URL', async () => {
    const fake = createFakeEconomy()
    const outcome = await callTool(toolOn('open_quest', fake), { quest_id: 'q-1' })
    expect(outcome.text).toContain('/apps/economy/quests/q-1')
    expect(outcome.text).toContain('personId=p-1')
    expect(fake.calls).toEqual([])
  })

  it('只读工具不改账：盘点与搜索不触发任何写方法', async () => {
    const fake = createFakeEconomy()
    await callTool(toolOn('list_quests', fake))
    await callTool(toolOn('search_market', fake))
    await callTool(toolOn('get_health', fake))
    const writes = fake.calls.filter(call => /\.(publish|claim|submit|settle|cancel|buy|create|fund|advance|review|consume|setAllowance|recordUsage|propose|decide|apply)$/.test(call))
    expect(writes).toEqual([])
  })
})

describe('结构化拒绝 / structured refusals', () => {
  it('写工具缺主体 → ECON_FORBIDDEN，且服务完全没被调用', async () => {
    const fake = createFakeEconomy()
    const outcome = await callTool(toolOn('publish_quest', fake, false), {
      title: '新任务', acceptance: '可运行', reward: 100, idempotency_key: 'k-1',
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.code).toBe('ECON_FORBIDDEN')
    expect(fake.calls).toEqual([])
  })

  it('服务侧结构化错误原码透出（ECON_STATE_CONFLICT）', async () => {
    const fake = createFakeEconomy()
    fake.fail('quests.claim', economyError('stateConflict', 'not open'))
    const outcome = await callTool(toolOn('claim_page_quest', fake))
    expect(outcome).toMatchObject({ ok: false, code: 'ECON_STATE_CONFLICT' })
  })

  it('只读页面工具把读取失败作为文本返回（原因带码）', async () => {
    const fake = createFakeEconomy()
    fake.fail('quests.read', economyError('notFound', 'gone'))
    const outcome = await callTool(toolOn('get_page_quest', fake))
    expect(outcome.ok).toBe(true)
    expect(outcome.text).toContain('读取失败 / failed')
    expect(outcome.text).toContain('ECON_NOT_FOUND')
  })

  it('报价总价变化 → ECON_PRICE_STALE 且不扣款', async () => {
    const fake = createFakeEconomy()
    const outcome = await callTool(toolOn('buy_listing', fake), { listing_id: 'l-1', expected_total: 1, idempotency_key: 'k-2' })
    expect(outcome).toMatchObject({ ok: false, code: 'ECON_PRICE_STALE' })
    expect(fake.calls).not.toContain('market.buy')
  })

  it('自审被服务拒绝：ECON_CONFLICT_OF_INTEREST', async () => {
    const fake = createFakeEconomy()
    fake.fail('crafts.review', economyError('conflictOfInterest', 'self review'))
    const outcome = await callTool(toolOn('review_craft', fake), { craft_id: 'c-1', verdict: 'approve' })
    expect(outcome).toMatchObject({ ok: false, code: 'ECON_CONFLICT_OF_INTEREST' })
  })

  it('非结构化异常收敛为应用稳定码 economy/tool-failed', async () => {
    const fake = createFakeEconomy()
    fake.fail('policy.health', new Error('boom'))
    const outcome = await callTool(toolOn('get_health', fake))
    expect(outcome).toMatchObject({ ok: false, code: 'economy/tool-failed', message: 'boom' })
  })

  it('详情工具在非详情页作用域下拒绝（economy/page-scope）', async () => {
    const fake = createFakeEconomy()
    const outcome = await callTool(toolOf('claim_page_quest', portsOf(fake, actorFixture(), {})), {})
    expect(outcome).toMatchObject({ ok: false, code: 'economy/page-scope' })
  })

  it('工具定义里没有行为主体参数：主体只能由页面会话提供', () => {
    for (const testCase of CASES) {
      const definition = toolOn(testCase.tool, createFakeEconomy())
      const keys = Object.keys(definition.parameters.properties ?? {})
      expect(keys).not.toContain('personId')
      expect(keys).not.toContain('controllerId')
      expect(keys).not.toContain('actor_id')
      expect(keys).not.toContain('payer_id')
      // 设额度与拨款的授权用户固定是页面主体，不接受 user_id 自报
      // / the granting user of set_allowance / fund_person is the page actor; no self-reported user_id
      expect(keys).not.toContain('user_id')
    }
  })
})
