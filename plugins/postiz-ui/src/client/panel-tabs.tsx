/**
 * The tab bar: the four pages of this plugin, with the one in the URL selected.
 *
 * The tab is view state (pages.md §1): switching pushes a history entry, so the
 * reader can go back to the page they came from.
 * 标签栏：本插件的四个页面，URL 里的那个处于选中态。
 *
 * 标签页是视图状态（pages.md §1）：切换压入一条历史，读者可以后退回上一个页面。
 * @module @veren/postiz-ui/client/panel-tabs
 */
import type { PostizTranslate } from './panel-types.ts'
import { PANEL_TABS, type PanelTab, type PanelViewState } from './view-state.ts'

/** 标签与文案键的对应 / the tab-to-copy map */
const TAB_LABELS: Readonly<Record<PanelTab, 'tabCalendar' | 'tabAnalytics' | 'tabMedia' | 'tabSettings'>> = {
  calendar: 'tabCalendar',
  analytics: 'tabAnalytics',
  media: 'tabMedia',
  settings: 'tabSettings',
}

/** Props of {@link PanelTabs}. {@link PanelTabs} 的 props。 */
export interface PanelTabsProps {
  /** 当前标签 / the active tab */
  readonly active: PanelTab
  /** 切换标签（压入历史）/ switches the tab (pushes history) */
  readonly onSelect: (tab: PanelTab) => void
  /** 绑定的翻译函数 / the bound translator */
  readonly t: PostizTranslate
}

/** Render the tab bar. 渲染标签栏。 */
export function PanelTabs({ active, onSelect, t }: PanelTabsProps) {
  return (
    <nav className="pz-tabs" aria-label={t('tabHint')}>
      {PANEL_TABS.map((tab) => (
        <button key={tab} type="button" className={tab === active ? 'pz-tab pz-tab-active' : 'pz-tab'}
          aria-current={tab === active ? 'page' : undefined} onClick={() => { onSelect(tab) }}>
          {t(TAB_LABELS[tab])}
        </button>
      ))}
    </nav>
  )
}

/** 把标签写进视图状态（切换标签不改其它参数）/ writes the tab into the view state (other parameters stay) */
export function tabOf(state: PanelViewState, tab: PanelTab): PanelViewState {
  return { ...state, tab }
}
