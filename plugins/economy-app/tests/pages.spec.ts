/**
 * 页面门禁：十页各自渲染（标题、工具面与说明点名一致、首屏消息送达），并且每条
 * 读取路径的 ready / no data / filter matched nothing / unavailable / failed 都能
 * 在文本里如实出现——空态与筛选无结果不互相冒充，局部失败不拖垮其它分区。
 * Page gates: every one of the ten pages renders (title, tool face matching the
 * instructions, first-screen message delivered), and every read path states
 * ready / no data / filter matched nothing / unavailable / failed honestly — the
 * empty state and "filter matched nothing" never impersonate each other, and a
 * local failure never takes the other sections down.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { economyError } from '@veren/economy-domain'
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { defineComponentPage } from '@veren/prompt-page'
import { bindRuntime } from '../src/runtime.ts'
import type { AppRuntime } from '../src/types.ts'
import { externalName } from '../src/runtime.ts'
import { PAGE_TOOL_MATRIX } from '../src/tools.ts'
import { HomeMeta, HomePage } from '../src/pages-home.tsx'
import { QuestDetailMeta, QuestDetailPage, QuestListMeta, QuestListPage } from '../src/pages-quests.tsx'
import { AssetMeta, AssetPage, MarketMeta, MarketPage } from '../src/pages-market.tsx'
import { CraftMeta, CraftPage, InventoryMeta, InventoryPage } from '../src/pages-work.tsx'
import { WalletMeta, WalletPage } from '../src/pages-wallet.tsx'
import { ForumMeta, ForumPage, PolicyMeta, PolicyPage } from '../src/pages-governance.tsx'
import { createFakeEconomy } from './helpers/fake-economy.ts'
import type { FakeEconomy } from './helpers/fake-economy.ts'
import { actorFixture, fakeAgent, mountPage, runtimeOf } from './helpers/harness.ts'
import { assetText, marketText } from '../src/views-market.ts'
import { craftText, inventoryText } from '../src/views-work.ts'
import { forumText, policyText } from '../src/views-governance.ts'
import { homeText, questDetailText, questListText } from '../src/views-quests.ts'
import { walletText } from '../src/views-wallet.ts'

/** 主体查询串（页面会话提供行为主体）/ the actor query (the page session supplies it) */
const ACTOR_QUERY: Record<string, string> = { personId: 'p-1', controllerId: 'c-1' }

/** 一页的挂载用例 / one page's mount case */
interface PageCase {
  readonly label: string
  readonly component: PageFC<never>
  readonly meta: ComponentPageMeta<never>
  readonly params: Record<string, string>
  readonly title: string
}

/** 十页挂载用例（产品页顺序）/ the ten mount cases (product order) */
const PAGES: readonly PageCase[] = [
  { label: 'home', component: HomePage as PageFC<never>, meta: HomeMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '经济 / Economy' },
  { label: 'quests', component: QuestListPage as PageFC<never>, meta: QuestListMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '任务列表 / Quests' },
  { label: 'quest', component: QuestDetailPage as PageFC<never>, meta: QuestDetailMeta as ComponentPageMeta<never>, params: { ...ACTOR_QUERY, questId: 'q-1' }, title: '任务 q-1' },
  { label: 'market', component: MarketPage as PageFC<never>, meta: MarketMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '市场 / Market' },
  { label: 'asset', component: AssetPage as PageFC<never>, meta: AssetMeta as ComponentPageMeta<never>, params: { ...ACTOR_QUERY, assetId: 'l-1' }, title: '资产 l-1' },
  { label: 'craft', component: CraftPage as PageFC<never>, meta: CraftMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '道具与技能生产' },
  { label: 'inventory', component: InventoryPage as PageFC<never>, meta: InventoryMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '库存 / Inventory' },
  { label: 'wallet', component: WalletPage as PageFC<never>, meta: WalletMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '钱包 / Wallet' },
  { label: 'forum', component: ForumPage as PageFC<never>, meta: ForumMeta as ComponentPageMeta<never>, params: { ...ACTOR_QUERY, referenceKind: 'quest', referenceId: 'q-1', revision: '1' }, title: '讨论与协商' },
  { label: 'policy', component: PolicyPage as PageFC<never>, meta: PolicyMeta as ComponentPageMeta<never>, params: ACTOR_QUERY, title: '政策与健康' },
]

