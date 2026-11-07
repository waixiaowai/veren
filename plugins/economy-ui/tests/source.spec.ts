/**
 * The source's behavior without React: one loader per tab, stale responses
 * dropped after a subject switch, and a refusal carried as a code the panel can
 * show. These are the rules AC-12 and AC-14 depend on.
 *
 * 源在 React 之外的行为：每页签一个加载器、切换主体后到达的旧响应被丢弃、拒绝以面板可显示的码带出。
 * 这些是 AC-12 与 AC-14 依赖的规则。
 */

import { describe, expect, it } from 'vitest'
import { EconomyClient, EconomyApiError, type Subject } from '../src/client/api.ts'
import { EconomySource } from '../src/client/source.ts'
import { EMPTY_SNAPSHOT } from '../src/client/types.ts'

/** A subject used by the cases. 用例使用的主体。 */
const SUBJECT: Subject = { personId: 'person_a', controllerId: 'ctrl_a' }

/** One canned response. 一个预置响应。 */
type Canned = { readonly ok: boolean; readonly data?: unknown; readonly code?: string; readonly message?: string }

/**
 * Build a fetch stand-in answering from a queue of canned responses.
 * @param answer - one function turning a URL into a canned response.
 * @returns a fetch implementation.
 */
function fakeFetch(answer: (url: string) => Promise<Canned>): typeof fetch {
  return async input => {
    const canned = await answer(String(input))
    return { json: async () => canned } as Response
  }
}

/** A source over a client whose every call resolves to one payload. 每次调用都解析为同一载荷的源。 */
function sourceOf(answer: (url: string) => Promise<Canned>): EconomySource {
  const holder: { current: Subject | undefined } = { current: SUBJECT }
  const client = new EconomyClient(fakeFetch(answer), () => holder.current)
  return new EconomySource(client, holder.current)
}

describe('tab loading', () => {
  it('starts empty and loads the requested tab into the snapshot', async () => {
    const source = sourceOf(async () => ({ ok: true, data: { budget: null, quests: [], licenses: [] } }))
    expect(source.observable.getSnapshot().tab).toBe('home')
    let changes = 0
    source.observable.subscribe(() => { changes += 1 })
    await source.actions.setTab('quests')
    const snapshot = source.observable.getSnapshot()
    expect(snapshot.tab).toBe('quests')
    expect(snapshot.status).toBe('ready')
    expect(snapshot.quests).toEqual({ budget: null, quests: [], licenses: [] } as never)
    expect(changes).toBeGreaterThanOrEqual(2)
  })

  it('keeps a refusal as its stable code', async () => {
    const source = sourceOf(async () => ({ ok: false, code: 'ECON_FORBIDDEN', message: 'no identity' }))
    await source.actions.refresh()
    const snapshot = source.observable.getSnapshot()
    expect(snapshot.status).toBe('error')
    expect(snapshot.errorCode).toBe('ECON_FORBIDDEN')
  })
})

describe('subject switching', () => {
  it('drops a response that arrives after the subject changed', async () => {
    let release: ((value: Canned) => void) | undefined
    let calls = 0
    const source = sourceOf(async () => {
      calls += 1
      if (calls === 1) return await new Promise<Canned>(resolve => { release = resolve })
      return { ok: true, data: { rows: ['fresh'] } }
    })
    const pending = source.actions.setTab('quests')
    await source.actions.applySubject({ personId: 'person_b', controllerId: 'ctrl_b' })
    release?.({ ok: true, data: { rows: ['stale'] } })
    await pending
    const snapshot = source.observable.getSnapshot()
    expect(snapshot.subject?.personId).toBe('person_b')
    expect(snapshot.quests).toEqual({ rows: ['fresh'] } as never)
  })
})

describe('actions', () => {
  it('reports a refused write as a notice and a committed write as a success', async () => {
    let refuse = true
    const source = sourceOf(async url => {
      if (url.includes('/quests') && !url.includes('status=') && refuse) {
        return { ok: false, code: 'ECON_ALLOWANCE_EXCEEDED', message: 'over the limit' }
      }
      return { ok: true, data: [] }
    })
    await source.actions.publishQuest({ title: 'x', reward: 10, acceptance: ['done'] })
    expect(source.observable.getSnapshot().notice).toEqual({ ok: false, code: 'ECON_ALLOWANCE_EXCEEDED' })
    refuse = false
    await source.actions.publishQuest({ title: 'x', reward: 10, acceptance: ['done'] })
    expect(source.observable.getSnapshot().notice?.ok).toBe(true)
  })

  it('maps an unexpected failure to the internal code', async () => {
    const client = new EconomyClient(fakeFetch(async () => { throw new Error('offline') }), () => SUBJECT)
    const source = new EconomySource(client, SUBJECT)
    await source.actions.refresh()
    expect(source.observable.getSnapshot().errorCode).toBe('ECON_INTERNAL')
  })

  it('exposes an empty snapshot before any read', () => {
    const source = new EconomySource(new EconomyClient(fakeFetch(async () => ({ ok: true, data: [] })), () => SUBJECT))
    expect(source.observable.getSnapshot()).toEqual({ ...EMPTY_SNAPSHOT, subject: undefined })
  })

  it('throws a typed error when no subject is selected', async () => {
    const client = new EconomyClient(fakeFetch(async () => ({ ok: true })), () => undefined)
    let code = ''
    try {
      await client.overview()
    } catch (error: unknown) {
      code = error instanceof EconomyApiError ? error.code : 'wrong'
    }
    expect(code).toBe('ECON_IDENTITY_REQUIRED')
  })

  it('waits for a subject instead of loading a tab or raising a refusal', async () => {
    let calls = 0
    const client = new EconomyClient(fakeFetch(async () => { calls += 1; return { ok: true, data: [] } }), () => undefined)
    const source = new EconomySource(client)
    await source.actions.setTab('wallet')
    expect(calls).toBe(0)
    expect(source.observable.getSnapshot().status).toBe('ready')
    expect(source.observable.getSnapshot().errorCode).toBe('')
  })
})
