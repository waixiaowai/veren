/**
 * The person page's single observable: one snapshot over the mounted
 * `agent-person` Remote namespace, republished after every successful write,
 * so the panel never reads a stale roster.
 * 人页面的唯一可观察对象：挂载的 `agent-person` 远端命名空间之上的一份快照，每次成功
 * 写入后重发，面板永远不读旧名册。
 *
 * @module @veren/agent-person-ui/client/source
 */

import type { PersonPanelSnapshot } from './panel.tsx'
import type { PersonRemoteApi, PersonView } from './remote.ts'

/** The minimal observable face the panel binds. 面板绑定的最小可观察面。 */
export interface PersonsObservable {
  getSnapshot: () => PersonPanelSnapshot
  subscribe: (listener: () => void) => () => void
}

/** One refreshable observable plus the write-then-refresh orchestration. 可刷新可观察对象与写后刷新编排。 */
export interface PersonsSource {
  readonly source: PersonsObservable
  /** Re-read the roster and republish. 重读名册并重发。 */
  readonly refresh: () => Promise<void>
}

/**
 * Build the source. The first read starts immediately; the snapshot identity
 * stays stable between changes (rule 5 of the observable discipline).
 * 构建源。首次读取立即开始；快照身份在变化之间保持稳定（可观察纪律第 5 条）。
 * @param api - the mounted namespace. 挂载的命名空间。
 */
export function createPersonsSource(api: PersonRemoteApi): PersonsSource {
  let snapshot: PersonPanelSnapshot = { persons: [], status: 'loading', error: '' }
  const listeners = new Set<() => void>()
  const publish = (next: PersonPanelSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const refresh = async (): Promise<void> => {
    try {
      const settled = await api.list({})
      const persons: readonly PersonView[] = settled.ok ? settled.value : []
      publish(settled.ok
        ? { persons, status: 'ready', error: '' }
        : { persons, status: 'error', error: settled.error.message })
    } catch (error: unknown) {
      publish({ persons: [], status: 'error', error: String(error) })
    }
  }
  void refresh()
  return {
    source: {
      getSnapshot: () => snapshot,
      subscribe: listener => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    refresh,
  }
}
