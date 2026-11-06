/**
 * The composed props of the page and the injected face it reads.
 *
 * These aliases exist so every component in this package takes the same two
 * shares — the framework-derived runtime/locale seats and the one inject face the
 * registration supplies — instead of each declaring its own subset. The inject face
 * carries plain data and callbacks only: one observable snapshot source, and the
 * four things a reader can ask the gateway to do.
 *
 * 页面组合后的 props 与它读取的注入面。
 *
 * 这些别名存在，是为了让本包每个组件都接受同样两个共享面——框架派生的 runtime/locale 座位，
 * 以及注册时提供的那一个注入面——而不是每个组件各声明一份子集。注入面只携带普通数据与回调：
 * 一个可观察快照源，以及读者可以要求网关做的四件事。
 *
 * @module @veren/postiz-ui/client/panel-types
 */

import type { HostObservable, InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { CalendarSnapshot } from './catalog.ts'
import type { ChannelAction, ComposeRequest, RescheduleRequest, WriteOutcome } from './types.ts'

/** The translator of this panel's namespace. 本面板命名空间的翻译函数。 */
export type PostizTranslate = TranslateNS<'postiz.panel'>

/** What the registration injects into the page. 注册注入页面的内容。 */
export interface PostizPanelInjected {
  /** The calendar observable; the renderer binds it as `useCalendar`. 日历可观察对象；渲染器绑定为 useCalendar。 */
  readonly hooks: { readonly calendar: HostObservable<CalendarSnapshot> }
  /** Re-read the calendar after a failure. 失败后重读日历。 */
  readonly onRetry: () => void
  /** Move one content group to another moment. 把一个内容组改到另一个时刻。 */
  readonly onReschedule: (request: RescheduleRequest) => Promise<WriteOutcome>
  /** Submit new content to the chosen channels. 把新内容提交到选中的渠道。 */
  readonly onSubmit: (request: ComposeRequest) => Promise<WriteOutcome>
  /** Apply one governance action to one channel. 对一个渠道施加治理动作。 */
  readonly onChannelAction: (channelId: string, action: ChannelAction) => Promise<WriteOutcome>
}

/** Props of the page, derived from the framework shares. 页面 props，由框架共享面派生。 */
export type PostizPanelProps = PropsRuntime<'main'> & InjectFace<PostizPanelInjected> & PropsLocale<'postiz.panel'>
