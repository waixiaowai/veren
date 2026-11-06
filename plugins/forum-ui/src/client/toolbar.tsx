/**
 * The feed's toolbar: sort tabs and category chips.
 *
 * A content community is navigated by two questions — "what is new or hot" and "which
 * board" — so the toolbar answers them in place instead of sending the reader to a
 * navigation page the panel does not own. Both controls are stateless and report the
 * chosen value; the page owns the request.
 *
 * 内容流的工具栏：排序标签与分类 chips。
 *
 * 内容社区靠两个问题导航——「有什么新的/热的」与「哪个板块」——工具栏就地回答它们，而不是把读者送去面板并不拥有的导航页。
 * 两个控件都是无状态的，只上报选中的值；请求归页面。
 *
 * @module @veren/forum-ui/client/toolbar
 */

import type { ReactNode } from 'react'
import type { ForumKey } from './locales.ts'
import type { ApiCategory } from './api.ts'

/** The sort a feed can request: newest first or by heat. 流可请求的排序：最新或按热度。 */
export type FeedSort = 'new' | 'heat'

/**
 * The segmented sort control.
 * 分段式排序控件。
 * @param props - the active sort, the translator and the change callback.
 * @returns the tabs.
 */
export function FeedTabs(props: {
  /** 翻译函数，使标签跟着语言切换。 / The translator, so labels follow the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly value: FeedSort
  readonly onChange: (sort: FeedSort) => void
}) {
  const tabs: readonly { readonly value: FeedSort; readonly label: string }[] = [
    { value: 'new', label: props.t?.('latest') ?? '最新' },
    { value: 'heat', label: props.t?.('hot') ?? '热门' },
  ]
  return (
    <div className="forum-segmented" role="tablist" aria-label={props.t?.('topics') ?? '话题'}>
      {tabs.map(tab => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={props.value === tab.value}
          className={`forum-segment${props.value === tab.value ? ' is-active' : ''}`}
          onClick={() => props.onChange(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The category chip row: "all" plus one chip per top-level board.
 *
 * A board is chosen by name, from data the server really serves (`/topic/categories`);
 * a chip that filtered nothing would be a promise the page cannot keep.
 * 分类 chip 行：「全部」加每个一级板块一个。
 *
 * 板块按名字选择，数据来自服务端真正提供的接口（`/topic/categories`）；筛不出内容的 chip 就是页面兑现不了的承诺。
 * @param props - the boards, the active id and the change callback.
 * @returns the chip row.
 */
export function CategoryChips(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly categories: readonly ApiCategory[]
  readonly value: string
  readonly onChange: (categoryId: string) => void
}) {
  return (
    <div className="forum-chips" role="group" aria-label={props.t?.('categories') ?? '分类'}>
      <CategoryChip active={props.value === ''} onPress={() => props.onChange('')}>
        {props.t?.('allCategories') ?? '全部'}
      </CategoryChip>
      {props.categories.map(category => (
        <CategoryChip key={category.id} active={props.value === category.id} onPress={() => props.onChange(category.id)}>
          {category.name}
        </CategoryChip>
      ))}
    </div>
  )
}

/**
 * One category chip with its selected state.
 * 一个带选中态的分类 chip。
 * @param props - the label, the state and the press callback.
 * @returns the chip button.
 */
function CategoryChip(props: {
  readonly active: boolean
  readonly onPress: () => void
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      className={`forum-chip-button${props.active ? ' is-active' : ''}`}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  )
}
