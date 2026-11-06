/**
 * Pane geometry of the conversations workspace: the widths the two side panes
 * may take, how a drag turns into one of them, and how the chosen pair survives
 * a page reload.
 *
 * The workspace has three columns — the room list, the chat area, and the info
 * rail. Both side panes are draggable; the chat area keeps whatever is left. This
 * module owns only the arithmetic and the storage contract, so the components
 * stay markup and the numbers get a unit test without a DOM.
 *
 * 会话工作区的窗格几何：两个侧栏可取的宽度、一次拖动如何换算成宽度、以及选定的
 * 宽度对如何跨刷新存活。
 *
 * 工作区有三列——房间列表、聊天区、会话信息侧栏。两个侧栏都可拖动调宽，聊天区拿走剩余
 * 空间。本模块只管算术与存储契约：组件因此保持为纯结构，数字也能脱离 DOM 做单元测试。
 *
 * @module @veren/im-ui/client/pane-layout
 */

/** The widths a pane drag can produce. / 拖动可产生的宽度。 */
export interface PaneWidths {
  /** The room list on the left, in pixels. / 左侧房间列表宽度（px）。 */
  readonly side: number
  /** The info rail on the right, in pixels. / 右侧会话信息栏宽度（px）。 */
  readonly rail: number
}

/** Bounds of the room list: below the floor the titles truncate to nothing. */
/** 房间列表的上下限：低于下限时标题会被截断到看不见。 */
export const SIDE_MIN = 220
export const SIDE_MAX = 520
export const SIDE_DEFAULT = 320

/** Bounds of the info rail: the member rows need the width, the chat needs the rest. */
/** 会话信息栏的上下限：成员行需要这个宽度，聊天区需要其余空间。 */
export const RAIL_MIN = 240
export const RAIL_MAX = 360
export const RAIL_DEFAULT = 300

/**
 * The workspace width below which the stylesheet stacks the three columns into
 * one (mirrors the `@media (max-width: 768px)` block in `panel.css`).
 * 工作区窄到把三列塌成一栏的宽度（对应 `panel.css` 里的 `@media (max-width: 768px)` 块）。
 */
export const STACK_BELOW = 768

/**
 * The workspace width below which the info rail folds itself away on first
 * paint: side pane plus rail plus a readable chat would no longer fit, so the
 * chat keeps the room instead. A click on the seam handle still opens the rail.
 * 工作区窄于这个宽度时信息栏在首屏自动收起：列表 + 信息栏 + 可读的聊天区已经装不下，让聊天区
 * 独占空间。点接缝上的把手仍然可以把它叫回来。
 */
export const RAIL_AUTO_FOLD_BELOW = 1180

/**
 * The narrowest the chat area may stay while a drag is in progress. Every pane
 * drag stops here instead of squeezing the timeline into an unreadable column.
 * 拖动过程中聊天区允许被压到的最窄值。拖动在这里停下，而不是把时间线挤成读不了的窄条。
 */
export const CHAT_MIN = 360

/** Which pane a drag is resizing. / 一次拖动正在调整哪个窗格。 */
export type PaneSide = 'side' | 'rail'

/** The storage key the workspace reads its widths back from. / 工作区读回宽度所用的存储键。 */
export const PANE_STORAGE_KEY = 'dsh.im.rooms.panes.v1'

/** Keep a number inside `[min, max]`. / 把一个数字夹在 `[min, max]` 内。 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(Math.max(value, min), max)
}

/** Clamp both panes to their own bounds. / 把两个窗格各自夹到自己的界限内。 */
export function clampWidths(widths: PaneWidths): PaneWidths {
  return {
    side: clamp(widths.side, SIDE_MIN, SIDE_MAX),
    rail: clamp(widths.rail, RAIL_MIN, RAIL_MAX),
  }
}

/**
 * The room list width for a drag that ends at `clientX`, in the same pixels the
 * pointer reports. The list starts at the workspace's left padding, so the
 * pointer offset is the width itself.
 * 一次指针停在 `clientX` 的拖动对应的房间列表宽度，单位与指针一致。列表从工作区左侧
 * 内边距开始，因此指针偏移量就是宽度本身。
 */
