/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 日历页（首页 home / entry）：内容组四态一览 + 跨应用入口指引。
 * 工具矩阵（§3.10.1 行）：盘点（list_posts/list_channels/post_detail/suggest_slot）
 * 与写（submit_post/reschedule_post/delete_post）同页挂载——写工具过用户的
 * 显式点名；本页不设无人值守写。
 * The calendar page (the home archetype): the content groups' four-state
 * overview. The tool matrix rows: inventory (list/list/detail/slot) and
 * writes (submit/reschedule/delete) mount on the same page — writes pass the
 * user's explicit naming; this page plans no unattended writes.
 * @module @veren/postiz/page-calendar
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { PostRowLite, PublishingStorageLite } from './pages.ts'
import { followupText, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'

/** 本页工具（矩阵的行）：盘点 + 写 + 导航 / this page's matrix rows: reads + writes + navigation */
function registerPageTools(agent: Agent): void {
  for (const localName of ['list_posts', 'list_channels', 'post_detail', 'suggest_slot', 'submit_post', 'reschedule_post', 'delete_post']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：发布库真身随消息送达；失败只降级 / the first-screen lifecycle: the store's real body as a message; failures degrade */
async function calendarFirstScreen(agent: Agent, store: PublishingStorageLite): Promise<() => Promise<void>> {
  try {
    const rows = store.posts().filter((row) => row.parentPostId === undefined)
    followupText(agent, calendarText(rows))
  } catch (error: unknown) {
    followupText(agent, '[postiz] 发布库读取失败：' + ee(error)
      + ' —— 页面正文仍可读；稍后用 list_posts 再取。/ the store read failed; retry with list_posts.')
  }
  return async () => undefined
}

/** 错误文本化 / text-izes an error */
function ee(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 四态计数行 / the four-state count line */
function stateCountsOf(rows: readonly PostRowLite[]): string[] {
  const states: readonly string[] = ['DRAFT', 'QUEUE', 'PUBLISHED', 'ERROR']
  return states
    .map((state) => ({ state, count: rows.filter((row) => row.state === state).length }))
    .filter((entry) => entry.count > 0)
    .map((entry) => `${entry.state} ${entry.count}`)
}

/** 发布库真身文本 / the store's real body text */
function calendarText(rows: readonly PostRowLite[]): string {
  const counts = stateCountsOf(rows).join(' · ') || '（空）'
  const lines = [...rows].sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc)).map((row) =>
    `- ${row.id}（${row.groupId}）${row.providerIdentifier} · ${row.state} · ${row.publishAtUtc}`
      + `${row.releaseUrl !== undefined ? ` · ${row.releaseUrl}` : ''}${row.error !== undefined ? ` · 失败原因 ${row.error}` : ''}`,
  )
  return ['[postiz] 发布库真身（打开时刻）/ the publishing store\'s real body (at open time)', `四态 ${counts}`, ...lines].join('\n')
}

/** 日历页组件体（一次性渲染，四态如实呈现）/ the calendar page's body (one-shot render; the four states render honestly) */
export const CalendarPage: PageFC = (_props, agent) => {
  registerPageTools(agent)
  const runtime = requireRuntime()
  agent.ctx.effect(() => calendarFirstScreen(agent, runtime.store), 'postiz:calendar-first-screen')
  const rows = snapshotRows(runtime.store)
  return (
    <>
      <h1>内容排期发布 · 日历</h1>
      {rows === undefined
        ? <p>发布库读取失败：正文暂时没有数据。用 list_posts 重试，或稍后刷新本页。</p>
        : rows.length === 0
          ? <p>还没有内容。用 submit_post 提交第一份内容（intent=schedule 需要 publishAt，UTC）；或先 list_channels 确认渠道可用。</p>
          : (
            <>
              <p>四态：{stateCountsOf(rows).join(' · ') || '（空）'}</p>
              <ul>
                {[...rows].sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc)).map((row) => (
                  <li key={row.id}>
                    <strong>{row.state}</strong> · {row.providerIdentifier} · {row.publishAtUtc}
                    {row.releaseUrl === undefined ? '' : ` · ${row.releaseUrl}`}
                    {row.error === undefined ? '' : ` · 失败原因 ${row.error}`}
                    {' · '}{row.content.slice(0, 40)}
                  </li>
                ))}
              </ul>
            </>
          )}
      <blockquote>写动作（submit/reschedule/delete）需要本回合用户点名；结果未确认时先到平台核对，再决定是否重发。</blockquote>
    </>
  )
}

/** 读首屏快照；读失败返回 undefined（正文降级而不是白屏）/
 * reads the open-time snapshot; a failed read answers undefined (the body degrades instead of going blank) */
function snapshotRows(store: PublishingStorageLite): readonly PostRowLite[] | undefined {
  try {
    return store.posts().filter((row) => row.parentPostId === undefined)
  } catch {
    return undefined
  }
}

export const CalendarMeta: ComponentPageMeta = {
  name: 'calendar',
  url: `${URL_PREFIX}/calendar`,
  description: '内容排期发布日历页：内容组四态一览，提交/改期/删除内容，读渠道目录与单条详情',
  writes: true,
  unattended: {
    serves: '日历视图与提交/改期（写工具一律在本回合同意后执行）',
    level: 'L1',
    evidence: '工具返回的规范值 + 发布库行状态（list_posts 可机查）',
    escape: '做不完如实告之：失败内容有 error 原因，改期/重试可恢复；不悬置',
  },
  instructions: '这是内容排期发布的首页（日历）。先 list_posts/list_channels 盘点，再做写动作（submit_post/reschedule_post/delete_post）；'
    + '写工具的合法触发：本回合有用户消息点名了这件事。提交失败会带逐渠道拒绝原因，如实转述并把修正入口给作者。'
    + '首屏消息随后送达发布库真身，以它和工具返回为准。',
}
