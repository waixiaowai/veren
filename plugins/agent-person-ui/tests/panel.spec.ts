/**
 * The person panel's presentation rows, driven by realistic props (the
 * sanctioned zero-machinery path): the observable is a plain stub, the inject
 * face is plain callbacks, and the assertions cover user-visible behavior.
 * 人面板的展示行，用真实形状的 props 驱动（官方认可的无机器路径）：可观察对象是普通
 * 桩，注入面是普通回调，断言覆盖用户可见行为。
 *
 * @vitest-environment jsdom
 */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PersonPanel, type PersonPanelInjected, type PersonPanelSnapshot } from '../src/client/panel.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { PersonView } from '../src/client/remote.ts'

afterEach(cleanup)

/** One stored person, as the Host returns it. 宿主返回的一个存储人。 */
function person(overrides: Partial<PersonView> = {}): PersonView {
  return {
    id: 'agent_ada', name: 'Ada', professions: ['standard'], primaryProfession: 'standard',
    createdAt: 1, updatedAt: 1, ...overrides,
  }
}

/** A plain snapshot source with manual republish. 手动重发布的普通快照源。 */
function sourceOf(snapshot: PersonPanelSnapshot): PersonPanelInjected['hooks'] {
  const listeners = new Set<() => void>()
  return {
    persons: {
      getSnapshot: () => snapshot,
      subscribe: listener => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
  }
}

/** The panel props for one snapshot. 一份快照对应的面板 props。 */
function propsOf(snapshot: PersonPanelSnapshot, injected: Partial<PersonPanelInjected> = {}): PersonPanelInjected & {
  readonly usePersons: (selector: (value: PersonPanelSnapshot) => PersonPanelSnapshot) => PersonPanelSnapshot
  readonly t: (key: keyof typeof zh) => string
} {
  const hooks = injected.hooks ?? sourceOf(snapshot)
  return {
    ...injected,
    hooks,
    usePersons: (selector: (value: PersonPanelSnapshot) => PersonPanelSnapshot) => selector(hooks.persons.getSnapshot()),
    t: key => zh[key],
  }
}

describe('person panel | 人面板', () => {
  it('renders each person as a card with name, professions, and story | 每个人渲染成带姓名/职业/故事的卡片', () => {
    render(PersonPanel(propsOf({
      persons: [
        person({ name: 'Ada', story: 'Loves proofs.', professions: ['standard', 'ptc'] }),
        person({ id: 'agent_grace', name: 'Grace', nickname: 'G', departedAt: 5 }),
      ],
      status: 'ready', error: '',
    })))
    expect(screen.getByText('Ada')).toBeTruthy()
    expect(screen.getByText('Loves proofs.')).toBeTruthy()
    expect(screen.getByText('G')).toBeTruthy()
    expect(screen.getByText('已离职')).toBeTruthy()
    expect(screen.getAllByText('主职业·standard').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('ptc')).toBeTruthy()
  })

  it('shows the empty line on an empty ready roster and no create form until asked | 空名册显示空态，未点击不出表单', () => {
    render(PersonPanel(propsOf({ persons: [], status: 'ready', error: '' })))
    expect(screen.getByText(zh.empty)).toBeTruthy()
    expect(screen.queryByLabelText(zh.nameLabel)).toBeNull()
  })

  it('shows the load failure instead of faking a roster | 读取失败显示错误而非伪造名册', () => {
    render(PersonPanel(propsOf({ persons: [], status: 'error', error: 'wire down' })))
    expect(screen.getByText(/名单读取失败/)).toBeTruthy()
    expect(screen.getByText(/wire down/)).toBeTruthy()
  })

  it('opens the create form on the create action | 点击新建打开表单', () => {
    render(PersonPanel(propsOf({ persons: [], status: 'ready', error: '' })))
    screen.getByText(zh.createAction).click()
    expect(screen.getByLabelText(zh.nameLabel)).toBeTruthy()
    expect(screen.getByLabelText(zh.storyLabel)).toBeTruthy()
  })

  it('the avatar falls back to the initial tile when no URL is set | 无 URL 时回落首字母瓦片', () => {
    render(PersonPanel(propsOf({ persons: [person({ name: 'Ada' })], status: 'ready', error: '' })))
    expect(screen.getByText('A')).toBeTruthy()
  })
})
