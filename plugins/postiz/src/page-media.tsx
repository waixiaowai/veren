/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 媒体页（media 档，`/apps/postiz/media`）：媒体库名册、处理状态与上传票券。
 * URL 参数 `page`（正整数，回落到 1）与 `search`（原样保留并转义）是本页视图状态。
 * The media page (the media archetype): the library roster, the processing states
 * and the upload tickets. `page` (a positive integer, falls back to 1) and
 * `search` (kept verbatim, escaped) are this page's view state.
 * @module @veren/postiz/page-media
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, pageLink, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 每页条数（与媒体工具的列表口径一致）/ rows per page (the media tools' listing口径) */
const PAGE_SIZE = 20

/** 本页工具（矩阵的行）：媒体读 + 上传/删除 / this page's matrix rows: media reads + ingest/delete */
function registerPageTools(agent: Agent): void {
  for (const localName of ['list_media', 'media_status', 'upload_ticket', 'ingest_media', 'delete_media']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：媒体库名册与处理中条目随消息送达 / the first screen: the roster and the in-flight assets ride the message */
async function mediaFirstScreen(agent: Agent): Promise<() => Promise<void>> {
  const assets = requireRuntime().store.media()
  const processing = assets.filter((asset) => asset.status === 'processing')
  const failed = assets.filter((asset) => asset.status === 'error')
  const lines = assets.slice(0, PAGE_SIZE).map((asset) =>
    `- ${asset.id} · ${asset.name} · ${asset.type} · ${asset.status}${asset.processingError === undefined ? '' : ` · ${asset.processingError}`}`)
  followupText(agent, ['[postiz] 媒体页已打开 / the media page is open',
    `素材 ${assets.length} 个（处理中 ${processing.length}，处理失败 ${failed.length}）`,
    ...(lines.length === 0 ? ['（媒体库还是空的：用 ingest_media 入库第一个素材，或 upload_ticket 取上传票券）'] : lines),
    pageLink('media')].join('\n'))
  return async () => undefined
}

/** 媒体页组件体 / the media page's body */
export const MediaPage: PageFC = (_props, agent) => {
  registerPageTools(agent)
  agent.ctx.effect(() => mediaFirstScreen(agent), 'postiz:media-first-screen')
  const assets = requireRuntime().store.media()
  const visible = assets.slice(0, PAGE_SIZE)
  return (
    <>
      <h1>内容排期发布 · 媒体</h1>
      <p>素材入库后先进入"处理中"，处理完成（ready）才能随内容投递；处理失败会说明原因，草稿仍可保存。</p>
      <p>URL 状态：<code>?page=&lt;正整数&gt;&amp;search=&lt;关键词&gt;</code>——翻页用 push，搜索输入用 replace（防抖后）。</p>
      {visible.length === 0
        ? <p>媒体库还是空的。用 ingest_media 入库一个素材（URL 或文件引用），或先 upload_ticket 取一张上传票券。</p>
        : (
          <ul>
            {visible.map((asset) => (
              <li key={asset.id}>
                <strong>{asset.name}</strong> · {asset.type} · {asset.status}
                {asset.processingError === undefined ? '' : ` · 处理失败：${asset.processingError}`}
                {' · '}{asset.fileSize} 字节
              </li>
            ))}
          </ul>
        )}
      <p>删除是软删（deletedAt），平台侧已发布的内容不受影响。</p>
    </>
  )
}

export const MediaMeta: ComponentPageMeta = {
  name: 'media',
  url: `${URL_PREFIX}/media`,
  description: '媒体页：素材名册、处理中/失败状态、入库与软删；处理失败阻止投递但不阻塞草稿',
  writes: true,
  instructions: '这是媒体页。用 list_media 看名册（含 processing/error 状态），ingest_media 入库，'
    + 'delete_media 软删（已发布内容不受影响），upload_ticket 取一次性上传票券。'
    + '处理中的素材不能投递；UNCONFIRMED 的处理失败先看原因，不要重复入库。',
}
