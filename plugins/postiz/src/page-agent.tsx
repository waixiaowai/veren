/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 智能体页（agent 档，`/apps/postiz/agent`）：生成候选与整周草稿。
 * 候选只是候选——落草稿要显式调 submit_post（intent=draft），生成结果同样过复核。
 * The agent page (the agent archetype): candidate generation and whole-week drafts.
 * A candidate stays a candidate — landing a draft takes an explicit submit_post
 * (intent=draft), and generated content passes the same review.
 * @module @veren/postiz/page-agent
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, pageLink, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 本页工具（矩阵的行）：生成 + 落草稿 / this page's matrix rows: generation + landing drafts */
function registerPageTools(agent: Agent): void {
  for (const localName of ['generate_content', 'draft_week', 'submit_post', 'list_channels']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：生成额度随消息送达 / the first screen: the generation quota rides the message */
async function agentFirstScreen(agent: Agent): Promise<() => Promise<void>> {
  const quota = requireRuntime().store.quota()
  followupText(agent, ['[postiz] 智能体页已打开 / the agent page is open',
    `本周期生成候选：${quota.aiUsed}/${quota.aiLimit}（额度用尽时生成直接返回错误事件，不产候选）`,
    '生成用 generate_content（topic + 渠道 + 语气 + 语言 + 候选数），整周草稿用 draft_week（只落 draft 意图，不排期）。',
    '候选接受后要用 submit_post 显式落库（intent=draft 或 schedule）；生成内容与手写内容走同一复核。',
    pageLink('agent')].join('\n'))
  return async () => undefined
}

/** 智能体页组件体 / the agent page's body */
export const AgentPage: PageFC = (_props, agent) => {
  registerPageTools(agent)
  agent.ctx.effect(() => agentFirstScreen(agent), 'postiz:agent-first-screen')
  const quota = requireRuntime().store.quota()
  return (
    <>
      <h1>内容排期发布 · 智能体</h1>
      <p>用模型生成候选与整周草稿；候选不会自动落库或排期——接受后要显式提交。</p>
      <p>本周期生成额度：{quota.aiUsed}/{quota.aiLimit}。额度用尽时生成立即返回错误事件并结束，界面给额度提示。</p>
      <ul>
        <li>generate_content：按主题、渠道、语气与语言生成候选项</li>
        <li>draft_week：把一份 brief 铺成一周草稿（全部 draft 意图）</li>
        <li>submit_post：把接受的候选落成草稿或排期（与手写内容走同一复核）</li>
      </ul>
      <p>流式失败一定显式收尾：模型中断会以错误事件结束，不会悬挂。</p>
    </>
  )
}

export const AgentMeta: ComponentPageMeta = {
  name: 'agent',
  url: `${URL_PREFIX}/agent`,
  description: '智能体页：生成候选与整周草稿，候选需显式落库且与手写内容同复核',
  writes: true,
  instructions: '这是智能体生成页。generate_content 产候选（额度先判，用尽返回错误事件），'
    + 'draft_week 铺整周草稿（只 draft 意图）。候选接受后必须用 submit_post 显式落库，'
    + '生成内容与手写内容走同一复核；超长候选会被拒绝，不要绕过。',
}