export function sideWidthAt(clientX: number, leftEdge: number, other: PaneWidths, available: number): number {
  return clamp(clientX - leftEdge, SIDE_MIN, limitByChat(SIDE_MAX, available, other, 'side'))
}

/**
 * The info rail width for a drag that ends at `clientX`. The rail is measured
 * from the workspace's right edge, which is why the drag runs rightwards.
 * 一次指针停在 `clientX` 的会话信息栏宽度。栏宽从工作区右边缘量起，所以向右拖是变窄。
 */
export function railWidthAt(clientX: number, rightEdge: number, other: PaneWidths, available: number): number {
  return clamp(rightEdge - clientX, RAIL_MIN, limitByChat(RAIL_MAX, available, other, 'rail'))
}

/**
 * The widest one pane may get before the chat area drops below {@link CHAT_MIN},
 * given the other pane's current width and the space both could share. It never
 * returns less than the pane's own floor, so a narrow window still drags
 * between the bounds instead of latching shut.
 * 在聊天区跌到 {@link CHAT_MIN} 以下之前，某个窗格在另一个窗格当前宽度与可用空间下
 * 能达到的最大值。返回值永不低于该窗格自身的下限，窄窗口下仍可在上下限之间拖动，
 * 而不会一下卡死。
 */
export function limitByChat(max: number, available: number, other: PaneWidths, moving: PaneSide): number {
  const floor = moving === 'side' ? SIDE_MIN : RAIL_MIN
  const taken = moving === 'side' ? other.rail : other.side
  return Math.max(floor, Math.min(max, available - taken - CHAT_MIN))
}

/** Whether two width pairs hold the same numbers. / 两个宽度对是否数值相同。 */
export function sameWidths(a: PaneWidths, b: PaneWidths): boolean {
  return a.side === b.side && a.rail === b.rail
}

/**
 * The pair that fits a box narrower than `CHAT_MIN` plus both panes can share:
 * the chat area keeps its floor, the room list yields first, then the rail. A
 * box wide enough leaves the pair exactly as it was.
 * 盒子装不下「聊天区下限 + 两个窗格」时返回的一对宽度：聊天区保住下限，房间列表先让步，
 * 其次才是会话信息栏。盒子够宽时原对不动。
 */
export function fitToBox(widths: PaneWidths, available: number): PaneWidths {
  const clamped = clampWidths(widths)
  const overflow = clamped.side + clamped.rail + CHAT_MIN - available
  if (overflow <= 0) return clamped
  const fromSide = Math.min(overflow, clamped.side - SIDE_MIN)
  const fromRail = Math.min(overflow - fromSide, clamped.rail - RAIL_MIN)
  return { side: clamped.side - fromSide, rail: clamped.rail - fromRail }
}

/**
 * Read the stored widths, falling back to the defaults for anything missing or
 * malformed. Storage is user-editable and may hold a value from an older build,
 * so a bad entry costs the defaults, never a crash.
 * 读取已保存的宽度；缺失或格式不对的部分回落到默认值。存储可被用户改、也可能留着旧版本
 * 的值，所以坏数据只会退回默认，绝不让页面崩。
 */
export function readPaneWidths(raw: string | null): PaneWidths {
  if (raw === null) return { side: SIDE_DEFAULT, rail: RAIL_DEFAULT }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return { side: SIDE_DEFAULT, rail: RAIL_DEFAULT }
    const record = parsed as { side?: unknown, rail?: unknown }
    return clampWidths({
      side: typeof record.side === 'number' ? record.side : SIDE_DEFAULT,
      rail: typeof record.rail === 'number' ? record.rail : RAIL_DEFAULT,
    })
  } catch {
    return { side: SIDE_DEFAULT, rail: RAIL_DEFAULT }
  }
}

/** Serialise the widths for storage. / 把宽度序列化以便保存。 */
export function writePaneWidths(widths: PaneWidths): string {
  return JSON.stringify(clampWidths(widths))
}
