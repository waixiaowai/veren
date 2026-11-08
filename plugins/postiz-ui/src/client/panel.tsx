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
import { AnalyticsPage } from './page-analytics.tsx'
import { MediaPage } from './page-media.tsx'
import { SettingsPage } from './page-settings.tsx'
import { PanelTabs, tabOf } from './panel-tabs.tsx'
import { useViewState } from './use-view-state.ts'
import { withFilter } from './view-state.ts'
import type { CalendarSnapshot } from './catalog.ts'
import type { CalendarRow } from './types.ts'
import { makeMoveToDay } from './week-drag.ts'
import { morningOfLocalDay } from './time-local.ts'
import { makeDeleteRow } from './detail-delete.ts'
import type { ChannelView } from './types.ts'
import { rowOf, hasRows, rowsInScheduleOrder } from './derive.ts'
import { useChannelActions } from './channel-actions.ts'
import { PageState } from './state.tsx'
import { DetailPane, PanelBody } from './panel-body.tsx'
import { WeekBoard } from './week-board.tsx'
import { withMode, withWeek } from './view-state.ts'
import { PanelChannels, PanelHeader, PanelToolbar } from './panel-parts.tsx'
import { PanelDialogs } from './panel-dialogs.tsx'
import { usePanelView } from './panel-view.ts'
import type { PostizPanelProps, PostizTranslate } from './panel-types.ts'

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
  const binding = useViewState()
  const fetchImpl = globalThis.fetch.bind(globalThis)
  const page = binding.state.tab
  const deleteRow = makeDeleteRow({ fetchImpl, view, onRetry, setNotice, t })
  const moveToDay = makeMoveToDay({ rows, view, onReschedule, t })
  const calendar = { snapshot, rows, channels, view, write, selected, notice, setNotice, onRetry, onReschedule, onSubmit, onChannelAction, t, moveToDay, deleteRow }
  return (
    <section className="pz-page" aria-label={t('panelTitle')} onKeyDown={keyHandlerOf(page, view)}>
      <PanelChrome page={page} onSelect={(tab) => { binding.push(tabOf(binding.state, tab)) }} t={t} />
      {page === 'calendar'
        ? <CalendarBody {...calendar} mode={binding.state.mode} week={binding.state.week}
          onMode={(mode) => { binding.push(withMode(binding.state, mode)) }}
          onShiftWeek={(delta) => { binding.push(withWeek(binding.state, binding.state.week + delta)) }}
          onTodayWeek={() => { binding.push(withWeek(binding.state, 0)) }} />
        : page === 'analytics'
          ? <AnalyticsPage t={t} fetchImpl={fetchImpl} channels={channels} state={binding.state}
            onFilter={(patch) => { binding.push(withFilter(binding.state, patch)) }} />
          : page === 'media'
            ? <MediaPage t={t} fetchImpl={fetchImpl} />
            : <SettingsPage t={t} fetchImpl={fetchImpl} channels={channels} quota={snapshot.view?.quota} />}
    </section>
  )
}

/** 页头与页签（面板的固定外壳）/ the header and the tabs (the panel's fixed chrome) */
function PanelChrome({ page, onSelect, t }: {
  readonly page: ReturnType<typeof useViewState>['state']['tab']
  readonly onSelect: (tab: ReturnType<typeof useViewState>['state']['tab']) => void
  readonly t: PostizTranslate
}) {
  return (
    <>
      <PanelHeader t={t} />
      <PanelTabs active={page} onSelect={onSelect} t={t} />
    </>
  )
}

/**
 * 页面级键盘：Esc 从任何位置都能关掉浮层；其余键只在行/页面本身聚焦时生效，
 * 否则卡片里的按钮（例如「移动到此日」）会被 Enter 抢走。
 * The page-level keyboard: Escape closes an overlay from anywhere; other keys only
 * apply when a row or the page itself has focus, otherwise Enter would be stolen
 * from a button inside a card (the "move to this day" menu, for instance).
 * @param page - the active tab
 * @param view - the view state whose handler runs
 * @returns the onKeyDown handler, or undefined outside the calendar
 */
