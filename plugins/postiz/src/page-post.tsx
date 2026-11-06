/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 详情页（detail 档）：URL 带 :postId，只处理本页这一条内容根。
 * 失败处置的入口（改期=重新排期；删除=软删整组；重发=显式 republish）。
 * The detail page (the detail archetype): the url carries :postId and handles
 * exactly this one content root. The failure-handling entry (reschedule =
 * schedule again; delete = the group's soft-clean; republish = explicit).
 * @module @veren/postiz/page-post
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 本页工具（矩阵的行）：详情 + 写 + 跨页读 / this page's matrix rows: detail + writes + the cross-page read */
function registerPageTools(agent: Agent): void {
  for (const localName of ['post_detail', 'reschedule_post', 'delete_post', 'list_channels', 'suggest_slot']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：这一条的真身随消息送达（打不开就如实说）/
 * the first-screen lifecycle: this row's real body as a message (an absent one is stated honestly) */
async function postFirstScreen(agent: Agent, postId: string): Promise<() => Promise<void>> {
  followupText(agent, `[postiz] 详情页 ${postId}。用 post_detail 读取该 id 的完整行；失败内容带 error 原因，处置顺序：`
    + '先看原因（UNCONFIRMED_OUTCOME 先到平台核对，不要重发）→ 重新排期 reschedule_post（已发布要 republish）或 delete_post。'
    + ` / detail page ${postId}. Read the full row with post_detail; a failed one carries its error reason; treat in the listed order.`
    + ` 完整链接 ${URL_PREFIX}/post/${postId}`)
  return async () => undefined
}

/** 详情页组件体（一次性渲染）/ the detail page's body (the one-shot render) */
export const PostPage: PageFC<{ postId: string }> = (props, agent) => {
  registerPageTools(agent)
  const postId = String(props.postId ?? '')
  agent.ctx.effect(() => postFirstScreen(agent, postId), 'postiz:post-first-screen')
  return (
    <>
      <h1>内容详情 · {postId}</h1>
      <blockquote>正文随首屏消息送达；处置入口：reschedule_post（重新排期）/ delete_post（软删整组）/ post_detail（重读）。
        结果未确认时先到平台核对，再决定是否重发。</blockquote>
    </>
  )
}

export const PostMeta: ComponentPageMeta = {
  name: 'post',
  url: `${URL_PREFIX}/post/:postId`,
  description: '单条内容详情页：读完整行、改期/重发/删除，看失败原因与平台链接',
  writes: true,
  unattended: {
    serves: '单条内容的读与失败处置（写工具按本页 id 收窄）',
    level: 'L1',
    evidence: 'post_detail 返回的行状态 + 错误账（post_errors 可机查）',
    escape: '处置失败时保留 error 原因原样告知；绝不悬置、绝不盲重发',
  },
  instructions: '这是单条内容的详情页（url 带 postId）。先 post_detail 读完整行再谈处置；'
    + 'UNCONFIRMED_OUTCOME/结果未确认时禁止直接重发，如实告知用户先核对。'
    + 'reschedule_post 的 republish=true 是已发布内容的重发许可；delete_post 软删整组。'
    + '任务通知的目标页就是本页——处理收件箱里的发布结果时按本页 id 操作。',
}
