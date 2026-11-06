// @vitest-environment jsdom
/**
 * The panel's presentation behavior: four states, keyboard tab switching and
 * locale-owned copy. A subject switch remounts the screen, which is the behavior
 * AC-14 asks for.
 *
 * 面板的呈现行为：四态、键盘切页签与本地化文案。切换主体会重挂载屏幕，这正是 AC-14 要求的行为。
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EconomyPanel, type EconomyPanelProps } from '../src/client/panel.tsx'
import { enCopy } from '../src/client/locales.ts'
import type { EconomyActions } from '../src/client/source.ts'
import { EMPTY_SNAPSHOT, type GodView, type PanelSnapshot } from '../src/client/types.ts'

/** A whole-economy view for the founder screen. 创始人屏幕用的全生态视图。 */
const GOD_VIEW: GodView = {
  asOf: 1, supply: 123, recycle: 0,
  accounts: [{ ownerKind: 'person', ownerId: 'person_a', controllerId: 'ctrl_a', available: 123, held: 0 }],
  quests: { open: 1 }, settlements: { paid: 0, refunded: 0, disputed: 0, total: 0 },
  listings: 0, orders: 0, licenses: 0, consumptions: 0,
  usage: { reportedRows: 1, unreportedRows: 0, byPerson: [{ personId: 'person_a', sessions: 1, outputTokens: 9, reported: true }] },
  auditRows: 1,
}

// 宿主原语以 CSS Modules 发布，Node 测试环境不能直接加载 .css；这里换成同形的原生控件，
// 让用例只断言面板自己的行为。
// The host primitives publish CSS Modules, which the Node test environment cannot load; this
// substitutes same-shaped native controls so cases assert the panel's own behavior only.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Button: (props: React.ComponentProps<'button'>) => (
    <button type={props.type ?? 'button'} disabled={props.disabled} onClick={props.onClick}>{props.children}</button>
  ),
  Input: (props: React.ComponentProps<'input'>) => (
    <input value={props.value} onChange={props.onChange} aria-label={props['aria-label']} />
  ),
  Tag: (props: { readonly children?: React.ReactNode }) => <span>{props.children}</span>,
}))

afterEach(cleanup)

/** A no-op action. 一个空动作。 */
const noop = async (): Promise<void> => {}

/**
 * Build the full action group, overriding only what a case exercises.
 * @param overrides - the actions the case replaces.
 * @returns the action group.
 */
function actionsOf(overrides: Partial<EconomyActions> = {}): EconomyActions {
  return {
    setTab: noop, applySubject: noop, refresh: noop, openQuest: noop, publishQuest: noop,
    claimQuest: noop, deliverQuest: noop, settleQuest: noop, cancelQuest: noop, buyListing: noop,
    createCraft: noop, fundCraft: noop, advanceCraft: noop, reviewCraft: noop,
    saveAllowance: noop, savePolicy: noop, ...overrides,
  }
}

/**
 * Build the panel props over one snapshot.
 * @param snapshot - the snapshot to render.
 * @param actions - the action group.
 * @returns the props.
 */
function propsOf(snapshot: PanelSnapshot, actions: EconomyActions = actionsOf()): EconomyPanelProps {
  return {
    useEconomy: (selector: (state: PanelSnapshot) => unknown) => selector(snapshot),
    hooks: { economy: { getSnapshot: () => snapshot, subscribe: () => () => undefined } },
    actions,
    openPage: async () => true,
    loadIdentities: async () => [],
    loadGodView: async () => GOD_VIEW,
    t: (key: keyof typeof enCopy) => enCopy[key],
  } as unknown as EconomyPanelProps
}

