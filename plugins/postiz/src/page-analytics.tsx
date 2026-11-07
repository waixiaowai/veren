/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 指标页（analytics 档，`/apps/postiz/analytics`）：按渠道读序列、看环比、切天数。
 * URL 参数 `channel` 与 `range` 是本页的视图状态（pages.md §1 的规则 1/2：切换渠道
 * 或范围时重置下钻，不把服务端数据写进 URL）。
 * The analytics page (the analytics archetype): read a channel's series, its
 * period-over-period change and the day range. `channel` and `range` are this
 * page's view state (pages.md §1 rules 1/2: changing the channel or the range
 * resets the drill-down, and server data never enters the URL).
 * @module @veren/postiz/page-analytics
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, pageLink, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 允许的天数范围（服务端仍会夹取）/ the allowed day ranges (the service still clamps) */
const RANGES = [7, 30, 90] as const

/** 本页工具（矩阵的行）：指标 + 渠道盘点 / this page's matrix rows: metrics + the channel inventory */
function registerPageTools(agent: Agent): void {
  for (const localName of ['channel_analytics', 'list_channels']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：渠道名册随消息送达，指标由工具按需读 / the first screen: the channel roster rides the message; metrics are read on demand */
async function analyticsFirstScreen(agent: Agent): Promise<() => Promise<void>> {
  const store = requireRuntime().store
  const channels = store.channels().filter((row) => row.deletedAt === undefined)
  const names = channels.map((channel) => `${channel.id}（${channel.name} · ${channel.state}）`).join('、') || '（还没有渠道）'
  followupText(agent, ['[postiz] 指标页已打开 / the analytics page is open',
    `可用渠道：${names}`,
    `天数范围：${RANGES.join(' / ')}（URL 参数 range；非法值回落到 7）`,
    '读序列用 channel_analytics（channelId + days）；不支持的渠道返回空序列而不是报发布失败。',
    pageLink('analytics')].join('\n'))
  return async () => undefined
}

/** 指标页组件体 / the analytics page's body */
export const AnalyticsPage: PageFC = (_props, agent) => {
  registerPageTools(agent)
  agent.ctx.effect(() => analyticsFirstScreen(agent), 'postiz:analytics-first-screen')
  const channels = requireRuntime().store.channels().filter((row) => row.deletedAt === undefined)
  return (
    <>
      <h1>内容排期发布 · 指标</h1>
      <p>按渠道读指标序列（每天一个点，缺数据补 0）与环比变化；天数范围 {RANGES.join(' / 90 ')}，默认 7。</p>
      <p>URL 状态：<code>?channel=&lt;渠道 id&gt;&amp;range=7|30|90</code>——切换渠道或范围时下钻重置，刷新后按恢复后的参数重新拉取。</p>
      {channels.length === 0
        ? <p>还没有可用渠道。先到设置页接入或启用一个渠道，再回来读指标。</p>
        : (
          <ul>
            {channels.map((channel) => (
              <li key={channel.id}>{channel.name}（{channel.providerIdentifier} · {channel.state}）——用 channel_analytics 读该渠道的序列</li>
            ))}
          </ul>
        )}
      <p>空序列 = 该渠道不支持指标，或平台暂时取不到数——这是空态，不是发布失败。</p>
    </>
  )
}

export const AnalyticsMeta: ComponentPageMeta = {
  name: 'analytics',
  url: `${URL_PREFIX}/analytics`,
  description: '指标页：按渠道读指标序列与环比，支持 7/30/90 天范围；空序列如实呈现为空态',
  writes: false,
  instructions: '这是指标页。用 channel_analytics 读序列（channelId + days，天数夹取在 1..90）；'
    + '不支持的渠道或取数失败返回空序列，如实说明是"没有数据"而不是发布失败。'
    + '渠道名册用 list_channels 核对；URL 参数 channel/range 是本页视图状态。',
}
