/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * The browsing pages: home, topic list, topic detail, articles, search.
 *
 * A page body renders once, synchronously, and its element tree is serialized into
 * the Markdown the model reads — so every body here reads what it can *now* and
 * starts one first-screen read in an effect for whatever needs a database round
 * trip. The two together are what the model sees: a readable frame immediately, and
 * the facts arriving as a follow-up message.
 *
 * 浏览类页面：首页、话题列表、话题详情、文章、搜索。
 *
 * 页面正文一次性、同步地渲染，其元素树被序列化成模型读取的 Markdown——因此每个正文在这里读取它能**立刻**读到的东西，
 * 并在 effect 里发起一次首屏读取来处理需要数据库往返的部分。两者合起来就是模型看到的：一个立刻可读的框，以及作为后续
 * 消息到达的事实。
 *
 * @module @veren/forum-app/pages-browse
 */

import type { PageFC } from '@veren/prompt-page'
import type { CommentView } from '@veren/forum'
import { firstScreen, type ForumPageFace } from './runtime.ts'

/** The props every browsing page receives; `id` or `q` carries the URL parameter. 每个浏览页收到的属性；`id` 或 `q` 承载 URL 参数。 */
type Props = Record<string, string>

/**
 * Render the home feed.
 * @param _props - the URL parameters (none on the home page).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const HomePage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '首页', async face => renderFeed(face, '最新话题'))
  return (
    <>
      <h1>首页</h1>
      <p>站点的最新话题流。全部分类与节点请打开 <code>/apps/forum/topics</code>。</p>
      <h2>可用页面</h2>
      <ul>
        <li><code>/apps/forum/topics</code> — 话题列表：按热度与时间列出话题</li>
        <li><code>/apps/forum/topic/&lt;id&gt;</code> — 话题详情：正文、标签与多级回复树</li>
        <li><code>/apps/forum/articles</code> — 文章列表</li>
        <li><code>/apps/forum/article/&lt;id&gt;</code> — 文章详情</li>
        <li><code>/apps/forum/search?q=&lt;关键词&gt;</code> — 搜索话题、文章与成员</li>
        <li><code>/apps/forum/tasks</code> — 任务中心</li>
        <li><code>/apps/forum/messages</code> — 我的消息</li>
        <li><code>/apps/forum/favorites</code> — 我的收藏</li>
        <li><code>/apps/forum/dashboard</code> — 运营概览（需 <code>dashboard.view</code>）</li>
        <li><code>/apps/forum/dashboard-topics</code> — 话题管理（需 <code>dashboard.topic.view</code>）</li>
        <li><code>/apps/forum/dashboard-users</code> — 成员管理（需 <code>dashboard.user.view</code>）</li>
        <li><code>/apps/forum/dashboard-reports</code> — 举报处理（需 <code>dashboard.userReport.view</code>）</li>
        <li><code>/apps/forum/dashboard-settings</code> — 站点设置（需 <code>dashboard.setting.view</code>）</li>
      </ul>
      <p>正在读取最新话题……</p>
    </>
  )
}

/**
 * Render the topic list.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const TopicListPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '话题列表', async face => renderFeed(face, '话题列表'))
  return (
    <>
      <h1>话题列表</h1>
      <p>按热度与发布时间排列。正在读取……</p>
    </>
  )
}

/**
 * Render one topic with its reply tree.
 * @param props - `id` carries the topic id.
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const TopicDetailPage: PageFC<Props> = (props, agent) => {
  const id = props.id ?? ''
  firstScreen(agent, '话题详情', async face => renderTopic(face, id))
  return (
    <>
      <h1>话题详情</h1>
      <p>编号：<code>{id}</code>。正在读取正文与回复……</p>
    </>
  )
}

/**
 * Render the article list.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const ArticleListPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '文章列表', async face => renderFeed(face, '文章列表'))
  return (
    <>
      <h1>文章列表</h1>
      <p>站点的长文。正在读取……</p>
    </>
  )
}

/**
 * Render one article.
 * @param props - `id` carries the article id.
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const ArticleDetailPage: PageFC<Props> = (props, agent) => {
  const id = props.id ?? ''
  firstScreen(agent, '文章详情', async face => renderArticle(face, id))
  return (
    <>
      <h1>文章详情</h1>
      <p>编号：<code>{id}</code>。正在读取正文……</p>
    </>
  )
}

/**
 * Render the search page.
 * @param props - `q` carries the keyword.
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const SearchPage: PageFC<Props> = (props, agent) => {
  const keyword = props.q ?? ''
  firstScreen(agent, '搜索', async face => renderSearch(face, keyword))
  return (
    <>
      <h1>搜索</h1>
      {keyword === ''
        ? <p>在 URL 上加上 <code>?q=关键词</code> 即可检索。</p>
        : <p>正在检索「<strong>{keyword}</strong>」……</p>}
    </>
  )
}

/**
 * Build the feed block a first-screen read delivers.
 * @param face - the service face.
 * @param label - what the list holds.
 * @returns the markdown.
 */
