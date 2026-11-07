/**
 * Browser half of the economy panel.
 *
 * It registers one main-panel slot and its sidebar entry, installs the panel
 * sheet once, and publishes the copy through the locale service. The acting
 * subject lives in this closure and is persisted so a reload keeps the same
 * person — but it is only a draft the user controls: the Host's actor resolver,
 * not this panel, decides what a request is allowed to do.
 *
 * 经济面板的浏览器半边。
 *
 * 它注册一个主面板槽位及其侧栏入口、安装一次面板样式表，并经本地化服务发布文案。执行主体住在这个闭包里
 * 并持久化，因此刷新后仍是同一个人——但它只是用户控制的草稿：决定一个请求被允许做什么的，是宿主的执行者
 * 解析器，而不是这个面板。
 *
 * @module @veren/economy-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { EconomyClient, type IdentityEntry, type Subject } from './api.ts'
import type { GodView } from './types.ts'
import { enCopy, NS, zhCopy, type EconomyKey } from './locales.ts'
import { EconomyPanel, type EconomyInjected } from './panel.tsx'
import { EconomySource } from './source.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Economy panel copy. 经济面板文案。 */
    economy: EconomyKey
  }
}

/** Sidebar and main-panel identity of the panel. 面板的侧栏与主面板标识。 */
const PANEL_ID = 'economy' as MainPanelId

/** The minimal face of the app-page remote this panel uses to open a page session. 面板用来打开页面会话的最小远端面。 */
interface PageOpener {
  open(appId: string, url?: string): Promise<unknown>
}

/** Where the acting subject is remembered across reloads. 执行主体在刷新之间记住的位置。 */
const SUBJECT_KEY = 'veren.economy.subject'

/** The stylesheet inlined by `scripts/bundle.mjs`. 由 `scripts/bundle.mjs` 内联的样式表。 */
declare const __ECONOMY_CSS__: string

/** The services this plugin needs; it registers into layout slots only. 本插件需要的服务。 */
export const inject = ['slots', 'locale'] as const

/**
 * Read the remembered subject, if any.
 * @returns the subject, or `undefined` when none is stored.
 */
function storedSubject(): Subject | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(SUBJECT_KEY)
    if (raw === null || raw === undefined) return undefined
    const parsed = JSON.parse(raw) as Partial<Subject>
    if (typeof parsed.personId !== 'string' || typeof parsed.controllerId !== 'string') return undefined
    return { personId: parsed.personId, controllerId: parsed.controllerId }
  } catch {
    // 存储不可用只是「记不住」：会话内仍可切换主体。
    // Unavailable storage only means "cannot remember": switching still works in the session.
    return undefined
  }
}

/**
 * Persist the acting subject; a failure is not a user-visible error.
 * @param subject - the subject to remember.
 */
function rememberSubject(subject: Subject): void {
  try {
    globalThis.localStorage?.setItem(SUBJECT_KEY, JSON.stringify(subject))
  } catch {
    // 同上：记住与否不影响本次会话的操作。
    // Same as above: remembering does not change what this session can do.
    return
  }
}

/**
 * Install the panel stylesheet once, replacing a previous activation's copy.
 * @param ctx - the plugin context, whose effect owns the element.
 */
function installStyles(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-economy-panel', '')
    style.textContent = __ECONOMY_CSS__
    document.head.append(style)
    return () => { style.remove() }
  }, 'economy-ui:styles')
}

/**
 * Register the main panel and its sidebar entry.
 * @param ctx - the plugin context.
 * @param injected - the panel's inject face.
 */
function registerSlots(ctx: Context, injected: () => EconomyInjected): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PANEL_ID, locale: NS, inject: injected,
  }, EconomyPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS,
    label: () => ctx.locale.bind(NS)('panel'),
  }, EconomyPanelIcon))
}

/** The sidebar icon: a coin-and-ledger mark. 侧栏图标：一枚硬币与账本。 */
function EconomyPanelIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.4" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 5.2v5.6M6.4 6.6h2.2a1.3 1.3 0 0 1 0 2.6H6.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Apply the browser half: build the client, source and slots over one subject holder.
 * @param ctx - browser services this contribution reads.
 * @returns the disposer that leaves with this plugin's fiber.
 */
export function apply(ctx: Context): void {
  const holder: { current: Subject | undefined } = { current: storedSubject() }
  const client = new EconomyClient((input, init) => fetch(input, init), () => holder.current)
  const source = new EconomySource(client, holder.current, holder.current === undefined ? 'god' : 'home')
  const baseActions = source.actions
  const actions = {
    ...baseActions,
    applySubject: async (subject: Subject) => {
      holder.current = subject
      rememberSubject(subject)
      await baseActions.applySubject(subject)
    },
  }
  // 页面会话是可选能力且由另一插件在更晚的 apply 里挂载命名空间：入口在点击时解析，缺席时返回 false，
  // 面板据此显示"此部署没有可用的页面会话"，而不是假装打开。
  // Page sessions are optional and mounted by another plugin's later apply: resolve the namespace
  // at click time; absence answers false and the panel says the deployment has none.
  const openPage = async (url: string): Promise<boolean> => {
    const appHost = ctx.get('remote.appHost') as PageOpener | undefined
    if (appHost === undefined) return false
    await appHost.open('economy', url)
    return true
  }
  ctx.effect(() => ctx.locale.register(NS, { zh: zhCopy, en: enCopy }), 'economy-ui:dictionaries')
  installStyles(ctx)
  registerSlots(ctx, () => ({
    hooks: { economy: source.observable }, actions, openPage,
    loadIdentities: async () => await client.identities<readonly IdentityEntry[]>(),
    loadGodView: async () => await client.operator<GodView>(),
  }))
}