describe('states', () => {
  it('renders a progressbar while loading', () => {
    render(<EconomyPanel {...propsOf({ ...EMPTY_SNAPSHOT, status: 'loading', subject: undefined })} />)
    expect(screen.getByRole('progressbar')).toBeTruthy()
  })

  it('renders an alert with a retry on failure', () => {
    const refresh = vi.fn(async () => undefined)
    render(<EconomyPanel {...propsOf({
      ...EMPTY_SNAPSHOT, status: 'error', errorCode: 'ECON_FORBIDDEN', subject: undefined,
    }, actionsOf({ refresh }))} />)
    expect(screen.getByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByText(enCopy.retry))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('asks for a subject instead of reading a foreign scope', () => {
    render(<EconomyPanel {...propsOf({ ...EMPTY_SNAPSHOT, status: 'ready', subject: undefined })} />)
    expect(screen.getByText(enCopy.needsSubject)).toBeTruthy()
  })

  it('renders the empty copy a screen owns', () => {
    render(<EconomyPanel {...propsOf({
      ...EMPTY_SNAPSHOT, status: 'ready', tab: 'quests',
      subject: { personId: 'person_a', controllerId: 'ctrl_a' }, quests: [],
    })} />)
    expect(screen.getByText(enCopy.emptyQuests)).toBeTruthy()
  })
})

describe('founder view', () => {
  it('renders every account and the audit count without an acting subject', async () => {
    render(<EconomyPanel {...propsOf({ ...EMPTY_SNAPSHOT, status: 'ready', tab: 'god', subject: undefined })} />)
    expect(await screen.findByText(enCopy.godTitle)).toBeTruthy()
    expect(screen.getAllByText(/person_a/).length).toBeGreaterThan(0)
    expect(screen.getByText(/123 \+ 0 VC/)).toBeTruthy()
    expect(screen.getByText(enCopy.godAudit)).toBeTruthy()
  })
})

describe('keyboard and subject', () => {
  it('moves the tab with the arrow keys and activates it', () => {
    const setTab = vi.fn(async () => undefined)
    render(<EconomyPanel {...propsOf({
      ...EMPTY_SNAPSHOT, status: 'ready', subject: { personId: 'p', controllerId: 'c' },
    }, actionsOf({ setTab }))} />)
    const home = screen.getByRole('tab', { name: enCopy.tabHome })
    fireEvent.keyDown(home, { key: 'ArrowRight' })
    expect(setTab).toHaveBeenCalledWith('quests')
    fireEvent.keyDown(home, { key: 'End' })
    expect(setTab).toHaveBeenCalledWith('god')
    fireEvent.keyDown(home, { key: 'Home' })
    expect(setTab).toHaveBeenCalledWith('home')
  })

  it('submits the acting subject from the header form', () => {
    const applySubject = vi.fn(async () => undefined)
    render(<EconomyPanel {...propsOf(EMPTY_SNAPSHOT, actionsOf({ applySubject }))} />)
    fireEvent.change(screen.getAllByRole('textbox')[0] as HTMLElement, { target: { value: 'person_x' } })
    fireEvent.change(screen.getAllByRole('textbox')[1] as HTMLElement, { target: { value: 'ctrl_x' } })
    fireEvent.submit(screen.getAllByRole('textbox')[0]?.closest('form') as HTMLFormElement)
    expect(applySubject).toHaveBeenCalledWith({ personId: 'person_x', controllerId: 'ctrl_x' })
  })

  it('refuses to submit an incomplete identity and says what is missing', () => {
    const applySubject = vi.fn(async () => undefined)
    render(<EconomyPanel {...propsOf(EMPTY_SNAPSHOT, actionsOf({ applySubject }))} />)
    fireEvent.change(screen.getAllByRole('textbox')[0] as HTMLElement, { target: { value: 'person_x' } })
    fireEvent.submit(screen.getAllByRole('textbox')[0]?.closest('form') as HTMLFormElement)
    expect(applySubject).not.toHaveBeenCalled()
    expect(screen.getByText(enCopy.subjectIncomplete)).toBeTruthy()
  })

  it('picks the acting subject from the known-identity directory', async () => {
    const applySubject = vi.fn(async () => undefined)
    const loadIdentities = async () => [{ personId: 'trial_alice', controllerId: 'trial_ctrl_alice' }]
    const props = { ...propsOf(EMPTY_SNAPSHOT, actionsOf({ applySubject })), loadIdentities }
    render(<EconomyPanel {...props} />)
    const select = await screen.findByRole('combobox')
    fireEvent.change(select, { target: { value: 'trial_alice' } })
    await vi.waitFor(() => {
      expect(applySubject).toHaveBeenCalledWith({ personId: 'trial_alice', controllerId: 'trial_ctrl_alice' })
    })
  })

  it('opens a page session carrying the acting subject when the deployment mounts one', async () => {
    const openPage = vi.fn(async () => true)
    const props = { ...propsOf({
      ...EMPTY_SNAPSHOT, status: 'ready', subject: { personId: 'person_a', controllerId: 'ctrl_a' },
    }), openPage }
    render(<EconomyPanel {...props} />)
    fireEvent.click(screen.getByText(enCopy.openAsPerson))
    await vi.waitFor(() => {
      expect(openPage).toHaveBeenCalledWith('/apps/economy/quests/?personId=person_a&controllerId=ctrl_a')
    })
  })

  it('says so when the deployment has no page-session remote', async () => {
    const openPage = vi.fn(async () => false)
    const props = { ...propsOf({
      ...EMPTY_SNAPSHOT, status: 'ready', subject: { personId: 'person_a', controllerId: 'ctrl_a' },
    }), openPage }
    render(<EconomyPanel {...props} />)
    fireEvent.click(screen.getByText(enCopy.openAsPerson))
    expect(await screen.findByText(enCopy.openUnavailable)).toBeTruthy()
  })
})
