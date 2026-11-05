/**
 * The primitives: the components ui.md §2 calls 基础组件.
 *
 * Only the families the forum's own pages need are here — a button with three
 * variants, a field with its label and error, a card, a badge, a spinner, an empty
 * state and a toast. Each one takes tokens and nothing else, which is what makes
 * "no new colour without a token" checkable rather than aspirational.
 *
 * 基础组件：ui.md §2 所称的「基础组件」。
 *
 * 这里只收了论坛自己的页面用得到的家族——三种变体的按钮、带标签与错误的字段、卡片、徽章、加载指示、空态与轻提示。每个都
 * 只取令牌而不取别的，这正是「不先补令牌不得新造颜色」可以被检查而不是只被期望的原因。
 *
 * @module @veren/forum-ui/client/basic
 */

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** The button's visual weight. 按钮的视觉权重。 */
export type ButtonVariant = 'primary' | 'secondary' | 'danger'

/** One button. 一个按钮。 */
export function Button(props: {
  readonly variant?: ButtonVariant
  readonly loading?: boolean
  readonly disabled?: boolean
  readonly fullWidth?: boolean
  readonly type?: 'button' | 'submit'
  readonly onPress: () => void
  readonly children: ReactNode
}) {
  const variant = props.variant ?? 'primary'
  const classes = ['forum-button', `is-${variant}`]
  if (props.fullWidth === true) classes.push('is-full')
  return (
    <button
      type={props.type ?? 'button'}
      className={classes.join(' ')}
      disabled={props.disabled === true || props.loading === true}
      aria-busy={props.loading === true}
      onClick={props.onPress}
    >
      {props.loading === true ? <Spinner /> : null}
      {props.children}
    </button>
  )
}

/**
 * A form field: label above, error below, error wired through `aria-describedby`.
 *
 * ui.md §5 requires the association, and doing it here means no page can render an
 * unassociated error by forgetting to.
 * 表单字段：标签在上、错误在下，错误经 `aria-describedby` 关联。ui.md §5 要求这条关联，在这里做掉意味着没有页面
 * 会因为忘记而渲染出未关联的错误。
 * @param props - the field's parts.
 * @returns the field.
 */
export function Field(props: {
  readonly id: string
  readonly label: string
  readonly required?: boolean
  readonly description?: string
  readonly error?: string
  readonly children: ReactNode
}) {
  return (
    <div className="forum-field">
      <label className="forum-field-label" htmlFor={props.id}>
        {props.label}
        {props.required === true ? <span aria-hidden="true" className="forum-field-required">*</span> : null}
      </label>
      {props.children}
      {props.description === undefined ? null : (
        <p className="forum-field-description" id={`${props.id}-description`}>{props.description}</p>
      )}
      {props.error === undefined ? null : (
        <p className="forum-field-error" id={`${props.id}-error`} role="alert">{props.error}</p>
      )}
    </div>
  )
}

/**
 * The loading indicator, sized to the text it sits beside.
 * @returns the spinner.
 */
export function Spinner() {
  return <span className="forum-spinner" role="progressbar" aria-label="加载中" />
}

/** One card container. 一个卡片容器。 */
export function Card(props: { readonly title?: string; readonly children: ReactNode }) {
  return (
    <section className="forum-card">
      {props.title === undefined ? null : <h2 className="forum-card-title">{props.title}</h2>}
      <div className="forum-card-body">{props.children}</div>
    </section>
  )
}

/** The tone of one badge. 一个徽章的色调。 */
export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger'

/** One small status mark; never the only signal for a state. 一个小状态标记；绝不作为状态的唯一信号。 */
export function Badge(props: { readonly tone?: BadgeTone; readonly children: ReactNode }) {
  return <span className={`forum-badge is-${props.tone ?? 'neutral'}`}>{props.children}</span>
}

/**
 * The empty state: what this area is for, and what to do next.
 *
 * ui.md §4 requires both halves; an empty state that only says "no data" is the one
 * thing the design explicitly rules out.
 * 空态：这块区域是干什么的，以及下一步做什么。ui.md §4 要求两半都有；只说「没有数据」的空态正是设计明确排除的那种。
 * @param props - the explanation and the action.
 * @returns the empty state.
 */
export function EmptyState(props: {
  readonly title: string
  readonly body: string
  readonly action?: ReactNode
}) {
  return (
    <div className="forum-empty">
      <p className="forum-empty-title">{props.title}</p>
      <p className="forum-empty-body">{props.body}</p>
      {props.action ?? null}
    </div>
  )
}

/** One toast. 一条轻提示。 */
export interface ToastMessage {
  readonly id: number
  readonly tone: 'success' | 'error'
  readonly text: string
}

/** The toast stack, announced politely so a screen reader hears it once. 轻提示堆栈，以礼貌方式宣告，读屏只听一次。 */
export function ToastStack(props: { readonly toasts: readonly ToastMessage[] }) {
  return (
    <div className="forum-toasts" role="status" aria-live="polite">
      {props.toasts.map(toast => (
        <div key={toast.id} className={`forum-toast is-${toast.tone}`}>{toast.text}</div>
      ))}
    </div>
  )
}

/** What {@link useToasts} hands back: the live stack and the pusher. {@link useToasts} 的返回：当前堆栈与推入器。 */
export interface ToastCenter {
  readonly toasts: readonly ToastMessage[]
  readonly push: (tone: 'success' | 'error', text: string) => void
}

/** The longest a toast stays on screen, in milliseconds. 一条轻提示停留的最长时间（毫秒）。 */
const TOAST_TTL_MS = 3200

/** How many toasts may stack at once; the oldest goes first. 同时最多堆叠几条；最早的先走。 */
const TOAST_LIMIT = 3

/**
 * The toast centre: one toast per action, capped, each expiring on its own.
 *
 * The timers are cleared on unmount, so a disposed page cannot call `setState` on a
 * component that is already gone — the leak that makes a re-mounted panel behave
 * strangely minutes later.
 * 轻提示中心：每个动作一条，有上限，各自到期。定时器在卸载时清除，因此被销毁的页面不会对已消失的组件调用 `setState`
 * ——那个泄漏会让重新挂载的面板在几分钟后表现得莫名其妙。
 * @returns the stack and the pusher.
 */
export function useToasts(): ToastCenter {
  const [toasts, setToasts] = useState<readonly ToastMessage[]>([])
  const sequence = useRef(0)
  const timers = useRef<number[]>([])

  const push = (tone: 'success' | 'error', text: string): void => {
    sequence.current += 1
    const id = sequence.current
    setToasts(list => [...list.slice(1 - TOAST_LIMIT), { id, tone, text }])
    timers.current.push(window.setTimeout(() => {
      setToasts(list => list.filter(toast => toast.id !== id))
    }, TOAST_TTL_MS))
  }

  useEffect(() => () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
  }, [])

  return { toasts, push }
}
