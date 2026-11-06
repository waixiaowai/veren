/**
 * The topic page's parts: the body of a topic, the marks that say what it is, and
 * the byline that answers "who wrote this".
 *
 * They live apart from the page itself so that the page stays a page: assembly and
 * nothing else. The page owns the route's parameters, these own the parts of what
 * the reader sees.
 *
 * 话题页的零件：话题的正文、说明它是什么的标记，以及回答「谁写的」的那条作者行。
 *
 * 它们与页面本身分开住，好让页面仍然是页面：只做组装，别的都不管。页面拥有路由的参数，这些拥有读者看到的那些部分。
 *
 * @module @veren/forum-ui/client/page-topic
 */

import { useState } from 'react'
import { Button } from './basic.tsx'
import type { ForumKey } from './locales.ts'
import { Avatar, Chip, Skeleton, Stat, Tag } from './display.tsx'
import { Icon } from './icons.tsx'
import type { TopicPageProps } from './pages.tsx'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/**
 * The topic's own body: what kind it is, who wrote it and what it says.
 * 话题的正文：它是什么类型、谁写的、说了什么。
 * @param props - the topic and how many comments its thread holds.
 * @returns the element tree.
 */
export function TopicArticle(props: TopicPageProps & { readonly replyCount: number }) {
  return (
    <article className="forum-detail">
      <TopicChips kind={props.kind} qaStatus={props.qaStatus} bounty={props.bounty} t={props.t} />
      <h1 className="forum-detail-title">{props.title}</h1>
      <TopicByline
        author={props.author}
        categoryName={props.categoryName}
        createdAt={props.createdAt}
        viewCount={props.viewCount}
        likeCount={props.likeCount}
        replyCount={props.replyCount}
        t={props.t}
        onOpenAuthor={props.onOpenAuthor}
      />
      {props.tags.length === 0 ? null : (
        <div className="forum-detail-tags">{props.tags.map(tag => <Tag key={tag}>{tag}</Tag>)}</div>
      )}
      <div className="forum-prose">{props.body}</div>
      <TopicActions likeCount={props.likeCount} t={props.t} onReact={props.onReact} />
      <div className="forum-detail-actions">
        <Button onPress={focusComposer}>{props.t?.('joinDiscussion') ?? '参与讨论'}</Button>
      </div>
    </article>
  )
}

/**
 * The action bar under the body: like and favorite, the two reactions a reader
 * gives without writing anything.
 * 正文下的动作条：点赞与收藏，读者不写一个字也能给出的两种表态。
 * @param props - the like count, the translator and the react action.
 * @returns the element tree.
 */
function TopicActions(props: {
  readonly likeCount: number
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onReact?: ((action: 'like' | 'unlike' | 'favorite' | 'unfavorite') => Promise<boolean>) | undefined
}) {
  const [liked, setLiked] = useState(false)
  const [favorited, setFavorited] = useState(false)
  if (props.onReact === undefined) return null
  const react = (action: 'like' | 'unlike' | 'favorite' | 'unfavorite', done: (taken: boolean) => void): void => {
    void props.onReact?.(action).then(done)
  }
  return (
    <div className="forum-topic-actions">
      <Button variant={liked ? 'primary' : 'secondary'} onPress={() => react(liked ? 'unlike' : 'like', taken => { if (taken) setLiked(!liked) })}>
        <Icon name="like" />
        {liked ? props.t?.('liked') ?? '已赞' : props.t?.('like') ?? '点赞'} {props.likeCount + (liked ? 1 : 0)}
      </Button>
      <Button variant={favorited ? 'primary' : 'secondary'} onPress={() => react(favorited ? 'unfavorite' : 'favorite', taken => { if (taken) setFavorited(!favorited) })}>
        {favorited ? props.t?.('favorited') ?? '已收藏' : props.t?.('favorite') ?? '收藏'}
      </Button>
    </div>
  )
}

