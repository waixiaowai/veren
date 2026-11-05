/**
 * The detail link each message type points at, derived once.
 *
 * notify.md key decision 4: 详情链接由类型推导，链接变化只改一处. Every caller
 * passes its own facts and gets the site's canonical path back, so a route rename
 * is one edit rather than a search across every module that can notify.
 *
 * 每种消息类型指向的详情链接，只推导一处。
 *
 * notify.md 关键决策 4：详情链接由类型推导，链接变化只改一处。每个调用方传入自己的事实并拿回站点规范路径，因此
 * 改一条路由是改一处，而不是在每一处会发出通知的模块里搜索。
 *
 * @module @veren/forum-notify/links
 */

import type { MessageType } from '@veren/forum-domain'

/**
 * Build the canonical in-site path a message's button opens.
 *
 * Facts missing from `extra` fall back to the section index rather than to an
 * empty link, so a malformed notice still lands somewhere useful.
 * 构建消息按钮打开的站内规范路径。`extra` 中缺失的事实回落到栏目索引而不是空链接，因此格式不完整的通知仍会
 * 落到有用的地方。
 * @param type - the message type.
 * @param extra - the facts the path needs.
 * @returns the in-site path, beginning with `/`.
 */
export function detailPathOf(
  type: MessageType,
  extra: Readonly<Record<string, string | number>> = {},
): string {
  switch (type) {
    case 'topic.comment':
    case 'comment.reply':
    case 'topic.like':
    case 'topic.favorite':
    case 'topic.recommend':
    case 'topic.delete':
    case 'qa.answer.accepted':
      return topicPath(extra)
    case 'article.comment':
      return articlePath(extra)
    case 'level.up':
      return '/tasks'
    case 'badge.grant':
      return memberBadgePath(extra)
    default:
      return assertNever(type)
  }
}

/**
 * The topic path, or the topic index when the id is missing.
 * @param extra - the facts.
 * @returns the path.
 */
function topicPath(extra: Readonly<Record<string, string | number>>): string {
  const id = extra.topicId
  return id === undefined ? '/topics' : `/topic/${String(id)}`
}

/**
 * The article path, or the article index when the id is missing.
 * @param extra - the facts.
 * @returns the path.
 */
function articlePath(extra: Readonly<Record<string, string | number>>): string {
  const id = extra.articleId
  return id === undefined ? '/articles' : `/article/${String(id)}`
}

/**
 * The badge path, or the member centre when the member id is missing.
 * @param extra - the facts.
 * @returns the path.
 */
function memberBadgePath(extra: Readonly<Record<string, string | number>>): string {
  const memberId = extra.memberId
  return memberId === undefined ? '/user/profile' : `/user/${String(memberId)}/badges`
}

/**
 * Fail loudly on a message type this function forgot to route.
 *
 * The closed union means the compiler has already ruled this out; keeping the
 * check means adding a type without a route is a compile error rather than a dead
 * link nobody notices for weeks.
 * 对本函数忘记路由的消息类型响亮失败。闭集意味着编译器已经排除了这种情况；保留这个检查意味着新增类型却没有路由
 * 会是编译错误，而不是一条几周都没人发现的死链。
 * @param value - the unreachable value.
 * @returns never.
 */
function assertNever(value: never): never {
  throw new Error(`未处理的站内信类型：${String(value)}`)
}

/**
 * Join the site's base URL with an in-site path.
 * @param baseUrl - the configured site address, possibly empty.
 * @param path - the in-site path.
 * @returns an absolute URL when a base is configured, else the path.
 */
export function absoluteLink(baseUrl: string, path: string): string {
  if (baseUrl === '') return path
  return `${baseUrl.replace(/\/+$/u, '')}${path}`
}
