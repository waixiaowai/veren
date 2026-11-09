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
import type { PersonRemoteApi } from './remote.ts'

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
 * The configured professions, read from the Host's preset registry.
 *
 * A person's profession is an agent-preset id, so this is the same roster the
 * rest of the product selects from. The read is optional: a deployment without
 * the registry row returns no professions and the panel offers fewer options.
 * 部署配置的职业，从宿主的 preset 注册表读取。
 *
 * 人的职业就是 agent-preset id，因此这就是产品别处选择的那份名册。读取是可选的：
 * 没有该注册表行的部署返回空名册，面板的可选项相应减少。
 * @param presetList - one remote list call; its value holds the presets.
 * @returns the preset ids, default first, or an empty list when unreadable.
 */
export async function configuredProfessions(
  presetList: () => Promise<{ readonly presets: readonly { readonly id: string }[] }>,
): Promise<readonly string[]> {
  try {
    const roster = await presetList()
    return roster.presets.map((row: { readonly id: string }) => row.id)
  } catch {
    // 注册表不可用只是可选项变少；名册与写入都不受影响。
    // An unavailable registry only narrows the choices; the roster and writes are unaffected.
    return []
  }
}

/**
 * Read the roster and the deployment's professions into one snapshot.
 *
 * Both reads run together: the profession roster is not the critical path, and
 * its failure must not take the person roster down. A failed person read turns
 * the snapshot into the error state instead of an empty roster, so the panel
 * can tell "nobody yet" from "could not load".
 * 把名册与部署配置的职业读成一份快照。
 *
 * 两份读取并行：职业名册不是关键路径，它的失败不能拖垮人名册。人读取失败会把快照变成错误态而不是空名册，
 * 因此面板能区分「还没有人」与「读不出来」。
 * @param api - the mounted namespace. 挂载的命名空间。
 * @param configured - the deployment's professions. 部署配置的职业。
 * @returns the snapshot.
 */
async function loadSnapshot(
  api: PersonRemoteApi,
  configured: () => Promise<readonly string[]>,
): Promise<PersonPanelSnapshot> {
  const [settled, configuredProfessions] = await Promise.all([
    api.list({ request: {} }).catch((error: unknown) => ({ ok: false as const, error: { message: String(error) } })),
    configured(),
  ])
  if (!settled.ok) {
    return { persons: [], configuredProfessions, status: 'error', error: settled.error.message }
  }
  return { persons: settled.value, configuredProfessions, status: 'ready', error: '' }
}

/**
 * Build the source. The first read starts immediately; the snapshot identity
 * stays stable between changes (rule 5 of the observable discipline).
 * 构建源。首次读取立即开始；快照身份在变化之间保持稳定（可观察纪律第 5 条）。
 * @param api - the mounted namespace. 挂载的命名空间。
 * @param configured - the deployment's professions; a read failure narrows the choices only.
 *                     部署配置的职业；读取失败只是可选项变少。
 * @returns the observable, plus the refresh the write path calls.
 *          可观察对象，以及写入路径调用的刷新。
 */
export function createPersonsSource(
  api: PersonRemoteApi,
  configured: () => Promise<readonly string[]> = () => Promise.resolve([]),
): PersonsSource {
  let snapshot: PersonPanelSnapshot = { persons: [], configuredProfessions: [], status: 'loading', error: '' }
  const listeners = new Set<() => void>()
  const publish = (next: PersonPanelSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const refresh = async (): Promise<void> => { publish(await loadSnapshot(api, configured)) }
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
