/**
 * The home rail: the widgets a wide page puts beside the feed.
 *
 * components/composite.md lists HomeAside with one job — fill the rail with what the
 * page already knows — and §4's last rule applies to it: every slot has a default
 * state, because a parent that forgets to pass data must not leave a blank column.
 * Nothing here fetches: the ranking and the member list are pure functions of the
 * rows the feed already loaded, which is what keeps the rail honest — it never claims
 * more than the list in front of it.
 *
 * 首页右侧栏：宽页面放在流旁边的那些小卡。
 *
 * components/composite.md 给 HomeAside 一件工作——用页面已经知道的东西填满侧栏——§4 的最后一条规则同样适用：每个槽位
 * 都有默认状态，因为忘记传数据的父级不该留下一列空白。这里不取数：榜单与成员榜都是流已载入行的纯函数，这正是侧栏诚实的
 * 原因——它从不声称比眼前这份列表更多的东西。
 *
 * @module @veren/forum-ui/client/aside
 */

import type { ReactNode } from 'react'
import type { TopicListItem } from './composite.tsx'
import type { ForumKey } from './locales.ts'
import { Avatar } from './display.tsx'
import { Icon, type IconName } from './icons.tsx'

/** How many members and ranked topics the rail shows before it stops being a glance. 侧栏最多列出多少成员与上榜话题。 */
const MEMBER_LIMIT = 5
const TRENDING_LIMIT = 5

/**
 * One rail card: an icon, a quiet section title and a body slot.
 * 一张侧栏小卡：图标、安静的区段标题与内容槽。
 * @param props - the title, the optional icon and the body.
 * @returns the card.
 */
export function WidgetCard(props: { readonly title: string; readonly icon?: IconName; readonly children: ReactNode }) {
  return (
    <section className="forum-widget">
      <h2 className="forum-widget-title">
        {props.icon === undefined ? null : <Icon name={props.icon} size={14} />}
        {props.title}
      </h2>
      <div className="forum-widget-body">{props.children}</div>
    </section>
  )
}

/**
 * The home rail content: what is being discussed, who is here, and what this place is.
 *
 * The order is the design's: subjects first (what is worth reading), then names (who
 * wrote them), then the explanation for a first-time reader. The ranking is clickable
 * because a top-five list whose entries do nothing would be a decoration, not a tool.
 * 首页侧栏内容：大家在讨论什么、谁在这里、以及这里是什么。
 *
 * 顺序取设计：先主题（什么值得读）、再名字（谁写的）、最后给第一次来的人一句解释。榜单可点击，因为一份点了没反应的前五
 * 名只是装饰，不是工具。
 * @param props - the loaded rows, the loading flag, the translator and the open callback.
 * @returns the rail.
 */
export function HomeAside(props: {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly topics: readonly TopicListItem[]
  readonly loading: boolean
  readonly onOpen?: ((id: string) => void) | undefined
}) {
  const trending = rankTrending(props.topics)
  const members = rankMembers(props.topics)
  return (
    <div className="forum-rail">
      <WidgetCard title={props.t?.('trending') ?? '本页热议'} icon="fire">
        {props.loading
          ? <p className="forum-aside-copy">{props.t?.('loading') ?? '正在加载……'}</p>
          : trending.length === 0
            ? <p className="forum-aside-copy">{props.t?.('noTrending') ?? '这里还没有话题。'}</p>
            : <Ranking t={props.t} items={trending} onOpen={props.onOpen} />}
      </WidgetCard>
      <WidgetCard title={props.t?.('activeMembers') ?? '活跃成员'} icon="users">
        {members.length === 0
          ? <p className="forum-aside-copy">{props.t?.('noMembers') ?? '还没有成员发言。'}</p>
          : <MemberList t={props.t} members={members} />}
      </WidgetCard>
      <WidgetCard title={props.t?.('about') ?? '关于社区'} icon="sparkles">
        <p className="forum-aside-copy">{props.t?.('aboutCommunity') ?? '这里是成员公开发言的地方。'}</p>
      </WidgetCard>
    </div>
  )
}

/** One ranked member: who posted, and how many topics they own on this page. 一位上榜成员：谁发的，本页有几条话题。 */
interface MemberRank {
  readonly author: string
  readonly count: number
}

/**
 * Render the trend ranking: rank number, title and reply count.
 * 渲染热议榜：名次、标题与回复数。
 * @param props - the ranked items, the translator and the open callback.
 * @returns the list.
 */
function Ranking(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly items: readonly TopicListItem[]
  readonly onOpen?: ((id: string) => void) | undefined
}) {
  return (
    <ol className="forum-rank">
      {props.items.map((item, index) => (
        <li key={item.id} className="forum-rank-item">
          <span className={`forum-rank-num${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
          <span className="forum-rank-body">
            {props.onOpen === undefined
              ? <span className="forum-rank-title">{item.title}</span>
              : (
                <button type="button" className="forum-rank-title" title={item.title} onClick={() => props.onOpen?.(item.id)}>
                  {item.title}
                </button>
              )}
            <span className="forum-rank-meta">
              <Icon name="reply" size={12} />
              {item.replyCount}
              <span aria-hidden="true">·</span>
              {item.author}
            </span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/**
 * Render the member ranking, one name per line with an initials avatar.
 * 渲染成员榜，一行一个名字，配首字母头像。
 * @param props - the ranking and the translator.
 * @returns the list.
 */
function MemberList(props: {
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly members: readonly MemberRank[]
}) {
  return (
    <ol className="forum-member-list">
      {props.members.map(member => (
        <li key={member.author} className="forum-member-item">
          <Avatar name={member.author} size="sm" />
          <span className="forum-member-name">{member.author}</span>
          <span className="forum-member-count">{member.count} {props.t?.('topicUnit') ?? '个话题'}</span>
        </li>
      ))}
    </ol>
  )
}

/**
 * The heat of one row: the counts the API really serves, weighted so a discussion
 * outranks a merely viewed row. The weight is a display rule, not a server metric.
 * 一行的热度：由接口真实提供的计数加权而来，使有讨论的行排在只是被看过的行之前。权重是展示规则，不是服务端指标。
 * @param topic - the loaded row.
 * @returns the comparable heat value.
 */
function heatOf(topic: TopicListItem): number {
  return topic.replyCount * 3 + topic.likeCount * 2 + topic.viewCount
}

/**
 * Rank the loaded rows by heat, largest first.
 * 按热度对已载入行排序，最大的在前。
 * @param topics - the loaded rows.
 * @returns the ranked rows.
 */
export function rankTrending(topics: readonly TopicListItem[]): readonly TopicListItem[] {
  return [...topics].sort((left, right) => heatOf(right) - heatOf(left)).slice(0, TRENDING_LIMIT)
}

/**
 * Count topics per author across the loaded rows, keep the top few.
 * 按作者统计已载入行里的话题数，取前几名。
 * @param topics - the loaded rows.
 * @returns the ranking, largest first, then alphabetical.
 */
export function rankMembers(topics: readonly TopicListItem[]): readonly MemberRank[] {
  const counts = new Map<string, number>()
  for (const topic of topics) counts.set(topic.author, (counts.get(topic.author) ?? 0) + 1)
  return [...counts.entries()]
    .map(([author, count]) => ({ author, count }))
    .sort((left, right) => right.count - left.count || left.author.localeCompare(right.author))
    .slice(0, MEMBER_LIMIT)
}
