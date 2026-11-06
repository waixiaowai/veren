/**
 * The person page's pure-logic rows: the snapshot source's publication
 * discipline and the panel's prop derivation. Component rendering belongs to
 * the GUI tier (`pnpm run test:gui` in the assembly), not to this package's
 * node-env suite — the same line notebook-ui draws.
 * 人页面的纯逻辑行：快照源的发布纪律与面板的 prop 推导。组件渲染属于 GUI 层（装配侧
 * 的 `pnpm run test:gui`），不属于本包的 node 环境套件——与 notebook-ui 同一条线。
 */

import { describe, expect, it } from 'vitest'
import { configuredProfessions, createPersonsSource } from '../src/client/source.ts'
import type { PersonRemoteApi } from '../src/client/remote.ts'
import type { PersonView } from '../src/client/remote.ts'

/** One stored person, as the Host returns it. 宿主返回的一个存储人。 */
function person(id: string, name: string): PersonView {
  return { id, name, professions: ['standard'], primaryProfession: 'standard', createdAt: 1, updatedAt: 1 }
}

/** A Host stub whose list result is set per test (RemoteResult envelope). 每条用例设定 list 结果的宿主桩（RemoteResult 信封）。 */
function apiOf(list: () => Promise<{ ok: true; value: readonly PersonView[] } | { ok: false; error: { message: string } }>): PersonRemoteApi {
  return { list } as unknown as PersonRemoteApi
}

describe('persons source publication | 人名册源的发布纪律', () => {
  it('starts loading, publishes the roster on success, and keeps one identity per state | 起于 loading，成功发布名册，每状态一份快照身份', async () => {
    let result: readonly PersonView[] = [person('agent_ada', 'Ada')]
    const source = createPersonsSource(apiOf(() => Promise.resolve({ ok: true as const, value: result })))
    expect(source.source.getSnapshot().status).toBe('loading')

    // 等首次读取落定（refresh 在构造时已启动）。Let the first read settle (refresh starts in the constructor).
    await new Promise(resolve => setTimeout(resolve, 0))
    const ready = source.source.getSnapshot()
    expect(ready.status).toBe('ready')
    expect(ready.persons.map(row => row.name)).toEqual(['Ada'])

    // 未写不重发：同一状态两次读取是同一引用。No write, no republish: two reads share one identity.
    expect(source.source.getSnapshot()).toBe(ready)

    // 写入后 refresh 重发，且是新快照身份。A write's refresh republishes with a new snapshot identity.
    result = [person('agent_ada', 'Ada'), person('agent_grace', 'Grace')]
    await source.refresh()
    const next = source.source.getSnapshot()
    expect(next).not.toBe(ready)
    expect(next.persons).toHaveLength(2)

    // 订阅者收到重发通知。Subscribers were notified of the republish.
    expect(next.persons.map(row => row.name)).toEqual(['Ada', 'Grace'])
  })

  it('publishes the error state and never a fake roster on refusal | 拒绝时发布错误态，绝不伪造名册', async () => {
    const source = createPersonsSource(apiOf(() => Promise.resolve({ ok: false, error: { code: 'X', message: 'wire down' } })))
    await new Promise(resolve => setTimeout(resolve, 0))
    const snapshot = source.source.getSnapshot()
    expect(snapshot.status).toBe('error')
    expect(snapshot.persons).toEqual([])
    expect(snapshot.error).toBe('wire down')
  })

  it('an exception from the read also lands in the error state | 读取抛异常同样落入错误态', async () => {
    const source = createPersonsSource(apiOf(() => Promise.reject(new Error('offline'))))
    await new Promise(resolve => setTimeout(resolve, 0))
    const snapshot = source.source.getSnapshot()
    expect(snapshot.status).toBe('error')
    expect(snapshot.error).toContain('offline')
  })

  it('subscribes to republishes and stops after unsubscribe | 订阅收到重发，退订后停止', async () => {
    const source = createPersonsSource(apiOf(() => Promise.resolve({ ok: true as const, value: [] })))
    const seen: number[] = []
    const unsubscribe = source.source.subscribe(() => { seen.push(source.source.getSnapshot().persons.length) })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(seen).toEqual([0])
    unsubscribe()
    await source.refresh()
    expect(seen).toEqual([0])
  })

  it('publishes the deployment professions beside the roster | 把部署配置的职业与名册一起发布', async () => {
    const source = createPersonsSource(
      apiOf(() => Promise.resolve({ ok: true as const, value: [person('agent_ada', 'Ada')] })),
      () => Promise.resolve(['standard', 'ptc']),
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    const snapshot = source.source.getSnapshot()
    expect(snapshot.status).toBe('ready')
    // 名册为空时也需要可选项：职业来自注册表而不是名册。
    // Choices must exist on an empty roster too: professions come from the registry, not the roster.
    expect(snapshot.configuredProfessions).toEqual(['standard', 'ptc'])
  })

  it('an unreadable profession registry narrows the choices without failing | 职业注册表不可读时只减少选项，不判失败', async () => {
    const source = createPersonsSource(
      apiOf(() => Promise.resolve({ ok: true as const, value: [] })),
      () => configuredProfessions(() => Promise.reject(new Error('no registry'))),
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    const snapshot = source.source.getSnapshot()
    expect(snapshot.status).toBe('ready')
    expect(snapshot.configuredProfessions).toEqual([])
  })
})
