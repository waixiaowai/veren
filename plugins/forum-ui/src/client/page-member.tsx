/**
 * The member and favourites pages' parts: a profile card, a favourites list.
 *
 * Both are reading pages: one identity block, one list, one way back. The profile
 * card answers "who is this and what have they done here" in four numbers; the
 * favourites list shows what the reader saved, with a lost favourite shown but
 * not opened.
 *
 * 成员与收藏页的零件：一张资料卡、一份收藏列表。
 *
 * 两者都是阅读页：一块身份、一份列表、一条回去的路。资料卡用四个数字回答「这是谁、他在这里做过什么」；收藏列表显示读者
 * 存下的内容，已丢失的收藏显示但不可打开。
 *
 * @module @veren/forum-ui/client/page-member
 */

import type { ForumKey } from './locales.ts'
import { Button, EmptyState } from './basic.tsx'
import { Avatar, Chip, Stat } from './display.tsx'
import { Icon } from './icons.tsx'
import type { FavoriteItem, MemberProfile } from './api-member.ts'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/**
 * The profile card: face, name, join time and the four numbers.
 * 资料卡：脸、名字、加入时间与那四个数字。
 * @param props - the profile and the translator.
 * @returns the element tree.
 */
export function MemberCard(props: {
  readonly profile: MemberProfile
  readonly t?: ((key: ForumKey) => string) | undefined
}) {
  const t = props.t
  const profile = props.profile
  const name = profile.nickname === '' ? profile.username : profile.nickname
  return (
    <div className="forum-member-card">
      <Avatar name={name} size="lg" />
      <div className="forum-detail-author">
        <span className="forum-detail-author-name">{name}</span>
        <span className="forum-detail-meta">
          @{profile.username} · {t?.('joinedAt') ?? '加入于'} <time dateTime={isoTimeOf(profile.createTime)} title={absoluteTimeOf(profile.createTime)}>{relativeTimeLabel(relativeTimeOf(profile.createTime, Date.now()), key => t?.(key) ?? TIME_FALLBACK[key])}</time>
        </span>
      </div>
      <div className="forum-detail-stats">
        <Stat icon="users" value={profile.topicCount} label={t?.('topics') ?? '话题'} />
        <Stat icon="reply" value={profile.commentCount} label={t?.('metaReplies') ?? '回复'} />
        <Stat icon="sparkles" value={profile.score} label={t?.('scoreLabel') ?? '积分'} />
        <Stat icon="check" value={profile.level} label={t?.('levelLabel') ?? '等级'} />
      </div>
    </div>
  )
}

/**
 * The favourites list: what the reader saved, oldest last.
 * 收藏列表：读者存下的内容，最新的在后。
 * @param props - the items and their actions.
 * @returns the element tree.
 */
export function FavoritesList(props: {
  readonly items: readonly FavoriteItem[]
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpen: (item: FavoriteItem) => void
}) {
  if (props.items.length === 0) {
    return <EmptyState title={props.t?.('noFavoritesTitle') ?? '还没有收藏'} body={props.t?.('noFavoritesBody') ?? '在话题详情页点「收藏」，它就会出现在这里。'} />
  }
  return (
    <ol className="forum-inbox">
      {props.items.map(item => <FavoriteRow key={item.id} item={item} t={props.t} onOpen={props.onOpen} />)}
    </ol>
  )
}

/**
 * Render one favourite row: the title, when it was saved, and whether it still opens.
 * 渲染一行收藏：标题、存下的时间，以及它是否还能打开。
 * @param props - the item and the open action.
 * @returns the element tree.
 */
function FavoriteRow(props: {
  readonly item: FavoriteItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpen: (item: FavoriteItem) => void
}) {
  const item = props.item
  const saved = relativeTimeLabel(relativeTimeOf(item.savedAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <li className="forum-inbox-item">
      <span className="forum-inbox-icon" aria-hidden="true"><Icon name="tag" size={16} /></span>
      <button type="button" className="forum-inbox-title" disabled={!item.available} onClick={() => props.onOpen(item)}>{item.title}</button>
      <Chip tone={item.available ? 'neutral' : 'danger'}>
        {item.available ? saved : props.t?.('favoriteGone') ?? '已删除'}
      </Chip>
    </li>
  )
}

/**
 * The shared back link for the member screens.
 * 成员屏共用的返回链接。
 * @param props - the translator and the back action.
 * @returns the element tree.
 */
export function MemberBack(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onBack: () => void
}) {
  return (
    <div className="forum-detail-back">
      <Button variant="secondary" onPress={props.onBack}>
        <Icon name="arrow-left" />
        {props.t?.('back') ?? '返回列表'}
      </Button>
    </div>
  )
}
