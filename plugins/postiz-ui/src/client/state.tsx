/**
 * The panel's four page states, in one place.
 *
 * SYS-15 asks every screen to render loading, failed, empty and ready. A screen
 * that loses one of them is not obviously broken — it simply has no branch for that
 * case, so the reader sees a blank area where a message should be. Keeping the four
 * branches in one component is what makes the set checkable: a caller opts into them
 * by handing this component a status and its rows, and cannot forget one.
 *
 * 面板的四个页面状态，集中在一处。
 *
 * SYS-15 要求每个屏都渲染加载、失败、空与正常。丢掉其中一个状态的屏不会明显坏掉——它只是没有那个
 * 分支，于是读者在本该有提示的地方看到一片空白。把四条分支放进一个组件，才让这一组可以被检查：
 * 调用方通过交出状态与行集来选择它们，且无法漏掉其中一个。
 *
 * @module @veren/postiz-ui/client/state
 */

import type { ReactNode } from 'react'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PostizTranslate } from './panel-types.ts'
import type { ApiFailure } from './types.ts'

/** What the state container needs to pick one of its four branches. 状态容器选择四条分支之一所需的东西。 */
export interface PageStateProps {
  /** Read state of the calendar. 日历的读取状态。 */
  readonly status: 'loading' | 'ready' | 'error'
  /** Whether a read has ever succeeded; a refresh keeps the previous rows visible. 是否曾读取成功。 */
  readonly settled: boolean
  /** Whether the last successful read carried no rows. 上次成功读取是否没有任何行。 */
  readonly isEmpty: boolean
  /** Why the last read failed, when it did. 上次读取失败的原因。 */
  readonly failure: ApiFailure | undefined
  /** Re-read the calendar. 重读日历。 */
  readonly onRetry: () => void
  /** Open the new-content dialog from the empty state. 从空态打开新建内容对话框。 */
  readonly onNew: () => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
  /** The ready branch: the list and the channel section. 正常分支：列表与渠道区。 */
  readonly children: ReactNode
}

/**
 * Render the loading state.
 * @param props - the translator.
 * @returns the announced progress indicator.
 */
function LoadingState({ t }: { readonly t: PostizTranslate }) {
  return (
    <div className="pz-state" role="progressbar" aria-busy="true" aria-label={t('loading')}>
      <StateDot state="ongoing" size={16} />
      <p className="pz-state-body">{t('loading')}</p>
    </div>
  )
}

/**
 * Render the failed state, with the gateway's own sentence and a retry.
 * @param props - the failure, the retry callback, and the translator.
 * @returns the announced failure with its retry control.
 */
function FailedState({ failure, onRetry, t }: {
  readonly failure: ApiFailure | undefined
  readonly onRetry: () => void
  readonly t: PostizTranslate
}) {
  const reason = failure === undefined || failure.message === '' ? t('loadFailed') : failure.message
  return (
    <div className="pz-state pz-state-error" role="alert">
      <h3 className="pz-state-title">{t('loadFailed')}</h3>
      <p className="pz-state-body">{reason}</p>
      <Button variant="primary" onClick={onRetry}>{t('retry')}</Button>
    </div>
  )
}

/**
 * Render the empty state, with the way out of it.
 * @param props - the creation callback and the translator.
 * @returns the empty-state body with its guidance.
 */
export function EmptyState({ onNew, t }: { readonly onNew: () => void, readonly t: PostizTranslate }) {
  return (
    <div className="pz-state">
      <h3 className="pz-state-title">{t('emptyTitle')}</h3>
      <p className="pz-state-body">{t('emptyBody')}</p>
      <p className="pz-state-body pz-empty-steps">{t('emptySteps')}</p>
      <Button variant="primary" onClick={onNew}>{t('newContent')}</Button>
    </div>
  )
}

/**
 * Render the state this read is in.
 * @param props - the read state and the ready branch's content.
 * @returns one of loading, failed, empty, or the children.
 */
export function PageState(props: PageStateProps): ReactNode {
  if (props.status === 'loading' && !props.settled) return <LoadingState t={props.t} />
  if (props.status === 'error') return <FailedState failure={props.failure} onRetry={props.onRetry} t={props.t} />
  if (props.isEmpty) return <EmptyState onNew={props.onNew} t={props.t} />
  return props.children
}
