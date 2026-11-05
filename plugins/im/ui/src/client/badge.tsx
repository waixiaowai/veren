/**
 * The IM panel's sidebar badge: how many messages wait unread for the viewer.
 *
 * The rooms observable polls while at least one listener is subscribed, so the
 * badge subscribing to it is what keeps the count live while the page itself
 * is closed. The sidebar owns where the badge sits; this file owns the pill and
 * nothing else.
 *
 * IM 面板的侧栏角标：还有多少条消息等着查看者未读。
 *
 * 房间可观察对象在仍有订阅者时轮询，因此角标订阅它，就能在页面本身关闭时也让计数保持新鲜。
 * 角标的位置由侧栏外壳拥有；本文件只负责那颗药丸。
 *
 * @module @veren/im-ui/client/badge
 */

import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { badgeCountText, fill, totalUnread } from './format.ts'
import type { RoomsSnapshot } from './remote.ts'

/** The badge's inject face: the conversations observable. / 角标的注入面：会话可观察对象。 */
export interface ImBadgeInjected {
  /** The rooms observable, bound as `useRooms`. / 房间可观察对象，绑定为 `useRooms`。 */
  readonly hooks: {
    readonly rooms: HostObservable<RoomsSnapshot>
  }
}

/** Props of the sidebar badge, derived from the framework shares. / 侧栏角标的属性，由框架共享面派生。 */
export type ImBadgeProps = PropsRuntime<'sidebar.panellist.badge'>
  & InjectFace<ImBadgeInjected>
  & PropsLocale<'im'>

/**
 * Render the unread total, or nothing while every room is read.
 *
 * 渲染未读合计；所有房间都已读时什么都不渲染。
 *
 * @param props - the row's owner share, the bound observable, and the copy seat / 该行的 owner 共享面、绑定的可观察对象与文案座位
 * @returns the count pill, or null / 计数药丸，或空
 */
export function ImBadge(props: ImBadgeProps) {
  const unread = props.useRooms(snapshot => totalUnread(snapshot.unread))
  if (unread === 0) return null
  return (
    <span
      className={props.wide ? 'im-nav-badge' : 'im-nav-badge im-nav-badge-rail'}
      // The rail already carries the shell's row tooltip; only the wide row
      // needs the count spelled out on hover.
      title={props.wide ? fill(props.t('navUnread'), { n: unread }) : undefined}
    >
      {badgeCountText(unread)}
    </span>
  )
}
