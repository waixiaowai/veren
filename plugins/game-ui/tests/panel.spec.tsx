// @vitest-environment jsdom
/**
 * The panel's presentation and identity behavior: with no host session it must
 * prompt and expose no write; with one, every request carries `x-game-session`, a
 * refusal shows the server's own code, every tab renders, the plugin store and the
 * author workbench are reachable, and no form asks the player for their identity.
 *
 * 面板的呈现与身份行为：没有宿主会话时必须提示且不暴露写入；有会话时每个请求都带 `x-game-session`；
 * 拒绝显示服务端自己的错误码；每个页签可渲染；插件商店与作者工作台可达；任何表单都不要求玩家填写身份。
 */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GamePanelBody } from '../src/client/body.tsx'
import type { PanelCopy } from '../src/client/controls.tsx'
import { enCopy } from '../src/client/locales.ts'
import type { PluginGateway } from '../src/client/plugin-gateway.ts'
import { PluginStubGateway } from '../src/client/plugin-stub.ts'
import {
  CHARACTER, METRICS, QUEST, UUID, calls, fail, fetchMock, ok, resetServer, routes, sessionHeaderOf, translate,
} from './harness.ts'

/** The copy the panel reads in these cases. 这些用例中面板读取的文案。 */
const t: PanelCopy = (key, params) => translate(key, params)

/** One fresh in-memory gateway for the plugin tabs. 插件页签用的一次性内存网关。 */
const createStubGateway = (): PluginGateway => PluginStubGateway.forPerson('person_a')

beforeEach(() => {
  resetServer()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** Render the panel and wait for its first load. 渲染面板并等待首次加载完成。 */
async function renderPanel(sessionId: string = 'sess-1'): Promise<void> {
  render(<GamePanelBody sessionId={sessionId} t={t} createGateway={createStubGateway} />)
  await screen.findByText(CHARACTER.names)
}

describe('without a host session', () => {
  it('prompts for a conversation and exposes no write surface', () => {
    render(<GamePanelBody sessionId={undefined} t={t} />)
    expect(screen.getByRole('alert').textContent).toContain(enCopy.needsSession)
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('with a host session', () => {
  it('sends x-game-session on every private read', async () => {
    await renderPanel()
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(sessionHeaderOf(call)).toBe('sess-1')
    expect(calls.find(call => call.path === '/game/character/api/session')).toBeDefined()
  })

  it('reads the private quest book as the bound person', async () => {
    await renderPanel()
    const call = calls.find(entry => entry.path === '/game/character/api/quests')
    expect(call).toBeDefined()
    expect(call?.url).toContain('personId=person_a')
    expect(sessionHeaderOf(call as (typeof calls)[number])).toBe('sess-1')
  })

  it('shows the server code for a refused dispatch instead of a success', async () => {
    routes.set('POST /game/api/quests/quest-1/run', () => fail(409, 'GAME_CONFLICT', 'quest already completed'))
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabQuests }))
    fireEvent.click(await screen.findByText(enCopy.takeRun))
    const line = await screen.findByText(/GAME_CONFLICT/)
    expect(line.textContent).toContain(enCopy.errorPrefix)
    expect(line.textContent).not.toContain(enCopy.runDispatched)
  })

/** The section that owns one heading. 拥有某个标题的区块。 */
function sectionOf(title: string): HTMLElement {
  const section = screen.getByRole('heading', { name: title }).closest('section')
  if (section === null) throw new Error(`no section ${title}`)
  return section
}

  it('lists public plugin offers with their authors', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStore }))
    expect(await screen.findAllByText('Game tools')).toBeTruthy()
    expect(screen.getAllByText('Ada').length).toBeGreaterThan(0)
    expect(screen.queryByText('Ship kit')).toBeNull()
  })

  it('opens a plugin detail with versions and declared capabilities', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStore }))
    await screen.findAllByText('Game tools')
    const link = within(sectionOf(enCopy.pluginStore)).getAllByText('Game tools')[0]
    if (link === undefined) throw new Error('no catalogue row')
    fireEvent.click(link)
    expect(await screen.findByText(enCopy.knownIssues, { exact: false })).toBeTruthy()
    expect(screen.getAllByText('1.2.0').length).toBeGreaterThan(0)
    expect(screen.getByText(enCopy.startTrial)).toBeTruthy()
  })

  it('renders the author workbench for the bound person', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabAuthor }))
    expect(await screen.findByText(new RegExp(enCopy.pendingOwner))).toBeTruthy()
    expect(screen.getByText(enCopy.myPlugins)).toBeTruthy()
    expect(screen.getAllByText('Game tools').length).toBeGreaterThan(0)
  })
})

