/**
 * The root-side game panel: the main-slot occupant is a thin shell that declares
 * and renders its own Session-optional child slot. The browser panel needs a host
 * Session to know who it plays as, but the shell itself must stay renderable when
 * none is selected — exactly like the Conversation panel does.
 *
 * 根侧游戏面板：主插槽占位是一个薄壳，声明并渲染自己的「会话可选」子插槽。浏览器面板需要宿主会话来知道
 * 自己扮演谁，但壳本身在没有选中会话时也必须可渲染——与 Conversation 面板的做法完全一致。
 *
 * @module @veren/game-ui/client/panel
 */

import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { GamePanelBody, type GamePanelBodyProps } from './body.tsx'

/**
 * Render the Session-optional game panel child.
 * @param props - the main-slot runtime share and the declared child renderer.
 * @returns the game panel subtree.
 */
export function GamePanel(props: PropsRuntime<'main'> & PropsRenderSlots<'game.panel'>): React.JSX.Element {
  return <>{props.renderSlot('game.panel', {})}</>
}

/**
 * Bind the framework's session-scope props to the plain panel body: the standard
 * `sessionId` prop is the only identity channel, and the locale seat is the only
 * copy channel.
 *
 * 把框架的会话作用域 props 绑定到纯面板主体：标准 `sessionId` prop 是唯一的身份通道，本地化座位是唯一的
 * 文案通道。
 * @param props - the child slot's standard scope props and locale copy.
 * @returns the panel body.
 */
export function GamePanelOccurrence(props: PropsRuntime<'game.panel'> & PropsLocale<'game'>): React.JSX.Element {
  const sessionId: GamePanelBodyProps['sessionId'] = props.sessionId
  return <GamePanelBody sessionId={sessionId} t={props.t} />
}
