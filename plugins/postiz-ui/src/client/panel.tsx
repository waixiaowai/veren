/**
 * The content-schedule page: one calendar read, one list, one detail, two dialogs.
 *
 * The page holds no business data of its own. It reads the injected calendar
 * observable, derives the rows it draws, keeps the view state a reader accumulates
 * (which row is open, which dialog is up), and sends every write back through an
 * injected callback that reaches the gateway. That is also why the four page states
 * live in one component below it: this file decides what the ready state contains,
 * and `PageState` decides whether the ready state is the one to show.
 *
 * 内容排期页面：一次日历读取、一个列表、一个详情、两个对话框。
 *
 * 页面本身不持有业务数据：它读注入的日历可观察对象，派生要画的行，保存读者累积出来的视图状态（哪一行
 * 打开着、哪个对话框在上层），并把每次写入经注入回调送回网关。这也是四个页面状态住在它下面的一个组件里的
 * 原因：本文件决定正常状态包含什么，`PageState` 决定是否该显示正常状态。
 *
 * @module @veren/postiz-ui/client/panel
 */

import { useMemo, useState } from 'react'
import { rowOf, hasRows, rowsInScheduleOrder } from './derive.ts'
import { useChannelActions } from './channel-actions.ts'
import { PageState } from './state.tsx'
import { PanelBody } from './panel-body.tsx'
import { PanelChannels, PanelHeader, PanelToolbar } from './panel-parts.tsx'
import { PanelDialogs } from './panel-dialogs.tsx'
import { usePanelView } from './panel-view.ts'
import type { PostizPanelProps } from './panel-types.ts'

/**
 * Render the content-schedule page.
 * @param props - the framework runtime share, the injected calendar face, and the copy.
 * @returns the page, in whichever of its four states the current read is in.
 */
export function ContentSchedulePanel(props: PostizPanelProps) {
  const { useCalendar, onRetry, onReschedule, onSubmit, onChannelAction, t } = props
  const snapshot = useCalendar(value => value)
  const rows = useMemo(() => rowsInScheduleOrder(snapshot.view?.rows ?? []), [snapshot.view])
  const channels = snapshot.view?.channels ?? []
  const view = usePanelView(rows)
  const write = useChannelActions(onChannelAction, t)
  const selected = rowOf(snapshot.view, view.selectedId)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  return (
    <section className="pz-page" aria-label={t('panelTitle')} onKeyDown={view.handleKey}>
      <PanelHeader t={t} />
      <PanelToolbar count={rows.length} notice={notice} onNew={view.openCompose} t={t} />
      <PageState status={snapshot.status} settled={snapshot.settled} isEmpty={!hasRows(snapshot.view)}
        failure={snapshot.failure} onRetry={onRetry} onNew={view.openCompose} t={t}>
        <PanelBody rows={rows} channels={channels} view={view} selected={selected} t={t} />
      </PageState>
      <PanelChannels channels={channels} quota={snapshot.view?.quota} write={write} t={t} />
      <PanelDialogs dialog={view.dialog} selected={selected} channels={channels} nowMs={Date.now()}
        onClose={view.closeOverlay} onReschedule={onReschedule} onSubmit={onSubmit} onNotice={setNotice} t={t} />
    </section>
  )
}