/**
 * The marks that say what kind of topic this is.
 * 说明这条话题是什么类型的那些标记。
 * @param props - the kind, the answer state and the bounty.
 * @returns the element tree.
 */
function TopicChips(props: {
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly qaStatus: 'unsolved' | 'solved'
  readonly bounty: number
  readonly t?: ((key: ForumKey) => string) | undefined
}) {
  return (
    <div className="forum-detail-chips">
      {props.kind === 'qa' ? <Chip tone="info" icon="sparkles">{props.t?.('kindQa') ?? '问答'}</Chip> : null}
      {props.kind === 'tweet' ? <Chip tone="info">{props.t?.('kindTweet') ?? '动态'}</Chip> : null}
      {props.kind === 'qa' && props.qaStatus === 'solved' ? <Chip tone="success" icon="check">{props.t?.('solved') ?? '已解决'}</Chip> : null}
      {props.bounty > 0 ? <Chip tone="warning">{props.t?.('bountyLabel') ?? '悬赏'} {props.bounty}</Chip> : null}
    </div>
  )
}

/**
 * Who wrote the topic, where it sits and what it has collected.
 * 谁写了这条话题、它属于哪个板块、它收获了什么。
 * @param props - the byline's facts and the translator.
 * @returns the element tree.
 */
function TopicByline(props: {
  readonly author: string
  readonly categoryName: string
  readonly createdAt: number
  readonly viewCount: number
  readonly likeCount: number
  readonly replyCount: number
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpenAuthor?: ((author: string) => void) | undefined
}) {
  const relative = relativeTimeLabel(relativeTimeOf(props.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])
  return (
    <div className="forum-detail-byline">
      <Avatar name={props.author} size="lg" />
      <div className="forum-detail-author">
        {props.onOpenAuthor === undefined
          ? <span className="forum-detail-author-name">{props.author}</span>
          : (
            <button type="button" className="forum-detail-author-name forum-member-link" onClick={() => props.onOpenAuthor?.(props.author)}>
              {props.author}
            </button>
          )}
        <span className="forum-detail-meta">
          {props.categoryName === '' ? null : <>{props.categoryName}<span aria-hidden="true"> · </span></>}
          <time dateTime={isoTimeOf(props.createdAt)} title={absoluteTimeOf(props.createdAt)}>{relative}</time>
        </span>
      </div>
      <div className="forum-detail-stats">
        <Stat icon="reply" value={props.replyCount} label={props.t?.('metaReplies') ?? '回复'} />
        <Stat icon="eye" value={props.viewCount} label={props.t?.('metaViews') ?? '浏览'} />
        <Stat icon="like" value={props.likeCount} label={props.t?.('metaLikes') ?? '赞'} />
      </div>
    </div>
  )
}

/**
 * The detail page's loading shape: title, byline, prose lines and one reply.
 * 详情页的加载形状：标题、作者行、正文行与一条回复。
 * @returns the skeleton.
 */
export function DetailSkeleton() {
  return (
    <div className="forum-detail-skeleton" aria-hidden="true">
      <Skeleton variant="title" />
      <div className="forum-detail-byline">
        <Skeleton variant="avatar" />
        <Skeleton variant="line" />
      </div>
      <Skeleton variant="line" />
      <Skeleton variant="line" />
      <Skeleton variant="line" />
    </div>
  )
}

/**
 * Move the reader to the composer without leaving the page.
 *
 * The detail page's main action is replying; putting a "join the discussion" button
 * at the end of the body saves a scroll to a composer that is already on the page.
 * 把读者带到输入框而不离开页面。
 *
 * 详情页的主动作是回复；在正文末尾放一个「参与讨论」按钮，省掉滚到页尾输入框的那一步，而输入框本来就在本页。
 */
export function focusComposer(): void {
  const field = document.getElementById('forum-reply')
  if (field === null) return
  field.scrollIntoView({ block: 'center' })
  field.focus()
}
