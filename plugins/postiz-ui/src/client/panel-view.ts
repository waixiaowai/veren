/**
 * The page's own view state: which row is open, which row owns the tab stop, and
 * which dialog is up.
 *
 * None of this is business data — the calendar itself lives in the injected
 * observable — so it is local to the component tree and disappears with the page.
 * The focus half is its own hook because arrow navigation needs the row nodes, and
 * the overlay half because it needs the selection: splitting them keeps each hook
 * about one question.
 *
 * 页面自己的视图状态：哪一行打开着、哪一行持有 tab 停靠点、哪个对话框在上层。
 *
 * 这些都不是业务数据——日历本身住在注入的可观察对象里——因此它们属于组件树，随页面消失。焦点那一半单独成
 * 钩子，因为方向键导航需要行的节点；浮层那一半也单独成钩子，因为它需要选中项：拆开后每个钩子只回答一个问题。
 *
 * @module @veren/postiz-ui/client/panel-view
 */

import { useRef, useState, type KeyboardEvent } from 'react'
import { clampIndex, intentOfKey, tagNameOf, type KeyboardIntent } from './keyboard.ts'
import type { CalendarRow } from './types.ts'

/** Which dialog the page has open, if any. 页面打开了哪个对话框。 */
export type DialogName = 'reschedule' | 'compose'

/** The list's focus state. 列表的焦点状态。 */
export interface RowFocus {
  /** The row that owns the list's single tab stop. 持有列表唯一 tab 停靠点的行。 */
  readonly activeIndex: number
  /** Register one row's node for focus movement. 注册行的节点用于焦点移动。 */
  readonly setRowRef: (index: number, element: HTMLButtonElement | null) => void
  /** Move the tab stop by one step. 把 tab 停靠点移动一步。 */
  readonly move: (delta: number) => void
  /** Open a row and make it the active one. 打开一行并让它成为活动行。 */
  readonly activate: (index: number, rowId: string) => void
  /** Open whichever row currently holds the tab stop. 打开当前持有 tab 停靠点的行。 */
  readonly open: () => void
}

/** Everything the page's parts read back from this hook. 页面各部分从本钩子读回的一切。 */
export interface PanelView extends RowFocus {
  /** The open row's id. 已打开行的 id。 */
  readonly selectedId: string | undefined
  /** The open dialog. 打开的对话框。 */
  readonly dialog: DialogName | undefined
  /** Close the open row. 关闭已打开的行。 */
  readonly closeDetail: () => void
  /** Open the reschedule dialog for the open row. 为已打开行打开改期对话框。 */
  readonly openReschedule: () => void
  /** 选中某行并同时打开它的改期对话框（两次 setState 必须同批，否则对话框读到旧的选中）/ selects one row and opens its reschedule dialog in one commit (two separate setStates would let the dialog read the stale selection) */
  readonly openRescheduleFor: (index: number, rowId: string) => void
  /** Open the new-content dialog. 打开新建内容对话框。 */
  readonly openCompose: () => void
  /** 打开新建对话框并预填某一时刻（周视图"在这天新建"用）/ opens the compose dialog prefilled with one moment (the week view's "create on this day") */
  readonly openComposeAt: (moment: string) => void
  /** 新建对话框的预填时刻（无则为 undefined）/ the compose dialog's prefilled moment (undefined when none) */
  readonly composeAt: string | undefined
  /** Close whichever overlay is up. 关闭当前浮层。 */
  readonly closeOverlay: () => void
  /** Translate one key press into view movement. 把一次按键翻译成视图移动。 */
  readonly handleKey: (event: KeyboardEvent<HTMLElement>) => void
}

/** The five things a key intent can ask for. 键盘意图可以要求的五件事。 */
interface ViewActions {
  readonly move: (delta: number) => void
  readonly open: () => void
  readonly close: () => void
  readonly reschedule: () => void
  readonly compose: () => void
}

/**
 * Run one key intent against the view actions.
 * @param intent - the intent the key press named.
 * @param actions - what the page can do about it.
 * @returns nothing.
 */
function applyIntent(intent: KeyboardIntent, actions: ViewActions): void {
  switch (intent.kind) {
    case 'move': actions.move(intent.delta); return
    case 'open': actions.open(); return
    case 'close': actions.close(); return
    case 'reschedule': actions.reschedule(); return
    case 'new': actions.compose(); return
  }
}

/**
 * Build the list's focus state.
 * @param rows - the rows in schedule order, so a move can name the next row.
 * @param onSelect - take the row the reader opened.
 * @returns the tab stop, the node registry, and the three movements.
 */
export function useRowFocus(rows: readonly CalendarRow[], onSelect: (rowId: string) => void): RowFocus {
  const [activeIndex, setActiveIndex] = useState(0)
  const nodes = useRef<(HTMLButtonElement | null)[]>([])
  const setRowRef = (index: number, element: HTMLButtonElement | null): void => { nodes.current[index] = element }
  const move = (delta: number): void => {
    const next = clampIndex(activeIndex + delta, rows.length)
    setActiveIndex(next)
    nodes.current[next]?.focus()
  }
  const activate = (index: number, rowId: string): void => {
    setActiveIndex(index)
    onSelect(rowId)
  }
  const open = (): void => {
    const row = rows[activeIndex]
    if (row !== undefined) onSelect(row.id)
  }
  return { activeIndex, setRowRef, move, activate, open }
}

/**
 * Build the page's view state and its keyboard handler.
 * @param rows - the rows in schedule order, so a move can name the next row.
 * @returns the view state and the handler the page root binds.
 */
export function usePanelView(rows: readonly CalendarRow[]): PanelView {
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const [dialog, setDialog] = useState<DialogName | undefined>(undefined)
  const [composeAt, setComposeAt] = useState<string | undefined>(undefined)
  const focus = useRowFocus(rows, setSelectedId)
  const actions: ViewActions = {
    move: focus.move,
    open: focus.open,
    close: () => { setDialog(undefined); setSelectedId(undefined) },
    reschedule: () => { if (selectedId !== undefined) setDialog('reschedule') },
    compose: () => { setComposeAt(undefined); setDialog('compose') },
  }
  const handleKey = (event: KeyboardEvent<HTMLElement>): void => {
    const intent = intentOfKey({ key: event.key, tagName: tagNameOf(event.target) })
    if (intent === undefined) return
    event.preventDefault()
    applyIntent(intent, actions)
  }
  return {
    ...focus, selectedId, dialog, handleKey, openRescheduleFor: (index, rowId) => {
      setSelectedId(rowId)
      focus.activate(index, rowId)
      setDialog('reschedule')
    },
    closeDetail: () => { setSelectedId(undefined) },
    openReschedule: actions.reschedule,
    openCompose: actions.compose,
    openComposeAt: (moment) => { setComposeAt(moment); setDialog('compose') },
    composeAt,
    closeOverlay: actions.close,
  }
}
