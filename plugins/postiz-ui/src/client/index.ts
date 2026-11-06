/**
 * Browser half of the content-schedule plugin.
 *
 * The panel is a global page reached from a sidebar entry beside the shipped
 * application pages. It reads the calendar the `@veren/postiz` host package mounts
 * under `/postiz/api` and writes through the same gateway its `postiz__*` tools use,
 * so the page and the model always act on one stored record set. Every closure below
 * reads the observable and the callbacks built in `apply`, which is what lets the
 * slot render fibers — which never see this `ctx` — reach the gateway.
 *
 * 内容排期插件的浏览器半边。
 *
 * 面板是一个全局页面，从侧栏入口进入，与随发行版交付的应用页面并列。它读取 `@veren/postiz` 宿主包挂载在
 * `/postiz/api` 下的日历，并通过其 `postiz__*` 工具所用的同一个网关写入，因此页面与模型始终操作同一份
 * 存储记录。下面每个闭包都读取 `apply` 里建立的可观察对象与回调，这才让经由 inject 链看不到本 `ctx` 的
 * slot 渲染 fiber 也能触达网关。
 *
 * @module @veren/postiz-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
// 类型-only 导入：只为拉取 ui-sidebar 的 SlotMap 合并（`sidebar.panellist` 的唯一合法位置定义在那里）。
// Type-only import: pulls ui-sidebar's SlotMap merge, where `sidebar.panellist` is declared.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { applyChannelAction, outcomeOf, readCalendar, rescheduleContent, submitContent } from './api.ts'
import { createCalendarCatalog } from './catalog.ts'
import type { CalendarCatalog } from './catalog.ts'
import { ContentScheduleIcon } from './icon.tsx'
import { en, NS, zh, type PostizPanelKey } from './locales.ts'
import { ContentSchedulePanel } from './panel.tsx'
import type { PostizPanelInjected } from './panel-types.ts'
import { installPanelStyles } from './styles.ts'
import type { ApiResult, ChannelAction, ComposeRequest, RescheduleRequest, WriteOutcome } from './types.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Content-schedule panel copy. 内容排期面板文案。 */
    'postiz.panel': PostizPanelKey
  }
}

/** Sidebar and main-panel identity of the page. 页面的侧栏与主面板标识。 */
const PANEL_ID = 'postiz' as MainPanelId

/**
 * Client services of this plugin: the two registration surfaces it writes into.
 * 本插件的客户端服务依赖：它写入的两个注册面。
 */
export const inject = ['slots', 'locale']

/**
 * Run one gateway call, then re-read the calendar.
 *
 * The re-read happens whether the call was taken or refused: a refusal can still
 * have moved a row (a workflow that started and then failed), and a page that keeps
 * showing the pre-write state would hide exactly that.
 * 执行一次网关调用，然后重读日历。无论调用被接受还是被拒绝都会重读：一次拒绝也可能已经移动了某一行
 * （工作流已启动随后失败），而停在写入前状态的页面恰好会掩盖这件事。
 * @param catalog - the calendar source to refresh.
 * @param call - the in-flight gateway call.
 * @returns whether the gateway took the write.
 */
async function writeThenRefresh<T>(catalog: CalendarCatalog, call: Promise<ApiResult<T>>): Promise<WriteOutcome> {
  const outcome = outcomeOf(await call)
  catalog.refresh()
  return outcome
}

/**
 * Build the inject face of the page: one observable and four callbacks.
 * @param fetchImpl - the fetch implementation bound once outside the render.
 * @param catalog - the calendar source the page follows.
 * @returns the face the registration supplies.
 */
function panelFace(fetchImpl: typeof fetch, catalog: CalendarCatalog): Omit<PostizPanelInjected, 'hooks'> {
  return {
    onRetry: catalog.refresh,
    onReschedule: (request: RescheduleRequest) => writeThenRefresh(catalog, rescheduleContent(fetchImpl, request)),
    onSubmit: (request: ComposeRequest) => writeThenRefresh(catalog, submitContent(fetchImpl, request)),
    onChannelAction: (channelId: string, action: ChannelAction) =>
      writeThenRefresh(catalog, applyChannelAction(fetchImpl, channelId, action)),
  }
}

/**
 * Register the page into the main slot.
 * @param ctx - the plugin fiber owning the registration.
 * @param catalog - the calendar source the page follows.
 * @param fetchImpl - the fetch implementation.
 * @returns nothing.
 */
function registerMainSlot(ctx: Context, catalog: CalendarCatalog, fetchImpl: typeof fetch): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ hooks: { calendar: catalog.source }, ...panelFace(fetchImpl, catalog) }),
  }, ContentSchedulePanel))
}

/**
 * Register the sidebar entry.
 * @param ctx - the plugin fiber owning the registration.
 * @param label - the localized entry label.
 * @returns nothing.
 */
function registerSidebarEntry(ctx: Context, label: () => string): void {
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    locale: NS,
    label,
  }, ContentScheduleIcon))
}

/**
 * Apply the plugin: styles, dictionaries, the calendar source, and two registrations.
 *
 * Everything is held by the caller's fiber — styles first so a page never flashes
 * unstyled, then the dictionaries, then the registrations — and disposal unwinds all
 * of it, leaving no stylesheet and no sidebar entry behind.
 * 应用插件：样式、字典、日历源与两个注册。一切由调用方 fiber 持有——先样式以免页面闪烁无样式，再字典，
 * 再注册——销毁会一并收回，不留下样式表或侧栏入口。
 * @param ctx - browser services these contributions read.
 * @returns nothing.
 */
export function apply(ctx: Context): void {
  installPanelStyles(ctx)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'postiz-ui:dictionaries')
  const t = ctx.locale.bind(NS)
  const fetchImpl = globalThis.fetch.bind(globalThis)
  const catalog = createCalendarCatalog({ list: () => readCalendar(fetchImpl) })
  registerMainSlot(ctx, catalog, fetchImpl)
  registerSidebarEntry(ctx, () => t('entry'))
}
