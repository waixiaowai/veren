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
import { Avatar, Chip, Skeleton, Stat, Tag } from './display.tsx'
import { Icon } from './icons.tsx'
import type { ForumKey } from './locales.ts'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/**
 * The page frame: one maximum width, centred, with gutters that shrink by tier.
 *
 * ui.md §1.4 says the content width must not stretch with the window, and
 * components/composite.md §4 makes the proportion a rule. The frame is also the size
 * container, so the shell's tiers follow the width the host actually grants the panel —
 * not the viewport's, which the host sidebar already took a bite out of.
 * 页面外框：一个最大宽度、居中，留白按断点收缩。
 *
 * ui.md §1.4 要求内容宽度不随窗口无限拉伸，components/composite.md §4 把比例定为规则。外框同时是尺寸容器，因此外壳的
 * 断点跟随宿主实际给面板的宽度——而不是视口宽度，宿主侧栏已经先吃掉了一截。
 * @param props - the content, the rail, its width and the frame's measure.
 * @returns the frame and the shell.
 */
export function MainShell(props: {
  readonly children: ReactNode
  readonly aside?: ReactNode
  readonly sideSize?: '260' | '320' | '360'
  /** `reading` narrows the frame for prose pages (ui.md §1.4). / 正文页收窄外框（ui.md §1.4）。 */
  readonly width?: 'wide' | 'reading'
}) {
  return (
    <div className="forum-frame" data-width={props.width ?? 'wide'}>
      <div className={`forum-shell${props.aside === undefined ? ' is-single' : ''}`} data-side={props.sideSize ?? '320'}>
        <main className="forum-shell-main">{props.children}</main>
        {props.aside === undefined ? null : <aside className="forum-shell-aside">{props.aside}</aside>}
      </div>
    </div>
  )
}

/** One item a topic list renders. 话题列表渲染的一项。 */
export interface TopicListItem {
  readonly id: string
  readonly title: string
  /** 服务端生成的正文摘要，列表卡片用来支持价值判断。 / The server's body excerpt, so the card can support value judgement. */
  readonly snippet: string
  readonly author: string
  /** 内容的类型，用来在标题前标注问答与动态。 / The content kind, badged before the title. */
  readonly kind: 'topic' | 'tweet' | 'qa'
  /** 所属板块编号；名字由页面从板块树解析。 / The board id; the page resolves its name. */
  readonly categoryId: string
  readonly replyCount: number
  readonly viewCount: number
  readonly likeCount: number
  /** 发布时间（epoch 毫秒），列表按 ui.md §6 显示相对时间。 / Publication instant, shown relatively per ui.md §6. */
  readonly createdAt: number
  readonly tags: readonly string[]
  readonly pinned: boolean
  /** 是否被推荐，供「推荐」筛选使用。 / Whether recommended, used by the recommended filter. */
  readonly recommended: boolean
  readonly qaStatus: 'unsolved' | 'solved'
  /** 悬赏积分；零表示不是悬赏帖。 / Bounty points; zero means no bounty. */
  readonly bounty: number
}

/**
 * The topic list: cards, load-more, empty state and skeleton.
 *
 * Three states in one component because they are three states of the *same* list — a
 * page that renders them separately ends up with an empty state that is not the list's
 * own.
 * 话题列表：卡片、加载更多、空态与骨架。一个组件里三态，因为它们是**同一条**列表的三种状态——分开渲染的页面最终会得到
 * 一个不属于列表自身的空态。
 * @param props - the items and the callbacks.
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
  readonly emptyAction?: ReactNode
  readonly categoryNameOf?: ((categoryId: string) => string) | undefined
}) {
  if (props.items.length === 0 && props.loading) return <TopicSkeletonList />
  if (props.items.length === 0) {
    return <EmptyState title={props.emptyTitle} body={props.emptyBody} {...props.emptyAction === undefined ? {} : { action: props.emptyAction }} />
  }
  return (
    <div className="forum-feed-list">
      <ol className="forum-topic-list">
        {props.items.map(item => (
          <TopicCard
            key={item.id}
            t={props.t}
            item={item}
            onOpen={props.onOpen}
            {...props.categoryNameOf === undefined ? {} : { categoryName: props.categoryNameOf(item.categoryId) }}
          />
        ))}
      </ol>
      {props.hasMore
        ? (
          <button type="button" className="forum-load-more" disabled={props.loading} onClick={props.onLoadMore}>
            {props.loading ? <Spinner /> : null}
            {props.t?.('loadMore') ?? '加载更多'}
          </button>
        )
        : <p className="forum-list-end">{props.t?.('endOfList') ?? '已经到底了'}</p>}
    </div>
  )
}

/**
 * Render one topic as a community card: type spine, status chips, title, author line and counts.
 * 把一条话题渲染成社区卡片：类型色脊、状态标记、标题、作者行与计数。
 * @param props - the item, the open callback and the resolved board name.
 * @returns the card.
 */
