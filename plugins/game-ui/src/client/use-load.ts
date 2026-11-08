/**
 * One tiny async-load hook for the plugin tabs: it owns the four states (loading,
 * failed, empty is the caller's data check, ready) so every surface reports the
 * same way instead of each component inventing its own.
 *
 * 插件页签用的极小异步加载钩子：它拥有四态（加载中、失败、空由调用方判断、就绪），使每个界面以同样方式
 * 汇报，而不是各自发明。
 *
 * @module @veren/game-ui/client/use-load
 */

import { useCallback, useEffect, useState } from 'react'
import { refusalOf } from './controls.tsx'
import type { PanelCopy } from './controls.tsx'

/** The four-state result of one async read. 一次异步读取的四态结果。 */
export interface LoadState<T> {
  readonly data: T | undefined
  readonly busy: boolean
  /** A refusal line with the server's code, or the empty string. 带服务端错误码的拒绝行，或空串。 */
  readonly failure: string
  readonly reload: () => Promise<void>
}

/**
 * Load one value and keep its four states; `key` resets the load when the address
 * changes (a different offer or player) and must cover everything `load` reads.
 *
 * 加载一个值并保持四态；`key` 在地址变化（不同商品或玩家）时重置加载，且必须覆盖 `load` 读取的一切。
 * @param load - the reader; it runs again on `reload`.
 * @param key - a stable identity of what is being read.
 * @param t - the panel copy, for the failure line.
 * @returns the four-state result.
 */
export function useLoad<T>(load: () => Promise<T>, key: string, t: PanelCopy): LoadState<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [busy, setBusy] = useState(true)
  const [failure, setFailure] = useState('')
  const reload = useCallback(async () => {
    setBusy(true)
    try {
      setData(await load())
      setFailure('')
    } catch (error: unknown) {
      setData(undefined)
      setFailure(refusalOf(t, error).text)
    } finally {
      setBusy(false)
    }
  }, [key, t]) // Only the address and copy identity belong here; `load` reads through them.
  useEffect(() => { void reload() }, [reload])
  return { data, busy, failure, reload }
}
