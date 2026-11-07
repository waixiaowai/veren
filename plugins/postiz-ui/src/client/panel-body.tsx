/**
 * The two columns of the ready state: the content list and the open detail.
 *
 * The detail pane is rendered only while a row is open, and it wraps under the list
 * on a narrow window instead of squeezing both columns — a reschedule button that
 * cannot be read is worse than one that sits below the fold.
 *
 * 正常状态下的两列：内容列表与已打开的详情。
 *
 * 详情面板只在有行打开时渲染；窗口窄时它换到列表下方，而不是把两列都挤扁——读不到的改期按钮比被挤到
 * 折叠线以下的更糟。
 *
 * @module @veren/postiz-ui/client/panel-body
 */

import { channelNameOf } from './derive.ts'
import { ContentList } from './panel-list.tsx'
import { RowDetail } from './panel-detail.tsx'
import type { PostizTranslate } from './panel-types.ts'
import type { PanelView } from './panel-view.ts'
import type { CalendarRow, ChannelView } from './types.ts'

/** Props of {@link PanelBody}. {@link PanelBody} 的 props。 */
export interface PanelBodyProps {
  /** The rows, in schedule order. 按排期顺序的行。 */
  readonly rows: readonly CalendarRow[]
  /** The channels of the same read. 同一次读取的渠道。 */
  readonly channels: readonly ChannelView[]
  /** The page's view state and its callbacks. 页面的视图状态与回调。 */
  readonly view: PanelView
  /** The open row, if any. 已打开的行。 */
  readonly selected: CalendarRow | undefined
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
  /** 删除已打开行所属的内容组；返回失败句子或 undefined / deletes the open row's group; answers a failure sentence or undefined */
  readonly onDeleteRow: (row: CalendarRow) => Promise<string | undefined>
}

/**
 * Render the list column and, when a row is open, the detail column.
 * @param props - the rows, the channels, the view state, and the open row.
 * @returns the two-column body.
 */
export function PanelBody({ rows, channels, view, selected, t, onDeleteRow }: PanelBodyProps) {
  return (
    <div className="pz-body">
      <div className="pz-list-wrap">
        <h3 className="pz-section-title">{t('listTitle')}</h3>
        <p className="pz-section-hint">{t('listHint')}</p>
        <ContentList rows={rows} channels={channels} selectedId={view.selectedId} activeIndex={view.activeIndex}
          onActivate={view.activate} setRowRef={view.setRowRef} t={t} nowMs={Date.now()} />
      </div>
      {selected === undefined ? null : (
        <div className="pz-detail-pane">
          <RowDetail row={selected} channelName={channelNameOf(channels, selected.channelId)}
            onClose={view.closeDetail} onReschedule={view.openReschedule}
            onDelete={() => onDeleteRow(selected)} t={t} />
        </div>
      )}
    </div>
  )
}

/** Props of {@link DetailPane}. {@link DetailPane} 的 props。 */
export interface DetailPaneProps {
  readonly selected: CalendarRow | undefined
  readonly channels: readonly ChannelView[]
  readonly view: PanelView
  readonly t: PostizTranslate
  /** 删除已打开行所属的内容组 / deletes the open row's group */
  readonly onDeleteRow: (row: CalendarRow) => Promise<string | undefined>
}

/** 详情列（列表与周视图共用同一张详情卡）/ the detail column (the list and the week view share one detail card) */
export function DetailPane({ selected, channels, view, t, onDeleteRow }: DetailPaneProps) {
  if (selected === undefined) return null
  return (
    <div className="pz-detail-pane">
      <RowDetail row={selected} channelName={channelNameOf(channels, selected.channelId)}
        onClose={view.closeDetail} onReschedule={view.openReschedule}
        onDelete={() => onDeleteRow(selected)} t={t} />
    </div>
  )
}