function TopicCard(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly item: TopicListItem
  readonly onOpen: (id: string) => void
  readonly categoryName?: string
}) {
  const item = props.item
  const relative = relativeTimeOf(item.createdAt, Date.now())
  const timeLabel = relativeTimeLabel(relative, key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <li className={`forum-topic-card is-kind-${item.kind}`}>
      <span className="forum-topic-spine" aria-hidden="true" />
      <div className="forum-topic-main">
        <div className="forum-topic-head">
          {item.pinned ? <Chip tone="warning" icon="pin">{props.t?.('pinned') ?? '置顶'}</Chip> : null}
          {item.recommended ? <Chip tone="primary" icon="sparkles">{props.t?.('recommended') ?? '推荐'}</Chip> : null}
          {item.kind === 'qa' ? <Chip tone="info" icon="sparkles">{props.t?.('kindQa') ?? '问答'}</Chip> : null}
          {item.kind === 'qa' && item.qaStatus === 'solved' ? <Chip tone="success" icon="check">{props.t?.('solved') ?? '已解决'}</Chip> : null}
          {item.kind === 'tweet' ? <Chip tone="info">{props.t?.('kindTweet') ?? '动态'}</Chip> : null}
          {item.bounty > 0 ? <Chip tone="warning">{props.t?.('bountyLabel') ?? '悬赏'} {item.bounty}</Chip> : null}
          <button type="button" className="forum-topic-title" title={item.title} onClick={() => props.onOpen(item.id)}>
            {item.title}
          </button>
        </div>
        {item.snippet === '' ? null : <p className="forum-topic-excerpt">{item.snippet}</p>}
        <div className="forum-topic-foot">
          <Avatar name={item.author} size="sm" />
          <span className="forum-topic-author">{item.author}</span>
          {props.categoryName === undefined || props.categoryName === '' ? null : (
            <span className="forum-topic-category">{props.categoryName}</span>
          )}
          <span className="forum-topic-dot" aria-hidden="true">·</span>
          <time className="forum-topic-time" dateTime={isoTimeOf(item.createdAt)} title={absoluteTimeOf(item.createdAt)}>{timeLabel}</time>
          <span className="forum-topic-stats">
            <Stat icon="reply" value={item.replyCount} label={props.t?.('metaReplies') ?? '回复'} />
            <Stat icon="eye" value={item.viewCount} label={props.t?.('metaViews') ?? '浏览'} />
            {item.likeCount === 0 ? null : <Stat icon="like" value={item.likeCount} label={props.t?.('metaLikes') ?? '赞'} />}
          </span>
        </div>
        {item.tags.length === 0 ? null : (
          <div className="forum-topic-tags">{item.tags.map(tag => <Tag key={tag}>{tag}</Tag>)}</div>
        )}
      </div>
      <span className="forum-topic-go" aria-hidden="true"><Icon name="chevron-right" /></span>
    </li>
  )
}

/**
 * The list's loading shape: three cards at the real row height.
 * 列表的加载形状：三张与真实行等高的卡片。
 * @returns the skeleton list.
 */
export function TopicSkeletonList() {
  return (
    <ol className="forum-topic-list forum-topic-skeletons" aria-hidden="true">
      {[0, 1, 2].map(index => (
        <li key={index} className="forum-topic-card">
          <span className="forum-topic-spine" />
          <div className="forum-topic-main">
            <Skeleton variant="title" />
            <div className="forum-topic-foot">
              <Skeleton variant="avatar" />
              <Skeleton variant="line" />
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

/**
 * The four page states as one container: loading, empty, failed, content.
 *
 * pages.md §5 lists them per page type and then says the important part: a page
 * whose body loaded but whose comments failed shows the body and a *local* error
 * for the comments, not a whole-page failure.
 * 四态容器：加载、空、失败、内容。pages.md §5 按页面类型列出四态，然后说了重要的那句：正文加载成功而评论失败时，正文
 * 照常展示、评论区给出**局部**错误，而不是整页失败。
 * @param props - the state, the loading shape and the content.
 * @returns the container.
 */
export function PageState(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: 'loading' | 'ready' | 'error'
  readonly errorText?: string
  readonly onRetry?: () => void
  /** The loading shape; the default is a centred spinner. 加载形状；默认是居中转圈。 */
  readonly loadingContent?: ReactNode
  readonly children: ReactNode
}) {
  if (props.state === 'loading') return <>{props.loadingContent ?? <div className="forum-page-state"><Spinner /></div>}</>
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