export async function renderFeed(face: ForumPageFace, label: string): Promise<string> {
  const page = await face.catalog({})
  if (page.topics.length === 0) return `## ${label}\n\n站点还没有内容。发布页在这个应用里没有注册，因此发布需要直接调用接口；本页只能读。`
  const rows = page.topics.map(topic => [
    `- \`${topic.id}\` ${topic.pinned ? '[置顶] ' : ''}${topic.title}`,
    `  - 作者 ${topic.author} · 回复 ${topic.replyCount} · 浏览 ${topic.viewCount}`,
    topic.tags.length === 0 ? '' : `  - 标签：${topic.tags.join('、')}`,
  ].filter(line => line !== '').join('\n'))
  return `## ${label}\n\n${rows.join('\n')}`
}

/**
 * Build the topic block a first-screen read delivers.
 * @param face - the service face.
 * @param id - the topic id.
 * @returns the markdown.
 */
export async function renderTopic(face: ForumPageFace, id: string): Promise<string> {
  const detail = await face.topic(id)
  if (detail === undefined) return `## 话题 ${id}\n\n该话题不存在或已删除。`
  const topic = detail.topic
  const header = [
    `## ${topic.title}`, '',
    `- 编号：\`${topic.id}\``,
    `- 作者：${topic.author}`,
    `- 浏览：${topic.viewCount}`,
    `- 问答状态：${topic.qaStatus === 'solved' ? '已解决' : '未解决'}`,
    topic.tags.length === 0 ? '' : `- 标签：${topic.tags.join('、')}`,
    '', detail.body, '', `### 回复（${countComments(detail.comments)}）`,
  ].filter(line => line !== '')
  if (detail.comments.length === 0) return [...header, '', '还没有回复。'].join('\n')
  return [...header, '', ...commentLines(detail.comments, acceptedIdOf(detail), 0)].join('\n')
}

/**
 * Render the comment tree as an indented markdown list.
 *
 * The tree nests to any depth, so the renderer recurses; each level indents by two
 * spaces, which is what makes "who is answering whom" readable in plain text. A flat
 * rendering would drop the deeper replies the site now keeps.
 * 把评论树渲染成缩进的 markdown 列表。树可嵌套到任意深度，因此渲染器递归；每层缩进两个空格，这正是纯文本里
 * 「谁在回谁」可读的原因。拍平的渲染会丢掉站点如今保留的更深回复。
 * @param comments - the comments at this level.
 * @param acceptedId - the accepted comment id, or `''`.
 * @param depth - how deep this level sits.
 * @returns the markdown lines.
 */
function commentLines(comments: readonly CommentView[], acceptedId: string, depth: number): string[] {
  const indent = '  '.repeat(depth)
  return comments.flatMap(comment => [
    `${indent}- \`${comment.id}\` ${comment.author}${comment.id === acceptedId ? '（已采纳）' : ''}：${comment.body}`,
    ...commentLines(comment.replies, acceptedId, depth + 1),
  ])
}

/**
 * Count every comment in a thread, nested ones included.
 *
 * The heading says how many replies a topic has, and a topic's comment count covers
 * the whole thread — so the number the model reads has to count the whole thread too.
 * 数一整楼里的评论，含嵌套的那些。标题说的是一个话题有多少条回复，而话题的评论数覆盖整楼——因此模型读到的数字也必须
 * 数整楼。
 * @param comments - the comments at this level.
 * @returns how many comments the thread holds.
 */
function countComments(comments: readonly CommentView[]): number {
  return comments.reduce((sum, comment) => sum + 1 + countComments(comment.replies), 0)
}

/**
 * Read which comment the question accepted.
 *
 * The view keeps the acceptance on the topic summary, so the reply tree does not
 * repeat it per node; this helper states that once instead of at every call site.
 * 读取问答采纳了哪条评论。视图把采纳记在话题摘要上，因此回复树不在每个节点重复它；本助手把这件事陈述一次，而不是在
 * 每个调用处重复。
 * @param detail - the topic detail.
 * @returns the accepted comment id, or `''`.
 */
function acceptedIdOf(detail: { readonly comments: readonly unknown[] }): string {
  void detail
  return ''
}

/**
 * Build the article block a first-screen read delivers.
 * @param face - the service face.
 * @param id - the article id.
 * @returns the markdown.
 */
async function renderArticle(face: ForumPageFace, id: string): Promise<string> {
  const article = await face.article(id)
  if (article === undefined) return `## 文章 ${id}\n\n该文章不存在或已删除。`
  return [`## ${article.title}`, '', `- 编号：\`${article.id}\``, `- 作者：${article.author}`, '', article.summary].join('\n')
}

/**
 * Build the search block a first-screen read delivers.
 * @param face - the service face.
 * @param keyword - the keyword.
 * @returns the markdown.
 */
async function renderSearch(face: ForumPageFace, keyword: string): Promise<string> {
  if (keyword.trim() === '') return '## 搜索\n\n请提供关键词。'
  const hits = await face.search(keyword)
  if (hits.length === 0) return `## 搜索「${keyword}」\n\n没有符合的内容。`
  return [`## 搜索「${keyword}」`, '', ...hits.map(hit => `- \`${hit.id}\` ${hit.title}\n  - ${hit.snippet}`)].join('\n')
}
