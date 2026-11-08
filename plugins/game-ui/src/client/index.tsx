/**
 * Browser half of the game panel: install the stylesheet, register the locale
 * dictionaries, and put the panel plus its sidebar entry into the shell slots.
 *
 * The main-slot occupant is only a shell; it declares the panel's own
 * `game.panel` child slot with `session-maybe` scope, and the session-bound body
 * registers there. That keeps the root panel renderable with no Session selected
 * while giving the real UI the framework's standard `sessionId` prop.
 *
 * 游戏面板的浏览器半边：安装样式、注册本地化词典，并把面板与侧栏入口放进宿主插槽。
 *
 * 主插槽占位只是一个壳；它声明面板自己的 `game.panel` 子插槽（`session-maybe` 作用域），会话绑定的主体
 * 注册在那里。这样根面板在未选中会话时仍可渲染，同时真实 UI 拿到框架的标准 `sessionId` prop。
 *
 * @module @veren/game-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { GamePanel, GamePanelOccurrence } from './panel.tsx'
import { NS, dictionaries, type GameKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Game panel copy. 游戏面板文案。 */
    game: GameKey
  }

  interface SlotMap {
    /**
     * The game panel body inside the selected main panel. `session-maybe` because
     * the panel must render its "open a conversation" state before any Session is
     * bound; the registrant reads the standard `sessionId` prop.
     *
     * 选中主面板内的游戏面板主体。作用域为 `session-maybe`，因为面板在任何会话绑定之前就要渲染
     * 「请先打开会话」状态；注册方读取标准 `sessionId` prop。
     */
    'game.panel': { kind: 'single'; scope: 'session-maybe' }
  }
}

/** The main-slot panel key. 主插槽面板键。 */
const PANEL_ID = 'game' as MainPanelId

/** The client-side service dependencies. 客户端服务依赖。 */
export const inject = ['slots', 'locale']

/**
 * Install the panel stylesheet once, replacing a previous activation's copy.
 * @param ctx - the plugin context, whose effect owns the element.
 */
function installStyles(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-game-panel', '')
    style.textContent = __GAME_CSS__
    document.head.append(style)
    return () => { style.remove() }
  }, 'game-ui:styles')
}

/** The sidebar icon: a small die-like game mark. 侧栏图标：一个骰子状的游戏标记。 */
function GamePanelIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2.4" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="6" cy="6" r="1" fill="currentColor" />
      <circle cx="10" cy="10" r="1" fill="currentColor" />
      <circle cx="8" cy="8" r="1" fill="currentColor" />
    </svg>
  )
}

/**
 * Register the main panel shell, its Session-optional body and the sidebar entry.
 *
 * The two registrations live in one injection so the child declaration (first
 * yield) exists before its occupant registers (second yield); the sidebar entry
 * is an independent injection, like every other contribution into ui-sidebar.
 *
 * 注册主面板壳、其会话可选主体与侧栏入口。
 *
 * 两次注册放在同一次注入里，使子插槽声明（第一次 yield）在占位注册（第二次 yield）之前就存在；侧栏入口是
 * 独立注入，与向 ui-sidebar 的其它贡献一致。
 * @param ctx - the plugin context.
 */
function registerSlots(ctx: Context): void {
  ctx.slots.inject('main', function* () {
    yield ctx.slots.register({
      name: 'main', key: PANEL_ID, locale: NS,
      children: { 'game.panel': { kind: 'single', scope: 'session-maybe' } },
    }, GamePanel)
    yield ctx.slots.register({
      name: 'game.panel', locale: NS,
    }, GamePanelOccurrence)
  })
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 25, locale: NS,
    label: () => ctx.locale.bind(NS)('panel'),
  }, GamePanelIcon))
}

/**
 * Apply the browser half.
 * @param ctx - browser services this contribution reads.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'game-ui:dictionaries')
  installStyles(ctx)
  registerSlots(ctx)
}
