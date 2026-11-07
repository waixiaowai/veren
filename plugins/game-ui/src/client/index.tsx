/**
 * Browser half of the game panel: install the stylesheet, register the locale
 * dictionaries, and put the panel plus its sidebar entry into the shell slots.
 *
 * 游戏面板的浏览器半边：安装样式、注册本地化词典，并把面板与侧栏入口放进宿主插槽。
 *
 * @module @veren/game-ui/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { GamePanel } from './panel.tsx'
import { NS, dictionaries, type GameKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Game panel copy. 游戏面板文案。 */
    game: GameKey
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
 * Register the main panel and its sidebar entry.
 * @param ctx - the plugin context.
 */
function registerSlots(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PANEL_ID, locale: NS,
  }, GamePanel))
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
