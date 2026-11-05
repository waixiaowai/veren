/**
 * The notifications panel's sidebar badge: how many delivered notices still
 * wait unread.
 *
 * The panel's observable polls while at least one listener is subscribed, so
 * the badge subscribing to it is what keeps the count live while the page
 * itself is closed. The sidebar owns where the badge sits; this file owns the
 * pill and nothing else.
 *
 * 通知面板的侧栏角标：还有多少条已送达的通知未读。
 *
 * 面板的可观察对象在仍有订阅者时轮询，因此角标订阅它，就能在页面本身关闭时也让计数保持新鲜。
 * 角标的位置由侧栏外壳拥有；本文件只负责那颗药丸。
 *
 * @module @veren/mail-ui/client/badge
 */

import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { badgeCountText, fillCount, inboxCounts } from './format.ts'
import type { MailSnapshot } from './remote.ts'

/** The badge's inject face: the panel's one observable. / 角标的注入面：面板唯一的可观察对象。 */
export interface MailBadgeInjected {
  /** The mail observable, bound as `useMail`. / 邮件可观察对象，绑定为 `useMail`。 */
  readonly hooks: {
    readonly mail: HostObservable<MailSnapshot>
  }
}

/** Props of the sidebar badge, derived from the framework shares. / 侧栏角标的属性，由框架共享面派生。 */
export type MailBadgeProps = PropsRuntime<'sidebar.panellist.badge'>
  & InjectFace<MailBadgeInjected>
  & PropsLocale<'mail-ui'>

/**
 * Render the unread count, or nothing while the inbox is clear.
 *
 * 渲染未读数；收件箱清爽时什么都不渲染。
 *
 * @param props - the row's owner share, the bound observable, and the copy seat / 该行的 owner 共享面、绑定的可观察对象与文案座位
 * @returns the count pill, or null / 计数药丸，或空
 */
export function MailBadge(props: MailBadgeProps) {
  const unread = props.useMail(snapshot => inboxCounts(snapshot.messages).unread)
  if (unread === 0) return null
  return (
    <span
      className={props.wide ? 'mail-nav-badge' : 'mail-nav-badge mail-nav-badge-rail'}
      // The rail already carries the shell's row tooltip; only the wide row
      // needs the count spelled out on hover.
      title={props.wide ? fillCount(props.t('navUnread'), unread) : undefined}
    >
      {badgeCountText(unread)}
    </span>
  )
}
