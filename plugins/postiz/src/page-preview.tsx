/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 预览页（preview 档，`/apps/postiz/preview/:postId`）：只读正文、平台侧样式模拟与
 * 内容内评论。评论锚点在正文改写后仍可见，只把锚点标成失效（workspace.md W4）。
 * The preview page (the preview archetype): the read-only body, the platform-style
 * mock and the in-content comments. A comment stays visible after the body was
 * rewritten; only its anchor is marked invalid (workspace.md W4).
 * @module @veren/postiz/page-preview
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 本页工具（矩阵的行）：只读正文 + 评论 / this page's matrix rows: the read-only body + comments */
function registerPageTools(agent: Agent): void {
  for (const localName of ['post_detail', 'list_comments', 'add_comment', 'resolve_comment']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：这一条正文的真身随消息送达 / the first screen: this row's real body rides the message */
async function previewFirstScreen(agent: Agent, postId: string): Promise<() => Promise<void>> {
  const row = requireRuntime().store.posts().find((entry) => entry.id === postId)
  followupText(agent, ['[postiz] 预览页已打开 / the preview page is open',
    row === undefined
      ? `找不到内容 ${postId}（可能已被删除）：如实告知，不要编造正文。`
      : `内容 ${row.id}：${row.state} · ${row.providerIdentifier} · ${row.publishAtUtc}`,
    ...(row === undefined ? [] : [`正文：${row.content}`]),
    '评论用 list_comments 读（锚点失效的评论仍列出并标注 invalid）、add_comment 写、resolve_comment 标记解决。',
    `本页链接 ${URL_PREFIX}/preview/${postId}`].join('\n'))
  return async () => undefined
}

/** 预览页组件体 / the preview page's body */
export const PreviewPage: PageFC<{ postId: string }> = (props, agent) => {
  registerPageTools(agent)
  const postId = String(props.postId ?? '')
  agent.ctx.effect(() => previewFirstScreen(agent, postId), 'postiz:preview-first-screen')
  const row = requireRuntime().store.posts().find((entry) => entry.id === postId)
  return (
    <>
      <h1>内容排期发布 · 预览</h1>
      {row === undefined
        ? <p>找不到内容 {postId}。它可能已被删除；用 post_detail 复核，不要凭记忆补写正文。</p>
        : (
          <>
            <p>{row.state} · {row.providerIdentifier} · {row.publishAtUtc}</p>
            <blockquote>{row.content}</blockquote>
            {row.releaseUrl === undefined ? null : <p>平台链接：{row.releaseUrl}</p>}
          </>
        )}
      <p>这里是只读预览：正文不会因查看而改变；评论挂在这一条内容上，锚点失效时讨论仍然保留。</p>
    </>
  )
}

export const PreviewMeta: ComponentPageMeta = {
  name: 'preview',
  url: `${URL_PREFIX}/preview/:postId`,
  description: '预览页：只读正文与平台链接、内容内评论（锚点失效时保留讨论并标注）',
  writes: true,
  instructions: '这是只读预览页（url 带 postId）。用 post_detail 复核正文，list_comments 读评论，'
    + 'add_comment 写评论（可选锚点 start/end/quote，写入时与正文校验），resolve_comment 标记解决。'
    + '正文被改写后锚点会标 invalid，但评论不删除——照实呈现，不要当成错误。',
}
