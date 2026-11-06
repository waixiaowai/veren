/**
 * Browser half of the agent-person plugin.
 *
 * The page is a global panel reached from a sidebar entry. The entry plugin
 * mounts the `agent-person` Remote namespace itself (this package lives
 * outside the Harness checkout, so `./remote.ts` builds the contribution by
 * hand — the notebook-ui precedent), and an inner panel plugin then injects
 * the freshly mounted namespace, builds one observable over it, and writes
 * through the same endpoints the Host facade exposes.
 *
 * agent-person 插件的浏览器半边。
 *
 * 页面是从侧栏进入的全局面板。入口插件自己挂载 `agent-person` 远端命名空间（本包在
 * Harness 检出仓库之外，因此 `./remote.ts` 手工构造 contribution——notebook-ui 先例），
 * 内层面板插件随后注入刚挂载的命名空间，基于它建立一个可观察对象，并经宿主门面相同的
 * 端点写入。
 *
 * @module @veren/agent-person-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { NS, en, zh, type PersonKey } from './locales.ts'
import { PersonPanel, type PersonPanelInjected, type PersonPanelSnapshot } from './panel.tsx'
import { configuredProfessions, createPersonsSource } from './source.ts'
import { personRemote, type PersonRemoteApi, type PersonRemoteResult } from './remote.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Person panel copy. */
    agentPerson: PersonKey
  }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    /** Person management, mounted by this plugin's `apply`. */
    'agent-person': PersonRemoteApi
  }
}

/** Sidebar and main-panel identity of the page. */
const PANEL_ID = 'agent-person' as MainPanelId

/**
 * Client services of the entry plugin. `remote['agent-person']` must NOT be
 * declared here: this plugin is the namespace's only mounter, so depending on
 * it would make the loader wait for a service that does not exist until apply
 * runs.
 * 入口插件的服务依赖。`remote['agent-person']` 绝不能写在这里：本插件是该命名空间唯一的
 * 挂载者，声明依赖会让 Loader 等待一个 apply 运行前尚不存在的服务。
 */
export const inject = ['slots', 'locale', 'remote']

/** One refreshable observable over the persons roster. 名册之上的一个可刷新可观察对象。 */
interface PersonsSource {
  readonly source: HostObservableOf
  readonly refresh: () => Promise<void>
}

/** The minimal observable face the panel binds. 面板绑定的最小可观察面。 */
interface HostObservableOf {
  getSnapshot: () => PersonPanelSnapshot
  subscribe: (listener: () => void) => () => void
}

/** Unwrap one write result, raising the Host's message on refusal. */
async function unwrap<T>(result: Promise<PersonRemoteResult<T>>): Promise<T> {
  const settled = await result
  if (!settled.ok) throw new Error(settled.error.message)
  return settled.value
}

/** 由挂载的命名空间与源铸出面板注入面。Mint the panel's inject face from the mounted namespace and the source. */
function panelInjected(api: PersonRemoteApi, source: PersonsSource): PersonPanelInjected {
  return {
    hooks: { persons: source.source },
    onCreate: async input => { const view = await unwrap(api.create({ request: input })); await source.refresh(); return view },
    onUpdate: async input => { const view = await unwrap(api.update({ request: input })); await source.refresh(); return view },
    onDepart: async id => { const view = await unwrap(api.depart({ request: { id } })); await source.refresh(); return view },
    onRestore: async id => { const view = await unwrap(api.restore({ request: { id } })); await source.refresh(); return view },
  }
}

/** 注册主面板槽位与侧栏入口。Register the main-panel slot and the sidebar entry. */
function registerPanelSlots(ctx: Context, api: PersonRemoteApi, source: PersonsSource): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: (): PersonPanelInjected => panelInjected(api, source),
  }, PersonPanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 23,
    locale: NS,
    label: () => ctx.locale.bind(NS)('panel'),
  }, PersonPanelIcon))
}

/**
 * The inner panel plugin: it injects the freshly mounted namespace, then
 * registers the page and its sidebar entry from its own fiber.
 */
const PanelPlugin = {
  name: 'agent-person:panel',
  inject: ['remote.agent-person'],
  /** @param ctx - panel-scope context over the mounted namespace. */
  apply(ctx: Context): void {
    const api = ctx.remote['agent-person']
    // 职业来自宿主 preset 注册表（可选增强）：它是可选服务，因此用 `ctx.get` 读——属性
    // 代理在没有 inject 声明时会抛错，严格读则读全局服务表，缺席时返回 undefined。
    // Professions come from the Host's preset registry (an optional enhancement):
    // it is an optional service, so it is read through `ctx.get` — the property
    // proxy throws without an inject declaration, while the strict read consults
    // the global service store and returns undefined when it is absent.
    const presets = ctx.get('remote.agentPresets')
    const configured = presets === undefined
      ? () => Promise.resolve([])
      : () => configuredProfessions(async () => {
        const settled = await presets.list()
        if (!settled.ok) throw new Error(settled.error.message)
        return settled.value
      })
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'agent-person-ui:dictionaries')
    installPanelStyles(ctx)
    registerPanelSlots(ctx, api, createPersonsSource(api, configured))
  },
} as const

/** Marker attribute so a re-activation replaces its own sheet rather than stacking. */
const STYLE_MARKER = 'data-agent-person-panel'

/** The page stylesheets (shared page chrome + roster), inlined by `scripts/bundle.mjs`. */
/** 页面样式表（共用页面外壳 + 名册），由 `scripts/bundle.mjs` 内联。 */
declare const __PERSON_CSS__: string

/**
 * Install the page stylesheet once, replacing any previous activation's copy.
 * @param ctx - the plugin's client context, whose effect owns the element.
 */
function installPanelStyles(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute(STYLE_MARKER, '')
    style.textContent = __PERSON_CSS__
    document.head.append(style)
    return () => { style.remove() }
  }, 'agent-person-ui:styles')
}

/** The sidebar icon: a head-and-shoulders mark, matching the IM person tile. */
function PersonPanelIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="5.6" r="2.6" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.2 13.4c.6-2.2 2.5-3.6 4.8-3.6s4.2 1.4 4.8 3.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Mount the Remote namespace, then start the inner panel plugin that waits on
 * it. Disposal unwinds in reverse: panel first, namespace last.
 * @param ctx - browser services these contributions read.
 * @returns disposer releasing the panel fiber and the mounted namespace.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  try {
    const unmount = await ctx.remote.$mount(personRemote)
    const panel = ctx.plugin(PanelPlugin)
    await panel
    return async () => {
      await panel.dispose()
      await unmount()
    }
  } catch (error: unknown) {
    console.error('agent-person-ui apply failed', error)
    throw error
  }
}
