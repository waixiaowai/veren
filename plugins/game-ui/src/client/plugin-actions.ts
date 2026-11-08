/**
 * The one action wrapper the plugin surfaces share: it runs a gateway call, keeps
 * the latest notice, and returns the server data (or null on refusal) so a caller
 * can refresh only after a real success.
 *
 * 插件界面共用的动作包装：执行一次网关调用、保留最新提示，并返回服务端数据（被拒绝时为 null），使调用方只在
 * 真正成功后刷新。
 *
 * @module @veren/game-ui/client/plugin-actions
 */

import { useCallback, useState } from 'react'
import { refusalOf, type ActionNotice, type PanelCopy } from './controls.tsx'
import type { GameKey } from './locales.ts'

/** What one plugin surface needs to report an action. 一个插件界面汇报动作所需的东西。 */
export interface PluginActionState {
  readonly notice: ActionNotice | null
  /** Replace the notice directly, for actions whose success message depends on the response. 直接替换提示，用于成功文案取决于响应的动作。 */
  readonly setNotice: (notice: ActionNotice | null) => void
  /** Run one action; resolves to its data, or null after a refusal. 执行一次动作；返回数据，拒绝后返回 null。 */
  readonly act: (action: () => Promise<unknown>, done: GameKey) => Promise<unknown | null>
}

/**
 * Build the action state of one plugin surface.
 * @param t - the panel copy.
 * @returns the notice and the runner.
 */
export function usePluginAction(t: PanelCopy): PluginActionState {
  const [notice, setNotice] = useState<ActionNotice | null>(null)
  const act = useCallback(async (action: () => Promise<unknown>, done: GameKey) => {
    try {
      const value = await action()
      setNotice({ ok: true, text: t(done) })
      return value
    } catch (error: unknown) {
      setNotice(refusalOf(t, error))
      return null
    }
  }, [t])
  return { notice, setNotice, act }
}
