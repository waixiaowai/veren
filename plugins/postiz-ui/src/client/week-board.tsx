/**
 * 周视图（日历页的第二种形态）：7 列 = 7 天，列内按发布时刻排卡片。
 * 卡片点击与列表同一条通路（打开详情），因此"周视图"只是换了一种读法，不改行为。
 * 卡片可拖到另一列改期，也可用卡上的"移动到此日"按钮做同一件事——键盘用户与指针用户
 * 走的是同一个处理函数，不存在第二套语义。
 * The week view (the calendar page's second shape): seven columns for seven days,
 * cards ordered by publish moment inside each. A card opens the same detail a list
 * row does, so the week view only changes how the schedule is read. A card can be
 * dragged onto another column to reschedule, and the same card offers "move to this
 * day" buttons — a keyboard and a pointer go through one handler, never two
 * semantics.
 * @module @veren/postiz-ui/client/week-board
 */
import { useState } from 'react'
import type { PostState } from './types.ts'
import type { ChannelView, CalendarRow } from './types.ts'
import type { PostizTranslate } from './panel-types.ts'
import { channelNameOf, previewOf } from './derive.ts'
import { bucketsOf, weekLabelOf, weekStartOf, type DayBucket } from './week.ts'
import { moveTargetsOf, type MoveTarget } from './week-move.ts'
import { useWeekDragState } from './week-drag-state.ts'
import { localClockOf, localDayOf } from './time-local.ts'
import { useGridDrop } from './week-drop.ts'

/** 周视图的 props / the week board's props */
export interface WeekBoardProps {
  readonly rows: readonly CalendarRow[]
  readonly channels: readonly ChannelView[]
  /** 周偏移（0 = 本周）/ the week offset (0 = this week) */
  readonly offset: number
  readonly nowMs: number
  /** 打开一行的详情 / opens one row's detail */
  readonly onOpen: (rowId: string, index: number) => void
  /** 在某一列（本地日）新建内容 / creates content on one column's local day */
  readonly onCreateOnDay: (day: string) => void
  /** 把一行拖到某一天（保留原时刻）；返回失败句子或 undefined / moves one row to a day (keeping its time); answers a failure sentence or undefined */
  readonly onMoveToDay: (row: CalendarRow, targetDay: string) => Promise<string | undefined>
  /** 切换周 / moves by whole weeks */
  readonly onShift: (delta: number) => void
  /** 回到本周 / returns to this week */
  readonly onToday: () => void
  readonly t: PostizTranslate
}

/** 渲染周视图 / renders the week board */
export function WeekBoard(props: WeekBoardProps) {
  const { rows, channels, offset, nowMs, onOpen, onMoveToDay, onShift, onToday, t } = props
  const start = weekStartOf(nowMs, offset)
  const days = bucketsOf(rows, start)
  const today = localDayOf(new Date(nowMs).toISOString())
  const drag = useWeekDragState(onMoveToDay)
  const [menuRowId, setMenuRowId] = useState<string | undefined>(undefined)
  const move = (rowId: string, day: string): void => {
    setMenuRowId(undefined)
    const row = rows.find((entry) => entry.id === rowId)
    if (row !== undefined) drag.drop(row, day)
  }
  const gridRef = useGridDrop(move, drag)
  return (
    <div className="pz-week">
      <WeekBar start={start} onShift={onShift} onToday={onToday} t={t} />
      <p className="pz-note pz-week-hint">{t('weekDragHintShort')}</p>
      {drag.moveError === undefined ? null : <p className="pz-error" role="alert">{drag.moveError}</p>}
      <div className="pz-week-grid" role="list" ref={gridRef} data-dragging={drag.draggingId !== undefined}>
        {days.map((bucket, dayIndex) => (
          <DayColumn key={bucket.day} bucket={bucket} dayIndex={dayIndex} today={today} channels={channels}
            weekStart={start} draggingId={drag.draggingId} overDay={drag.overDay} onOpen={onOpen}
            onDragStartCard={drag.start} onDragEndCard={drag.end} onCreateAt={() => { props.onCreateOnDay(bucket.day) }}
            menuRowId={menuRowId} onToggleMenu={(rowId) => { setMenuRowId(menuRowId === rowId ? undefined : rowId) }}
            onMove={move} t={t} />
        ))}
      </div>
    </div>
  )
}

/** 周导航条 / the week navigation bar */
function WeekBar({ start, onShift, onToday, t }: {
  readonly start: number
  readonly onShift: (delta: number) => void
  readonly onToday: () => void
  readonly t: PostizTranslate
}) {
  return (
    <div className="pz-week-bar">
      <button type="button" className="pz-row-action" onClick={() => { onShift(-1) }} aria-label={t('weekPrev')}>‹</button>
      <span className="pz-week-label">{weekLabelOf(start)}</span>
      <button type="button" className="pz-row-action" onClick={() => { onShift(1) }} aria-label={t('weekNext')}>›</button>
      <span className="pz-spacer" />
      <button type="button" className="pz-row-action" onClick={onToday}>{t('weekToday')}</button>
    </div>
  )
}