function keyHandlerOf(page: string, view: ReturnType<typeof usePanelView>) {
  if (page !== 'calendar') return undefined
  return (event: React.KeyboardEvent<HTMLElement>): void => {
    const escape = event.key === 'Escape'
    const fromRow = event.target === event.currentTarget || (event.target as HTMLElement).closest('.pz-row') !== null
    if (!escape && !fromRow) return
    view.handleKey(event)
  }
}

/** 日历页主体的 props（把面板的视图状态打包，避免一长串形参）/ the calendar body's props (the panel's view state packed, instead of a long parameter list) */
interface CalendarBodyProps {
  readonly snapshot: CalendarSnapshot
  readonly rows: ReturnType<typeof rowsInScheduleOrder>
  readonly channels: readonly ChannelView[]
  readonly view: ReturnType<typeof usePanelView>
  readonly write: ReturnType<typeof useChannelActions>
  readonly selected: ReturnType<typeof rowOf>
  readonly notice: string | undefined
  readonly setNotice: (notice: string | undefined) => void
  readonly onRetry: () => void
  readonly onReschedule: PostizPanelProps['onReschedule']
  readonly onSubmit: PostizPanelProps['onSubmit']
  readonly onChannelAction: PostizPanelProps['onChannelAction']
  readonly t: PostizPanelProps['t']
  /** 日历形态与周偏移 / the calendar shape and the week offset */
  readonly mode: 'list' | 'week'
  readonly week: number
  readonly onMode: (mode: 'list' | 'week') => void
  readonly onShiftWeek: (delta: number) => void
  readonly onTodayWeek: () => void
  /** 拖拽改期（返回失败句子或 undefined）/ drag-reschedule (answers a failure sentence or undefined) */
  readonly moveToDay: (row: CalendarRow, targetDay: string) => Promise<string | undefined>
  /** 删除一行所属的内容组（返回失败句子或 undefined）/ deletes a row's group (answers a failure sentence or undefined) */
  readonly deleteRow: (row: CalendarRow) => Promise<string | undefined>
}

/** 日历页的页面主体（列表 + 详情 + 对话框 + 渠道区）/ the calendar page's body (list, detail, dialogs, channels) */
function CalendarBody(h: CalendarBodyProps) {
  const { snapshot, rows, channels, view, write, selected, notice, setNotice, onRetry, onReschedule, onSubmit, t, mode, week } = h
  return (
    <>
      <PanelToolbar count={rows.length} mode={mode} onMode={h.onMode} notice={notice} onNew={view.openCompose} t={t} />
      <PageState status={snapshot.status} settled={snapshot.settled} isEmpty={!hasRows(snapshot.view)}
        failure={snapshot.failure} onRetry={onRetry} onNew={view.openCompose} t={t}>
        {mode === 'week'
          ? (
            <div className="pz-body pz-body-week">
              <div className="pz-list-wrap pz-week-wrap">
                <WeekBoard rows={rows} channels={channels} offset={week} nowMs={Date.now()}
                  onOpen={(rowId, index) => { view.activate(index, rowId) }}
                  onMoveToDay={h.moveToDay}
                  onCreateOnDay={(day) => { view.openComposeAt(morningOfLocalDay(day)) }}
                  onShift={h.onShiftWeek} onToday={h.onTodayWeek} t={t} />
              </div>
              {selected === undefined
                ? null
                : <div className="pz-detail-float"><DetailPane selected={selected} channels={channels} view={view} t={t} onDeleteRow={h.deleteRow} /></div>}
            </div>
          )
          : <PanelBody rows={rows} channels={channels} view={view} selected={selected} t={t} onDeleteRow={h.deleteRow} />}
      </PageState>
      <PanelChannels channels={channels} quota={snapshot.view?.quota} write={write} t={t} />
      <PanelDialogs dialog={view.dialog} selected={selected} channels={channels} nowMs={Date.now()} composeAt={view.composeAt}
        onClose={view.closeOverlay} onReschedule={onReschedule} onSubmit={onSubmit} onNotice={setNotice} t={t} />
    </>
  )
}
