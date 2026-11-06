/**
 * The two pages the catalogue names but this application used to leave unregistered.
 *
 * Every page here renders a readable frame immediately and delivers its first read as a
 * follow-up message. That is the shape `pages.md §1` asks for: the frame is the same text a
 * human would see, and the delivery is the read the session actually performs.
 *
 * 目录点名、而本应用此前未登记的两页。
 *
 * 这里的每一页都立刻渲染一个可读的框架，并把第一次读取作为跟进消息投递。这正是 `pages.md §1` 要求的形状：框架是人会看到的
 * 同一段文字，而投递是会话真正执行的那次读取。
 *
 * @module @veren/forum-app/pages-extended
 */

import type { PageFC } from '@veren/prompt-page'
import { firstScreen } from './runtime.ts'

/** The URL parameters every forum page receives. 每个论坛页面都会收到的 URL 参数。 */
type Props = Record<string, string>

/**
 * Render the compose page, which is how a member starts a topic.
 *
 * A page session cannot type into a form, so this page's job is different from the console's:
 * it states the shape a publish must have and points at the route that accepts it.
 * 渲染发布页，这是成员发起一条话题的方式。
 *
 * 页面会话无法在表单里打字，因此本页的职责与运营台不同：它说明一次发布必须具备的形状，并指出接受它的那条路由。
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const ComposePage: PageFC<Props> = (_props, agent) => {
  // firstScreen 需要一个读取动作；发布页没有可读的实体，因此它读的是板块清单——发布必须选择节点。
  // `firstScreen` wants a read; the compose page has no entity to read, so it reads the board
  // list — a publish has to name a category.
  firstScreen(agent, '发布话题', async () => [
    '- 已加载节点清单（发布时需要一个 categoryId）',
    '- 标题、正文为必填；tweet 与 qa 的正文规则不同',
    '- 提交走 POST /forum/api/topic/create，需要会话',
  ].join('\n'))
  return (
    <>
      <h1>发布话题</h1>
      <p>在这个页面的会话里说明要发布的内容，由会话替你调用发布接口。</p>
      <ul>
        <li>节点决定内容出现在哪里，问答节点只接受问答。</li>
        <li>标题与正文都是必填，动态（tweet）可以没有标题。</li>
        <li>命中的治理规则可能让这次发布进入待审核。</li>
      </ul>
    </>
  )
}

/**
 * Render the task center, where the site's scoring tasks and their progress live.
 * 渲染任务中心：站点的积分任务与进度所在之处。
 * @param _props - the URL parameters (none).
 * @param agent - the page session's agent.
 * @returns the element tree.
 */
export const TasksPage: PageFC<Props> = (_props, agent) => {
  firstScreen(agent, '任务中心', async () => [
    '- 任务按周期结算：一次性、每日、每周',
    '- 完成计入积分与经验，达到阈值自动升级',
    '- 部分任务同时发放徽章',
  ].join('\n'))
  return (
    <>
      <h1>任务中心</h1>
      <p>站点的积分任务、周期与奖励。</p>
      <ul>
        <li>每个任务有事件类型、周期与上限次数。</li>
        <li>奖励分两部分：积分（可消费）与经验（驱动等级）。</li>
        <li>任务完成后是否发徽章由任务自身声明。</li>
      </ul>
    </>
  )
}
