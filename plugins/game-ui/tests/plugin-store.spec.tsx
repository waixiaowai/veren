// @vitest-environment jsdom
/**
 * The plugin store and author workbench behavior over the injected gateway: the
 * catalogue shows public offers only, buying grants a license, trials report the
 * server's limits, feedback is private until explicitly public, resolving needs a
 * passing test case, a delisted offer keeps its license but loses its public detail,
 * upgrades move the license, publishing is refused without a verified claim, and
 * every refusal shows the server code verbatim.
 *
 * 插件商店与作者工作台在注入网关上的行为：目录只显示公开商品、购买产生授权、试用报告服务端限额、反馈除非显式
 * 公开否则私有、解决需要通过的测试案例、下架商品保留授权但失去公开详情、升级移动授权版本、未认证不能发布，
 * 每次拒绝原样展示服务端错误码。
 */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GamePanelBody } from '../src/client/body.tsx'
import type { PanelCopy } from '../src/client/controls.tsx'
import { enCopy } from '../src/client/locales.ts'
import type { PluginGateway } from '../src/client/plugin-gateway.ts'
import { PluginStubGateway } from '../src/client/plugin-stub.ts'
import { createStubState } from '../src/client/plugin-stub-data.ts'
import { CHARACTER, fetchMock, resetServer, translate } from './harness.ts'

/** The copy the panel reads in these cases. 这些用例中面板读取的文案。 */
const t: PanelCopy = (key, params) => translate(key, params)

/** One fresh in-memory gateway per panel mount. 每次面板挂载一份全新的内存网关。 */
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
async function renderPanel(): Promise<void> {
  render(<GamePanelBody sessionId="sess-1" t={t} createGateway={createStubGateway} />)
  await screen.findByText(CHARACTER.names)
}

/** Open the plugin store and wait for the catalogue. 打开插件商店并等待目录加载。 */
async function openStore(): Promise<void> {
  fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStore }))
  await screen.findAllByText('Game tools')
}

/** Open the author workbench and wait for its aggregate. 打开作者工作台并等待聚合加载。 */
async function openAuthor(): Promise<void> {
  fireEvent.click(screen.getByRole('tab', { name: enCopy.tabAuthor }))
  await screen.findByText(new RegExp(enCopy.pendingOwner))
}

/** The section that owns one heading. 拥有某个标题的区块。 */
function sectionOf(title: string): HTMLElement {
  const section = screen.getByRole('heading', { name: title }).closest('section')
  if (section === null) throw new Error(`no section ${title}`)
  return section
}

/** Open one public offer from the catalogue. 从目录打开一个公开商品。 */
function openOffer(title: string): void {
  const link = within(sectionOf(enCopy.pluginStore)).getAllByText(title)[0]
  if (link === undefined) throw new Error(`no offer ${title}`)
  fireEvent.click(link)
}

/** The table row inside one scope that contains one text. 某范围内包含某段文字的表行。 */
function rowOf(scope: HTMLElement, text: string): HTMLElement {
  const row = within(scope).getAllByText(text)[0]?.closest('tr')
  if (row === null || row === undefined) throw new Error(`no row ${text}`)
  return row
}

/** Type into one labelled text field. 在一个带标签的文本框里输入。 */
function type(name: string, value: string): void {
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
}