/** 一天一列：列既是投放目标，也承载这一天的卡片 / one day column: both a drop target and the cards of that day */
function DayColumn(props: {
  readonly bucket: DayBucket
  readonly dayIndex: number
  readonly today: string
  readonly channels: readonly ChannelView[]
  readonly weekStart: number
  readonly draggingId: string | undefined
  readonly overDay: string | undefined
  readonly onOpen: (rowId: string, index: number) => void
  readonly onDragStartCard: (id: string) => void
  readonly onDragEndCard: () => void
  readonly onCreateAt: () => void
  readonly menuRowId: string | undefined
  readonly onToggleMenu: (rowId: string) => void
  readonly onMove: (rowId: string, day: string) => void
  readonly t: PostizTranslate
}) {
  const { bucket, dayIndex, today, channels, weekStart, draggingId, overDay, menuRowId, onMove, t } = props
  return (
    <div className="pz-week-col" role="listitem" data-today={bucket.day === today} data-over={overDay === bucket.day}
      data-day={bucket.day}>
      <div className="pz-week-day">
        <span className="pz-week-dow">{t(weekdayKeyOf(dayIndex))}</span>
        <span className="pz-week-date">{bucket.day.slice(5)}</span>
      </div>
      {bucket.rows.length === 0
        ? (
          <div className="pz-week-empty-block">
            <span className="pz-week-empty-label">{t('weekEmptyIdle')}</span>
            <button type="button" className="pz-week-empty-create" onClick={props.onCreateAt}>
              ＋ {t('weekEmptyCreate')}
            </button>
          </div>
        )
        : bucket.rows.map((row, rowIndex) => (
          <WeekCard key={row.id} row={row} channelName={channelNameOf(channels, row.channelId)}
            dragging={draggingId === row.id} menuOpen={menuRowId === row.id}
            targets={moveTargetsOf(row, weekStart)}
            onDragStart={() => { props.onDragStartCard(row.id) }} onDragEnd={props.onDragEndCard}
            onToggleMenu={() => { props.onToggleMenu(row.id) }} onMove={(day) => { onMove(row.id, day) }}
            onOpen={() => { props.onOpen(row.id, dayIndex * 100 + rowIndex) }} t={t} />
        ))}
    </div>
  )
}

/** 周几的文案键（0=周一）/ the weekday copy key (0 = Monday) */
function weekdayKeyOf(index: number): 'weekMon' | 'weekTue' | 'weekWed' | 'weekThu' | 'weekFri' | 'weekSat' | 'weekSun' {
  const keys = ['weekMon', 'weekTue', 'weekWed', 'weekThu', 'weekFri', 'weekSat', 'weekSun'] as const
  return keys[index] ?? 'weekMon'
}

/** 一张周卡：打开按钮 + 拖拽 + "移动到此日"（键盘等价入口）/ one week card: the open button, the drag, and "move to this day" (the keyboard path) */
function WeekCard(props: {
  readonly row: CalendarRow
  readonly channelName: string
  readonly dragging: boolean
  readonly menuOpen: boolean
  readonly targets: readonly MoveTarget[]
  readonly onDragStart: () => void
  readonly onDragEnd: () => void
  readonly onToggleMenu: () => void
  readonly onMove: (day: string) => void
  readonly onOpen: () => void
  readonly t: PostizTranslate
}) {
  const { row, channelName, dragging, menuOpen, targets, onMove, t } = props
  return (
    <div className="pz-week-card" data-state={row.state} data-dragging={dragging} draggable
      onDragStart={(event) => { event.dataTransfer.setData('text/plain', row.id); event.dataTransfer.effectAllowed = 'move'; props.onDragStart() }}
      onDragEnd={props.onDragEnd}>
      <button type="button" className="pz-week-open" onClick={props.onOpen}
        aria-label={t('openRow', { content: previewOf(row.content) })}>
        <span className="pz-week-time" title={row.publishAtUtc}>{localClockOf(row.publishAtUtc)}</span>
        <span className="pz-badge" data-state={row.state}>{t(stateKeyOf(row.state))}</span>
        <span className="pz-week-card-channel">{channelName}</span>
        <span className="pz-week-card-body">{previewOf(row.content)}</span>
      </button>
      <button type="button" className="pz-week-menu" aria-expanded={menuOpen} aria-label={t('weekMoveTo')}
        onClick={props.onToggleMenu}>⋯</button>
      {menuOpen
        ? (
          <div className="pz-week-move" role="group" aria-label={t('weekMoveTo')}>
            {targets.map((target, index) => (
              <button key={target.day} type="button" className="pz-week-move-day" disabled={target.current}
                onClick={() => { onMove(target.day) }}>
                {t(weekdayKeyOf(index))} {target.day.slice(5)}
              </button>
            ))}
          </div>
        )
        : null}
    </div>
  )
}

/** 状态文案键 / the state copy keys */
function stateKeyOf(state: PostState): 'stateDraft' | 'stateQueue' | 'statePublished' | 'stateError' {
  if (state === 'DRAFT') return 'stateDraft'
  if (state === 'QUEUE') return 'stateQueue'
  if (state === 'PUBLISHED') return 'statePublished'
  return 'stateError'
}
