/**
 * The composite layer: layout and list skeletons, assembled from primitives.
 *
 * components/composite.md gives this layer one rule — 复合组件只通过 props 接收数据与回调，不引入数据请求 —
 * and one job: decide the page skeleton and the interaction rhythm so pages do not
 * each re-invent a breakpoint. Every component here is therefore data-in,
 * callbacks-out, with no fetch and no service in sight.
 *
 * 复合层：由基础组件装配的布局与列表骨架。
 *
 * components/composite.md 给本层一条规则——复合组件只通过 props 接收数据与回调，不引入数据请求——和一件工作：决定
 * 页面骨架与交互节奏，使页面不必各自重造断点。因此这里每个组件都是数据进、回调出，看不到任何 fetch 或服务。
 *
 * @module @veren/forum-ui/client/composite
 */

import type { ReactNode } from 'react'
import { EmptyState, Spinner } from './basic.tsx'
import type { ForumKey } from './locales.ts'

/**
 * The two-column shell: content plus an optional side rail.
 *
 * The rail is one slot and one width choice, because ui.md §1.4 fixes the rail
 * widths at three values and a page that needs a fourth is a page with too much in
 * it.
 * 两栏外壳：内容加可选的侧栏。侧栏是一个槽位加一个宽度选择，因为 ui.md §1.4 把侧栏宽度定为三档，而需要第四档的页面
 * 是内容太多的页面。
 * @param props - the content, the rail and its width.
 * @returns the shell.
 */
export function MainShell(props: {
  readonly children: ReactNode
  readonly aside?: ReactNode
  readonly sideSize?: '260' | '320' | '360'
}) {
  return (
    <div className={`forum-shell${props.aside === undefined ? ' is-single' : ''}`} data-side={props.sideSize ?? '320'}>
      <main className="forum-shell-main">{props.children}</main>
      {props.aside === undefined ? null : <aside className="forum-shell-aside">{props.aside}</aside>}
    </div>
  )
}

/** One item a topic list renders. 话题列表渲染的一项。 */
export interface TopicListItem {
  readonly id: string
  readonly title: string
  readonly author: string
  readonly replyCount: number
  readonly viewCount: number
  readonly tags: readonly string[]
  readonly pinned: boolean
}

/**
 * The topic list skeleton: rows, load-more, empty state.
 *
 * Three states in one component because they are three states of the *same* list —
 * a page that renders them separately ends up with an empty state that is not the
 * list's own.
 * 话题列表骨架：行、加载更多、空态。一个组件里三态，因为它们是**同一条**列表的三种状态——分开渲染的页面最终会得到一个
 * 不属于列表自身的空态。
 * @param props - the items and the three callbacks.
 * @returns the list.
 */
export function TopicList(props: {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly items: readonly TopicListItem[]
  readonly loading: boolean
  readonly hasMore: boolean
  readonly onLoadMore: () => void
  readonly onOpen: (id: string) => void
  readonly emptyTitle: string
  readonly emptyBody: string
}) {
  if (props.items.length === 0 && props.loading) {
    return <div className="forum-list-loading"><Spinner /></div>
  }
  if (props.items.length === 0) {
    return <EmptyState title={props.emptyTitle} body={props.emptyBody} />
  }
  return (
    <div className="forum-list">
      <ol className="forum-list-items">
        {props.items.map(item => <TopicRow key={item.id} t={props.t} item={item} onOpen={props.onOpen} />)}
      </ol>
      {props.hasMore
        ? (
          <button type="button" className="forum-load-more" disabled={props.loading} onClick={props.onLoadMore}>
            {props.loading ? <Spinner /> : null}
            加载更多
          </button>
        )
        : <p className="forum-list-end">{props.t?.('endOfList') ?? '已经到底了'}</p>}
    </div>
  )
}

/**
 * Render one row of the topic list.
 * 渲染话题列表中的一行。
 * @param props - the item and the open callback.
 * @returns the element tree.
 */
function TopicRow(props: { readonly t?: ((key: ForumKey) => string) | undefined, readonly item: TopicListItem, readonly onOpen: (id: string) => void }) {
  return (
    <li className="forum-list-item">
      <button type="button" className="forum-list-title" onClick={() => props.onOpen(props.item.id)}>
        {props.item.pinned ? <span className="forum-list-pin" aria-label={props.t?.('pinned') ?? '置顶'}>{props.t?.('pinned') ?? '置顶'}</span> : null}
        {props.item.title}
      </button>
      <p className="forum-list-meta">
        {props.item.author} · 回复 {props.item.replyCount} · 浏览 {props.item.viewCount}
      </p>
      {props.item.tags.length === 0 ? null : (
        <p className="forum-list-tags">
          {props.item.tags.map(tag => <span key={tag} className="forum-tag">{tag}</span>)}
        </p>
      )}
    </li>
  )
}

/**
 * The four page states as one container: loading, empty, failed, content.
 *
 * pages.md §5 lists them per page type and then says the important part: a page
 * whose body loaded but whose comments failed shows the body and a *local* error
 * for the comments, not a whole-page failure. This container is how a page gets
 * that: each section owns its own instance.
 * 四态容器：加载、空、失败、内容。pages.md §5 按页面类型列出四态，然后说了重要的那句：正文加载成功而评论失败时，正文
 * 照常展示、评论区给出**局部**错误，而不是整页失败。页面正是靠这个容器做到那一点：每一节拥有自己的实例。
 * @param props - the state and the content.
 * @returns the container.
 */
export function PageState(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: 'loading' | 'ready' | 'error'
  readonly errorText?: string
  readonly onRetry?: () => void
  readonly children: ReactNode
}) {
  if (props.state === 'loading') return <div className="forum-page-state"><Spinner /></div>
  if (props.state === 'error') {
    return (
      <div className="forum-page-state is-error" role="alert">
        <p>{props.errorText ?? '加载失败，请重试。'}</p>
        {props.onRetry === undefined ? null : (
          <button type="button" className="forum-retry" onClick={props.onRetry}>{props.t?.('retry') ?? '重试'}</button>
        )}
      </div>
    )
  }
  return <>{props.children}</>
}

/**
 * The confirmation dialog, whose description must state the object and the outcome.
 *
 * components/composite.md §3.5 makes that a contract rather than advice: a
 * confirmation that does not say what it will delete is a confirmation nobody
 * reads.
 * 二次确认对话框，其描述必须写明对象与后果。components/composite.md §3.5 把这一点定为契约而不是建议：一条不说明会删
 * 什么的确认，是没人会读的确认。
 * @param props - the wording, the tone and the callbacks.
 * @returns the dialog.
 */
export function ConfirmDialog(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly open: boolean
  readonly title: string
  readonly description: string
  readonly confirmText: string
  readonly danger?: boolean
  readonly loading?: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}) {
  if (!props.open) return null
  return (
    <div className="forum-overlay" role="dialog" aria-modal="true" aria-label={props.title}>
      <div className="forum-overlay-panel">
        <h2 className="forum-overlay-title">{props.title}</h2>
        <p className="forum-overlay-body">{props.description}</p>
        <div className="forum-overlay-actions">
          <button type="button" className="forum-button is-secondary" onClick={props.onCancel}>{props.t?.('cancel') ?? '取消'}</button>
          <button
            type="button"
            className={`forum-button ${props.danger === true ? 'is-danger' : 'is-primary'}`}
            disabled={props.loading === true}
            onClick={props.onConfirm}
          >
            {props.confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