describe('catalogue, licenses and purchase', () => {
  it('keeps drafts out of the public catalogue', async () => {
    await renderPanel()
    await openStore()
    expect(within(sectionOf(enCopy.pluginStore)).getByText('Game tools')).toBeTruthy()
    expect(screen.queryByText('Ship kit')).toBeNull()
  })

  it('grants a license after buying an exact version', async () => {
    await renderPanel()
    await openStore()
    openOffer('Note helper')
    fireEvent.click(await screen.findByRole('button', { name: enCopy.buyVersion }))
    await screen.findByText(enCopy.purchased)
    expect(within(sectionOf(enCopy.myLicenses)).getAllByText('Note helper').length).toBeGreaterThan(0)
  })

  it('shows "already the latest version" instead of an upgrade button once the current version is licensed', async () => {
    await renderPanel()
    await openStore()
    openOffer('Note helper')
    fireEvent.click(await screen.findByRole('button', { name: enCopy.buyVersion }))
    await screen.findByText(enCopy.purchased)
    expect(await screen.findByText(enCopy.latestVersion)).toBeTruthy()
    expect(screen.queryByRole('button', { name: enCopy.upgradeVersion })).toBeNull()
  })

  it('renders multiple licenses of one offer without duplicate-key warnings', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const state = createStubState('person_a')
    state.licenses.push({
      licenseId: 'license-3', personId: 'person_a', offerName: '@veren/game-tools', version: '1.2.0',
      orderId: 'order-3', scope: { tools: [{ name: 'pwsh' }], skills: [], tokenCost: 12000 }, createTime: 8,
    })
    state.licenses.push({
      personId: 'person_a', offerName: '@veren/game-tools', version: '1.0.0',
      orderId: 'order-4', scope: { tools: [], skills: [], tokenCost: 0 }, createTime: 9,
    })
    const createGateway = (): PluginGateway => new PluginStubGateway(state)
    render(<GamePanelBody sessionId="sess-1" t={t} createGateway={createGateway} />)
    await screen.findByText(CHARACTER.names)
    await openStore()
    const licenses = sectionOf(enCopy.myLicenses)
    expect(within(licenses).getAllByText('1.1.0').length).toBeGreaterThan(0)
    expect(within(licenses).getAllByText('1.2.0').length).toBeGreaterThan(0)
    expect(within(licenses).getAllByText('1.0.0').length).toBeGreaterThan(0)
    const keyWarnings = error.mock.calls.map(args => args.map(String).join(' ')).filter(text => /same key/i.test(text))
    expect(keyWarnings).toEqual([])
    error.mockRestore()
  })

  it('renders a repeated purchase as already owned, still without duplicate-key warnings', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await renderPanel()
    await openStore()
    openOffer('Note helper')
    fireEvent.click(await screen.findByRole('button', { name: enCopy.buyVersion }))
    await screen.findByText(enCopy.purchased)
    fireEvent.click(screen.getByRole('button', { name: enCopy.buyVersion }))
    await screen.findByText(enCopy.alreadyOwned)
    const licenses = sectionOf(enCopy.myLicenses)
    expect(within(licenses).getAllByText('Note helper').length).toBe(1)
    const keyWarnings = error.mock.calls.map(args => args.map(String).join(' ')).filter(text => /same key/i.test(text))
    expect(keyWarnings.join('\n')).toBe('')
    error.mockRestore()
  })

  it('reports the server-quoted trial limits instead of inventing them', async () => {
    await renderPanel()
    await openStore()
    openOffer('Game tools')
    fireEvent.click(await screen.findByRole('button', { name: enCopy.startTrial }))
    await screen.findByText(enCopy.trialStarted)
    expect(screen.getByText(/Trial workspace: 2000 tokens \/ 15 minutes/)).toBeTruthy()
    expect(screen.getByText(/trials\/person_a/)).toBeTruthy()
  })

  it('keeps a delisted offer readable for its license but refuses its public detail', async () => {
    await renderPanel()
    await openStore()
    const licenses = sectionOf(enCopy.myLicenses)
    const link = within(licenses).getAllByText('@veren/legacy-bridge')[0]
    if (link === undefined) throw new Error('no legacy license')
    fireEvent.click(link)
    expect(await screen.findByText(/GAME_NOT_FOUND/)).toBeTruthy()
    expect(screen.queryByText(enCopy.buyVersion)).toBeNull()
    expect(within(sectionOf(enCopy.myLicenses)).getAllByText('@veren/legacy-bridge').length).toBeGreaterThan(0)
  })

  it('moves the license to the chosen newer version on upgrade', async () => {
    await renderPanel()
    await openStore()
    const licenses = sectionOf(enCopy.myLicenses)
    const link = within(licenses).getAllByText('Game tools')[0]
    if (link === undefined) throw new Error('no game-tools license')
    fireEvent.click(link)
    fireEvent.click(await screen.findByRole('button', { name: enCopy.upgradeVersion }))
    await screen.findByText(enCopy.upgraded)
    expect(within(sectionOf(enCopy.myLicenses)).getAllByText('1.2.0').length).toBeGreaterThan(0)
  })
})

