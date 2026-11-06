/**
 * One page load for the panel's feed: fetch, then answer what the next call needs.
 *
 * Kept outside the hook so the hook stays a wiring list. The three outcomes — a page arrived, a
 * first page failed, a continuation failed — are all handled here, because spreading them across
 * the hook is what made it unreadable.
 *
 * 面板流的一次取页：取回，并答出下一次调用需要什么。
 *
 * 放在 hook 之外，使 hook 保持为一份接线清单。三种结果——取到一页、首页失败、续页失败——都在这里处理，因为把它们
 * 摊在 hook 里正是它变得难读的原因。
 *
 * @module @veren/forum-ui/client/feed-load
 */

import { fetchFeedResult } from './api.ts'
import type { TopicListItem } from './composite.tsx'
import { messageOf, toListItem } from './live-map.ts'

/** What one load answers to the caller's state setters. 一次加载答给调用方状态设置器的东西。 */
export interface LoadOutcome {
  readonly rows: readonly TopicListItem[] | undefined
  readonly append: boolean
  readonly nextCursor: string
  readonly hasMore: boolean
  readonly errorText?: string
}

/**
 * Read one page and describe what the panel should now show.
 *
 * A failed continuation leaves the rows already on screen alone: dropping them because page two
 * failed would make the reader lose what they had already read.
 * 读一页，并描述面板现在应当显示什么。
 *
 * 续页失败时不动屏幕上已有的行：因为第二页失败就把它们丢掉，会让读者失去已经读过的内容。
 * @param fetchImpl - the fetch implementation.
 * @param cursor - the cursor to continue from, or `''` for the first page.
 * @param append - whether this load extends what is already shown.
 * @returns the outcome.
 */
export async function loadFeedPage(
  fetchImpl: typeof fetch,
  cursor: string,
  append: boolean,
  filter: { readonly sort?: 'new' | 'heat'; readonly categoryId?: string } = {},
): Promise<LoadOutcome> {
  const result = await fetchFeedResult({ fetchImpl, ...cursor === '' ? {} : { cursor }, ...filter })
  if (!result.ok) {
    return { rows: append ? undefined : [], append, nextCursor: '', hasMore: false, errorText: messageOf(result.failure) }
  }
  return {
    rows: result.data.topics.map(toListItem),
    append,
    nextCursor: result.data.nextCursor,
    hasMore: result.data.hasMore,
  }
}
