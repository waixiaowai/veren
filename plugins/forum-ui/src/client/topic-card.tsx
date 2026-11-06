/**
 * The community card: one topic as a reader scans it.
 *
 * The card is what makes a content list read as a community rather than a table
 * of strings: a type spine, the marks that say what it is, the title, and a byline
 * with a face, a board, a time and the counts.
 *
 * 社区卡片：一条话题在读者扫读时的样子。
 *
 * 卡片正是让内容列表读起来像社区而不是一串字符串的东西：一条类型色脊、说明它是什么的标记、标题，以及带着脸、板块、时间与计数的作者行。
 *
 * @module @veren/forum-ui/client/topic-card
 */

import type { ForumKey } from './locales.ts'
import type { TopicListItem } from './composite.tsx'
import { Avatar, Chip, Stat, Tag } from './display.tsx'
import { Icon } from './icons.tsx'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/**
 * Render one topic as a community card: type spine, status chips, title, author line and counts.
 * 把一条话题渲染成社区卡片：类型色脊、状态标记、标题、作者行与计数。
 * @param props - the item, the open callback and the resolved board name.
 * @returns the card.
 */
export function TopicCard(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly item: TopicListItem
  readonly onOpen: (id: string) => void
  readonly categoryName?: string
}) {
  const item = props.item
  return (
    <li className={`forum-topic-card is-kind-${item.kind}`}>
      <span className="forum-topic-spine" aria-hidden="true" />
      <div className="forum-topic-main">
        <TopicCardHead item={item} t={props.t} onOpen={props.onOpen} />
        {item.snippet === '' ? null : <p className="forum-topic-excerpt">{item.snippet}</p>}
        <TopicCardFoot item={item} categoryName={props.categoryName} t={props.t} />
        {item.tags.length === 0 ? null : (
          <div className="forum-topic-tags">{item.tags.map(tag => <Tag key={tag}>{tag}</Tag>)}</div>
        )}
      </div>
      <span className="forum-topic-go" aria-hidden="true"><Icon name="chevron-right" /></span>
    </li>
  )
}

/**
 * The card's head: the marks that say what it is, and the title.
 * 卡片的头：说明它是什么的那些标记，以及标题。
 * @param props - the item, the translator and the open callback.
 * @returns the element tree.
 */
function TopicCardHead(props: {
  readonly item: TopicListItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpen: (id: string) => void
}) {
  const item = props.item
  return (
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
  )
}

/**
 * The card's foot: who wrote it, where it sits and what it collected.
 * 卡片的脚：谁写的、它属于哪里、它收获了什么。
 * @param props - the item, its board name and the translator.
 * @returns the element tree.
 */
function TopicCardFoot(props: {
  readonly item: TopicListItem
  readonly categoryName?: string | undefined
  readonly t?: ((key: ForumKey) => string) | undefined
}) {
  const item = props.item
  const relative = relativeTimeLabel(relativeTimeOf(item.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <div className="forum-topic-foot">
      <Avatar name={item.author} size="sm" />
      <span className="forum-topic-author">{item.author}</span>
      {props.categoryName === undefined || props.categoryName === '' ? null : (
        <span className="forum-topic-category">{props.categoryName}</span>
      )}
      <span className="forum-topic-dot" aria-hidden="true">·</span>
      <time className="forum-topic-time" dateTime={isoTimeOf(item.createdAt)} title={absoluteTimeOf(item.createdAt)}>{relative}</time>
      <span className="forum-topic-stats">
        <Stat icon="reply" value={item.replyCount} label={props.t?.('metaReplies') ?? '回复'} />
        <Stat icon="eye" value={item.viewCount} label={props.t?.('metaViews') ?? '浏览'} />
        {item.likeCount === 0 ? null : <Stat icon="like" value={item.likeCount} label={props.t?.('metaLikes') ?? '赞'} />}
      </span>
    </div>
  )
}