describe('feedback and test cases', () => {
  it('keeps feedback private until the reporter explicitly publishes it', async () => {
    await renderPanel()
    await openStore()
    openOffer('Game tools')
    await screen.findByText(enCopy.feedbackTitle)
    type(enCopy.feedbackTitle, 'Private note')
    type(enCopy.feedbackBody, 'Only the author should see this.')
    type(enCopy.runReference, 'run-private-1')
    fireEvent.click(screen.getByRole('button', { name: enCopy.submitFeedbackAction }))
    await screen.findByText(enCopy.feedbackSubmitted)
    expect(screen.getByText(/Public feedback: 1/)).toBeTruthy()
    type(enCopy.feedbackTitle, 'Public note')
    type(enCopy.feedbackBody, 'Everyone should see this.')
    type(enCopy.runReference, 'run-public-1')
    fireEvent.click(screen.getByRole('checkbox', { name: enCopy.visibilityPublic }))
    fireEvent.click(screen.getByRole('button', { name: enCopy.submitFeedbackAction }))
    expect(await screen.findByText(/Public feedback: 2/)).toBeTruthy()
  })

  it('shows the server code when feedback submission is refused', async () => {
    await renderPanel()
    await openStore()
    openOffer('Game tools')
    fireEvent.click(await screen.findByRole('button', { name: enCopy.submitFeedbackAction }))
    expect(await screen.findByText(/GAME_INVALID_INPUT/)).toBeTruthy()
  })

  it('keeps resolve disabled until a passing test case exists for that version', async () => {
    await renderPanel()
    await openAuthor()
    const queue = sectionOf(enCopy.pendingFeedback)
    const proven = rowOf(queue, 'Crashes on an empty workspace')
    const unproven = rowOf(queue, 'Upgrade lost my notes')
    expect(within(proven).getByRole('button', { name: enCopy.resolveFeedback }).hasAttribute('disabled')).toBe(false)
    expect(within(unproven).getByRole('button', { name: enCopy.resolveFeedback }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(within(proven).getByRole('button', { name: enCopy.resolveFeedback }))
    await screen.findByText(enCopy.resolved)
  })

  it('refuses to publish a draft whose author claim is unverified', async () => {
    await renderPanel()
    await openAuthor()
    fireEvent.click(await screen.findByRole('button', { name: enCopy.publish }))
    expect(await screen.findByText(/GAME_NOT_OWNER/)).toBeTruthy()
  })

  it('publishes a new version and shows it in the version history', async () => {
    await renderPanel()
    await openAuthor()
    const form = sectionOf(enCopy.publishVersion)
    fireEvent.change(within(form).getByRole('textbox', { name: enCopy.version }), { target: { value: '1.3.0' } })
    type(enCopy.tools, 'demo_assemble')
    type(enCopy.changes, 'Faster review')
    type(enCopy.testEvidence, 'Review case passes')
    type(enCopy.upgradeAdvice, 'Upgrade for speed')
    fireEvent.click(screen.getByRole('button', { name: enCopy.publishVersionAction }))
    await screen.findByText(enCopy.versionPublished)
    expect(screen.getAllByText('1.3.0').length).toBeGreaterThan(0)
  })

  it('starts a test-case run and shows the server status', async () => {
    await renderPanel()
    await openAuthor()
    const row = rowOf(document.body, '1. run in a 20k-file workspace')
    fireEvent.click(within(row).getByRole('button', { name: enCopy.runTest }))
    await screen.findByText(enCopy.testRan)
    expect(screen.getAllByText('running').length).toBeGreaterThan(0)
  })
})

describe('no session', () => {
  it('renders no plugin write surface at all', () => {
    render(<GamePanelBody sessionId={undefined} t={t} />)
    expect(screen.queryByText(enCopy.pluginStore)).toBeNull()
    expect(screen.queryByText(enCopy.myLicenses)).toBeNull()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