/** 绑定运行时后挂载一页 / mount one page with a bound runtime */
async function mountWith(
  testCase: PageCase,
  fake: FakeEconomy,
): Promise<{ readonly body: string; readonly registered: string[]; readonly followups: string[] }> {
  bindRuntime(runtimeOf(fake))
  return await mountPage(testCase.component, testCase.meta, testCase.params)
}

afterEach(() => { bindRuntime(undefined) })

describe('十页渲染 / the ten pages render', () => {
  for (const testCase of PAGES) {
    it(`${testCase.label} 渲染标题、工具面与首屏消息`, async () => {
      const fake = createFakeEconomy()
      const mounted = await mountWith(testCase, fake)
      expect(mounted.body).toContain(testCase.title)
      expect(mounted.body).toContain('本页工具 / Page tools')
      expect(mounted.body).toContain('四态说明 / Four states')
      const expected = PAGE_TOOL_MATRIX[testCase.label as keyof typeof PAGE_TOOL_MATRIX].map(externalName).sort()
      expect([...mounted.registered].sort()).toEqual(expected)
      expect(mounted.followups).toHaveLength(1)
      expect((mounted.followups[0] ?? '').length).toBeGreaterThan(20)
    })
  }

  it('说明点名与真实挂载面一致（不多不少）', async () => {
    for (const testCase of PAGES) {
      const mounted = await mountWith(testCase, createFakeEconomy())
      const instructions = testCase.meta.instructions ?? ''
      for (const fullName of mounted.registered) {
        expect(instructions, `${testCase.label} must name ${fullName}`).toContain(fullName)
      }
    }
  })

  it('运行时未绑定 = 装配错误 fail loud', () => {
    bindRuntime(undefined)
    expect(() => defineComponentPage(PAGES[0]!.component, PAGES[0]!.meta).live.mount({}, fakeAgent().agent)).toThrow(/not bound/)
  })
})

describe('会话绑定 / session binding', () => {
  /** 用可断言的绑定回调构造运行时 / build a runtime with an assertable binding callback */
  function bindingRuntime(bindings: Array<Record<string, string>>, fail = false) {
    const fake = createFakeEconomy()
    return {
      ...runtimeOf(fake),
      bindSession: async (input: { sessionId: string; personId: string; controllerId: string }) => {
        bindings.push(input)
        if (fail) throw new Error('bind down')
      },
    }
  }

  it('带主体的页面打开时把本会话绑定到该主体', async () => {
    const bindings: Array<Record<string, string>> = []
    bindRuntime(bindingRuntime(bindings))
    const page = defineComponentPage(HomePage as PageFC<never>, HomeMeta as ComponentPageMeta<never>)
    const agent = fakeAgent()
    page.live.mount({ personId: 'p-1', controllerId: 'c-1' }, agent.agent)
    await agent.flush()
    expect(bindings).toEqual([{ sessionId: 'spec-session', personId: 'p-1', controllerId: 'c-1' }])
  })

  it('缺主体的页面不绑定任何会话', async () => {
    const bindings: Array<Record<string, string>> = []
    bindRuntime(bindingRuntime(bindings))
    const page = defineComponentPage(HomePage as PageFC<never>, HomeMeta as ComponentPageMeta<never>)
    const agent = fakeAgent()
    page.live.mount({}, agent.agent)
    await agent.flush()
    expect(bindings).toEqual([])
    expect(agent.followups).toHaveLength(1)
  })

  it('绑定失败只丢归属，不阻塞首屏消息', async () => {
    const bindings: Array<Record<string, string>> = []
    bindRuntime(bindingRuntime(bindings, true))
    const page = defineComponentPage(HomePage as PageFC<never>, HomeMeta as ComponentPageMeta<never>)
    const agent = fakeAgent()
    page.live.mount({ personId: 'p-1', controllerId: 'c-1' }, agent.agent)
    await agent.flush()
    expect(bindings).toHaveLength(1)
    expect(agent.followups).toHaveLength(1)
  })
})

