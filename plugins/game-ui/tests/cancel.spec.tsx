// @vitest-environment jsdom
/**
 * The cancel and stop entries: a taken quest returns to open, an in-progress goal
 * stops through the runner, a funded contract cancels for its organizer, an open
 * project cancels, and every refusal shows the server's own code.
 *
 * 取消与停止入口：已接取委托回到开放、进行中的目标经运行器停止、已注资合同由组织者取消、开放项目可取消，
 * 每次拒绝都显示服务端自己的错误码。
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GamePanelBody } from '../src/client/body.tsx'
import type { PanelCopy } from '../src/client/controls.tsx'
import { enCopy } from '../src/client/locales.ts'
import { CHARACTER, CONTRACT, PROJECT, QUEST, calls, fail, fetchMock, ok, resetServer, routes, translate } from './harness.ts'

/** The copy the panel reads in these cases. 这些用例中面板读取的文案。 */
const t: PanelCopy = (key, params) => translate(key, params)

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
  render(<GamePanelBody sessionId={sessionId} t={t} />)
  await screen.findByText(CHARACTER.names)
}

/** Open the studio book after the panel's first load. 在面板首次加载后打开工作室簿。 */
async function openStudioBook(): Promise<void> {
  fireEvent.click(screen.getByRole('tab', { name: enCopy.tabStudio }))
  fireEvent.click(screen.getByText(enCopy.loadStudio))
  await screen.findByText(enCopy.contractCreate)
}

describe('quest cancellation', () => {
  it('returns a taken quest to open after the server accepts the cancel', async () => {
    let status = 'taken'
    routes.set('GET /game/character/api/quests', () => ok([{ ...QUEST, status }]))
    routes.set('POST /game/character/api/characters/person_a/quests/quest-1/cancel', () => {
      status = 'open'
      return ok({ status: 'open' })
    })
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabQuests }))
    fireEvent.click(await screen.findByText(enCopy.cancelQuest))
    expect(await screen.findByText('open')).toBeTruthy()
    expect(screen.getByText(enCopy.questCancelled)).toBeTruthy()
  })

  it('shows GAME_CONFLICT when the server refuses the cancel', async () => {
    routes.set('GET /game/character/api/quests', () => ok([{ ...QUEST, status: 'taken' }]))
    routes.set('POST /game/character/api/characters/person_a/quests/quest-1/cancel', () =>
      fail(409, 'GAME_CONFLICT', 'quest already completed'))
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabQuests }))
    fireEvent.click(await screen.findByText(enCopy.cancelQuest))
    const line = await screen.findByText(/GAME_CONFLICT/)
    expect(line.textContent).toContain(enCopy.errorPrefix)
    expect(line.textContent).not.toContain(enCopy.actionDone)
  })

  it('offers no cancel or stop entry without a host session', () => {
    render(<GamePanelBody sessionId={undefined} t={t} />)
    expect(screen.queryByText(enCopy.cancelQuest)).toBeNull()
    expect(screen.queryByText(enCopy.stopWork)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('stopping in-progress work', () => {
  it('starts a work and stops it through the runner route', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: enCopy.tabQuests }))
    fireEvent.click(await screen.findByText(enCopy.takeRun))
    fireEvent.click(await screen.findByText(enCopy.stopWork))
    await screen.findByText(enCopy.workStopped)
    expect(calls.find(call => call.path === '/game/api/goals/goal-1/stop')).toBeDefined()
    expect(screen.queryByText(enCopy.stopWork)).toBeNull()
  })
})

describe('contract and project cancellation', () => {
  it('cancels a funded contract as its organizer and reports the refund', async () => {
    routes.set('GET /game/character/api/studios/studio-1/contracts', () => ok([{ ...CONTRACT, status: 'funded' }]))
    await renderPanel()
    await openStudioBook()
    fireEvent.click(screen.getByText(enCopy.cancelContract))
    await screen.findByText(enCopy.contractCancelled)
    expect(calls.find(call => call.path === '/game/character/api/contracts/contract-1/cancel')).toBeDefined()
  })

  it('hides the contract cancel from a viewer who is not the organizer', async () => {
    routes.set('GET /game/character/api/studios/studio-1/contracts', () =>
      ok([{ ...CONTRACT, status: 'funded', organizer: 'person_b' }]))
    await renderPanel()
    await openStudioBook()
    expect(screen.queryByText(enCopy.cancelContract)).toBeNull()
  })

  it('cancels an open project from the character tab', async () => {
    let status = 'open'
    routes.set('GET /game/character/api/characters/person_a/projects', () => ok([{ ...PROJECT, status }]))
    routes.set('POST /game/character/api/characters/person_a/projects/project-1/cancel', () => {
      status = 'cancelled'
      return ok({ status: 'cancelled' })
    })
    await renderPanel()
    fireEvent.click(screen.getByText(enCopy.cancelProject))
    await screen.findByText(enCopy.projectCancelled)
    expect(await screen.findByText('cancelled')).toBeTruthy()
  })
})

describe('studio membership actions', () => {
  it('adds a directory person and contributes VC from the studio book', async () => {
    await renderPanel()
    await openStudioBook()
    fireEvent.click(screen.getByRole('button', { name: enCopy.addMember }))
    await screen.findByText(enCopy.actionDone)
    const added = calls.find(call => call.path === '/game/character/api/studios/studio-1/members' && call.init.method === 'POST')
    expect(added).toBeDefined()
    const body = JSON.parse(String(added?.init.body)) as { readonly personId: string; readonly role: string }
    expect(body.personId).toBe('person_b')
    expect(body.role).toBe('member')
    fireEvent.click(screen.getByRole('button', { name: enCopy.contributeAction }))
    await vi.waitFor(() => {
      expect(calls.find(call => call.path === '/game/character/api/studios/studio-1/contribute' && call.init.method === 'POST')).toBeDefined()
    })
  })
})
