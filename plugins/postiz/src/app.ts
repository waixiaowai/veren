/**
 * 应用定义：postiz 作为 Veren 应用（目录身份 + 页面清单 + 工具前缀）。
 * id/page key 的 brand 用注册表类型面的一次显式标注（task-workbench 同法），
 * 不造第二份别名层。
 * The application definition: postiz as a Veren app (catalog identity, page
 * list, tool prefix). The id/page-key brands take one explicit annotation from
 * the registry's own type face (the task-workbench way); no shadow alias layer.
 * @module @veren/postiz/app
 */
import type { AppCapability, AppId, ApplicationDefinition, PageKey } from '@veren/app-registry'

/** 应用 id（唯一权威；页面/URL/任务 kind/工具前缀都从这里推导）/
 * the app id (the single authority; pages/urls/task kinds/tool prefixes derive from it) */
export const APP_ID = 'postiz' as AppId

/** 应用内页面键 / the app-internal page keys */
export const PAGE_CALENDAR = 'calendar' as PageKey
export const PAGE_POST = 'post' as PageKey

/** 工具前缀 / the tool prefix */
export const TOOL_PREFIX = 'postiz'

/** 应用定义（entry 是应用内页面键，不是 URL）/ the application definition (entry is a page key, not a url) */
export const APP_DEFINITION: ApplicationDefinition = {
  id: APP_ID,
  name: '内容排期发布',
  description: '跨渠道内容排期与发布工作台：写一份内容，选渠道，到点自动投递并回收回执与失败原因',
  entry: PAGE_CALENDAR,
  instructions: '内容排期发布负责"写、排、发、收回执"：日历页给出内容组全貌与四态，详情页处理单个内容项的改期/删除/失败处置。'
    + '所有操作通过本应用挂载的 postiz__* 工具完成。',
  toolPrefix: TOOL_PREFIX,
  requires: ['tasks:send' as AppCapability],
}