describe('四态文本 / the four-state texts', () => {
  const actor = actorFixture()
  const at = (fake: FakeEconomy): AppRuntime => runtimeOf(fake)

  it('ready：每个面都给出数据行', async () => {
    const fake = createFakeEconomy()
    expect(await homeText(at(fake), actor)).toContain('发行总量 / supply')
    expect(await questListText(at(fake), {})).toContain('**q-1**')
    expect(await questDetailText(at(fake), 'q-1', actor)).toContain('验收条件 / Acceptance')
    expect(await marketText(at(fake), {})).toContain('**l-1**')
    expect(await assetText(at(fake), 'l-1', actor)).toContain('总价 / total')
    expect(await craftText(at(fake), actor)).toContain('成本与失败后果')
    expect(await inventoryText(at(fake), actor)).toContain('授权 / Licenses')
    expect(await walletText(at(fake), actor)).toContain('VC 上限 / VC limit')
    expect(await forumText(at(fake), { referenceKind: 'quest', referenceId: 'q-1', revision: '1' })).toContain('讨论对象：任务')
    expect(await policyText(at(fake))).toContain('参数版本 / version')
  })

  it('no data：空态写明创建入口，与筛选无结果分开', async () => {
    const fake = createFakeEconomy()
    fake.state.quests = []
    fake.state.listings = []
    fake.state.crafts = []
    fake.state.licenses = []
    expect(await questListText(at(fake), {})).toContain('尚无数据 / no data')
    expect(await marketText(at(fake), {})).toContain('尚无数据 / no data')
    expect(await craftText(at(fake), actor)).toContain('尚无数据 / no data')
    expect(await inventoryText(at(fake), actor)).toContain('尚无数据 / no data')
  })

  it('filter matched nothing：有筛选但无命中', async () => {
    const fake = createFakeEconomy()
    fake.state.quests = []
    fake.state.listings = []
    expect(await questListText(at(fake), { status: 'open' })).toContain('筛选无结果 / filter matched nothing')
    expect(await marketText(at(fake), { kind: 'skill' })).toContain('筛选无结果 / filter matched nothing')
    expect(await questListText(at(fake), { status: 'bogus' })).toContain('筛选无效 / invalid filter')
  })

  it('unavailable：主体缺失、资产不存在、未指定讨论对象', async () => {
    const fake = createFakeEconomy()
    expect(await homeText(at(fake), undefined)).toContain('此区暂不可用 / unavailable')
    expect(await walletText(at(fake), undefined)).toContain('此区暂不可用 / unavailable')
    expect(await craftText(at(fake), undefined)).toContain('此区暂不可用 / unavailable')
    expect(await assetText(at(fake), 'missing', actor)).toContain('此区暂不可用 / unavailable')
    expect(await forumText(at(fake), {})).toContain('尚无数据 / no data')
  })

  it('failed：失败原因作为文本返回，其它分区照常可读', async () => {
    const fake = createFakeEconomy()
    fake.fail('policy.health', new Error('boom'))
    const home = await homeText(at(fake), actor)
    expect(home).toContain('读取失败 / failed')
    expect(home).toContain('boom')
    expect(home).toContain('可用 VC / available')

    const notFound = createFakeEconomy()
    notFound.fail('quests.read', economyError('notFound', 'gone'))
    expect(await questDetailText(at(notFound), 'q-9', actor)).toContain('ECON_NOT_FOUND')

    const rightsDown = createFakeEconomy()
    rightsDown.fail('rights.list', new Error('storage down'))
    const inventory = await inventoryText(at(rightsDown), actor)
    expect(inventory).toContain('读取失败 / failed')
    expect(inventory).toContain('作品 / Produced assets')
  })
})
