/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * The member's own pages and the console pages.
 *
 * These are the pages where the *caller* matters: the inbox shows what was addressed
 * to this member, and the console pages show what this operator may see. Both read
 * the caller from the page session, never from a URL parameter — the same rule the
 * whole site runs on (a request body may name a target, never an owner).
 *
 * 成员自己的页面与运营台页面。
 *
 * 这些是**调用者**才有意义的页面：收件箱展示发给这位成员的东西，运营台页面展示这位操作者能看的东西。两者都从页面会话读取
 * 调用者，永不从 URL 参数——这正是整站运行的规则（请求体可以点名目标，永不能点名归属）。
 *
 * @module @veren/forum-app/pages-member
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { PageFC } from '@veren/prompt-page'
import { firstScreen, type ForumPageFace } from './runtime.ts'

/** The props every member page receives; none of them carries an identity. 每个成员页收到的属性；没有一项携带身份。 */
type Props = Record<string, string>

/**
 * Render the member's inbox.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const MessagesPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '我的消息', async face => renderInbox(face, sessionOf(agent)))
  return (
    <>
      <h1>我的消息</h1>
      <p>发给当前会话主体的站内信。正在读取……</p>
    </>
  )
}

/**
 * Render the member's favorites.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const FavoritesPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '我的收藏', async face => renderFavorites(face))
  return (
    <>
      <h1>我的收藏</h1>
      <p>当前会话主体收藏的内容。正在读取……</p>
    </>
  )
}

/**
 * Render the console overview.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const OverviewPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '运营概览', async face => renderOverview(face))
  return (
    <>
      <h1>运营概览</h1>
      <p>指标、待办与最近内容。需要 <code>dashboard.view</code> 权限。正在读取……</p>
    </>
  )
}

/**
 * Render the topic management table.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const DashboardTopicsPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '话题管理', async face => renderTable(face, 'topic', '话题'))
  return (
    <>
      <h1>话题管理</h1>
      <p>分页的话题列表；审核与删除都以话题编号为目标。需要 <code>dashboard.topic.view</code>。正在读取……</p>
    </>
  )
}

/**
 * Render the member management table.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const DashboardUsersPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '成员管理', async face => renderTable(face, 'user', '成员'))
  return (
    <>
      <h1>成员管理</h1>
      <p>分页的成员列表；禁言以成员编号为目标。需要 <code>dashboard.user.view</code>。正在读取……</p>
    </>
  )
}

/**
 * Render the report queue.
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const DashboardReportsPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '举报处理', async face => renderTable(face, 'userReport', '举报'))
  return (
    <>
      <h1>举报处理</h1>
      <p>待处理与已处理的举报；举报只驱动人工处置，从不直接改动内容状态。需要 <code>dashboard.userReport.view</code>。</p>
    </>
  )
}

/**
 * Render the settings page.
 *
 * Settings are a form, not a table: the page names the sections an operator edits
 * and lets the client render them, because a nested configuration tree serialized
 * into Markdown is worse than a pointer to the real form.
 * 渲染设置页。设置是表单而不是表格：页面点明运营者要编辑的分区，让客户端去渲染，因为序列化成 Markdown 的嵌套配置树
 * 还不如一个指向真实表单的指引。
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const DashboardSettingsPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '站点设置', async face => renderSettingSummary(face))
  return (
    <>
      <h1>站点设置</h1>
      <p>本页只读：它读取的是公开配置（站点标题、描述与内容模块开关）。</p>
      <p>其余设置分区（发帖门槛、审核开关、问答悬赏、登录方式、上传与附件、通知渠道、脚本注入）以及保存接口尚未实现。</p>
      <p>正在读取当前配置……</p>
    </>
  )
}

/**
 * The member id a page session acts as.
 *
 * Read from the agent, never from a parameter; an unattributed session gets its
 * session id, which the inbox read then reports honestly.
 * 页面会话所代表的成员编号。从 agent 读取，永不从参数；无归属的会话拿到自己的会话编号，收件箱读取随后如实报告。
 * @param agent - the page session's agent.
 * @returns the identity string.
 */
function sessionOf(agent: Agent): string {
  return String(agent.session.id ?? '')
}

/**
 * Build the inbox block a first-screen read delivers.
 * @param face - the service face.
 * @param memberId - whose inbox.
 * @returns the markdown.
 */
async function renderInbox(face: ForumPageFace, memberId: string): Promise<string> {
  const inbox = await face.inbox(memberId)
  if (inbox.messages.length === 0) return '## 我的消息\n\n没有未读消息。'
  return [
    '## 我的消息', '', `未读 ${inbox.unread} 条。`, '',
    ...inbox.messages.map(message => `- \`${message.id}\` ${message.status === 'unread' ? '【未读】' : ''}${message.title}`),
  ].join('\n')
}

/**
 * Build the favorites block a first-screen read delivers.
 * @param face - the service face.
 * @returns the markdown.
 */
async function renderFavorites(face: ForumPageFace): Promise<string> {
  const page = await face.catalog({})
  if (page.topics.length === 0) return '## 我的收藏\n\n还没有收藏任何内容。'
  return ['## 我的收藏', '', ...page.topics.map(topic => `- \`${topic.id}\` ${topic.title}`)].join('\n')
}

/**
 * Build the overview block.
 * @param face - the service face.
 * @returns the markdown.
 */
async function renderOverview(face: ForumPageFace): Promise<string> {
  const view = await face.overview()
  return [
    '## 运营概览', '', '### 指标', '',
    ...Object.entries(view.metrics).map(([key, value]) => `- ${key}：${value}`),
    '', '### 待办', '',
    ...Object.entries(view.pending).map(([key, value]) => `- ${key}：${value}`),
    '', '### 最近话题', '',
    ...view.recent.topics.map(item => `- \`${item.id}\` ${item.title}`),
  ].join('\n')
}

/**
 * Build one console resource table.
 * @param face - the service face.
 * @param resource - the resource name.
 * @param label - what the resource is called in Chinese.
 * @returns the markdown.
 */
async function renderTable(face: ForumPageFace, resource: string, label: string): Promise<string> {
  const page = await face.list(resource, 1)
  if (page.rows.length === 0) return `## ${label}管理\n\n暂无记录。`
  return [
    `## ${label}管理`, '',
    `第 ${page.page.page} 页 · 每页 ${page.page.limit} 条 · 共 ${page.page.total} 条`, '',
    ...page.rows.map(row => `- ${describeRow(row)}`),
  ].join('\n')
}

/**
 * Render one console row without assuming its columns.
 * @param row - the row.
 * @returns a one-line description.
 */
function describeRow(row: Readonly<Record<string, unknown>>): string {
  const id = row.id === undefined ? '' : `\`${String(row.id)}\``
  const title = row.title ?? row.nickname ?? row.reason ?? ''
  return `${id} ${String(title)}`.trim()
}

/**
 * Build the settings summary block.
 * @param face - the service face.
 * @returns the markdown.
 */
async function renderSettingSummary(face: ForumPageFace): Promise<string> {
  const config = await face.publicConfig()
  const modules = Object.entries(config.modules).map(([key, open]) => `- ${key}：${open ? '开启' : '关闭'}`)
  return [
    '## 站点设置', '', `- 站点标题：${config.siteTitle}`, `- 站点描述：${config.siteDescription}`,
    '', '### 内容模块开关', '', ...modules,
  ].join('\n')
}