describe('every tab renders given props', () => {
  /** One tab key and a string that tab must render. 一个页签键与该页签必须渲染的字符串。 */
  const CASES: readonly { readonly tab: keyof typeof enCopy; readonly expectText: string }[] = [
    { tab: 'tabCharacter', expectText: enCopy.attributes },
    { tab: 'tabQuests', expectText: QUEST.title },
    { tab: 'tabStore', expectText: 'Note helper' },
    { tab: 'tabAuthor', expectText: enCopy.myPlugins },
    { tab: 'tabMetrics', expectText: METRICS[0]?.goalTitle ?? '' },
    { tab: 'tabStudio', expectText: enCopy.studioCreate },
    { tab: 'tabPlan', expectText: enCopy.planTools },
  ]
  for (const entry of CASES) {
    it(`renders the ${entry.tab} tab`, async () => {
      await renderPanel()
      fireEvent.click(screen.getByRole('tab', { name: enCopy[entry.tab] }))
      expect(await screen.findByText(entry.expectText)).toBeTruthy()
    })
  }
  it('renders the plugin-economy plan shape from licensed tools, skills and licenses', async () => {
    routes.set('GET /game/character/api/characters/person_a/plan', () => ok({
      personId: 'person_a', tools: ['grep', 'read', 'demo_assemble'],
      skills: [{
        id: 'demo-assembly', name: 'Demo assembly', plugin: '@veren/game-demo-tool',
        levelSteps: { '1': ['read', 'write'], '2': ['read', 'write', 'cite'] }, budgetBp: 500, checks: ['content-non-empty'],
      }],
      licenses: [{
        licenseId: 'license-1', personId: 'person_a', offerName: '@veren/game-demo-tool', version: '0.1.0',
        orderId: 'order-1', scope: { tools: [{ name: 'demo_assemble' }], skills: [], tokenCost: 0 }, createTime: 1,
      }],
      steps: ['sketch', 'carve'], checks: ['content-non-empty'], budget: 100000, fingerprint: 'fp-abc123',
    }))
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabPlan }))
    expect(await screen.findByText(enCopy.planTools)).toBeTruthy()
    expect(screen.getAllByText(/demo_assemble/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Demo assembly — @veren\/game-demo-tool · L1\/L2 · budget 500bp · content-non-empty/)).toBeTruthy()
    expect(screen.getByText('@veren/game-demo-tool@0.1.0 (demo_assemble)')).toBeTruthy()
    expect(screen.getByText(/fp-abc123/)).toBeTruthy()
    expect(screen.queryByText('durability')).toBeNull()
  })
})

describe('studio contracts', () => {
  it('opens a studio book and reaches the contract entry', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStudio }))
    fireEvent.click(screen.getByText(enCopy.loadStudio))
    expect(await screen.findByText(enCopy.contractCreate)).toBeTruthy()
    expect(screen.getAllByText(enCopy.contractWorker).length).toBeGreaterThan(0)
    expect(screen.getByText(enCopy.fund)).toBeTruthy()
  })

  it('fills contract parties from the person directory instead of typed ids', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStudio }))
    fireEvent.click(screen.getByText(enCopy.loadStudio))
    await screen.findByText(enCopy.contractCreate)
    expect(screen.getAllByRole('option', { name: /Ada/ }).length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByRole('option', { name: /Grace/ }).length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('option', { name: /Departed Dan/ })).toBeNull()
    expect(screen.queryByRole('textbox', { name: enCopy.contractWorker })).toBeNull()
  })
})

describe('a host identity without a character', () => {  it('offers creation without asking for any id', async () => {
    routes.set('GET /game/character/api/session', () => okSessionWithoutCharacter())
    render(<GamePanelBody sessionId="sess-2" t={t} />)
    expect(await screen.findByText(enCopy.createCharacter)).toBeTruthy()
    fireEvent.click(screen.getByText(enCopy.create))
    await screen.findByText(enCopy.actionDone)
    const write = calls.find(call => call.path === '/game/character/api/characters')
    expect(write).toBeDefined()
    const body = JSON.parse(String(write?.init.body)) as { readonly requestId: string; readonly profession: string }
    expect(body.requestId).toMatch(UUID)
    expect(body.profession).toBe('')
  })
})

/** The session answer for a bound person who has no character yet. 绑定人尚无角色的会话答复。 */
function okSessionWithoutCharacter(): { readonly status: number; readonly body: unknown } {
  return {
    status: 200,
    body: { ok: true, data: { principal: { source: 'browser', personId: 'person_new', canActForAny: false }, character: null } },
  }
}
