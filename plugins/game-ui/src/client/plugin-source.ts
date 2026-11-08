/**
 * The one place the panel decides where plugin-economy facts come from. Phase B is
 * live: the character routes are mounted, so this returns the real HTTP gateway.
 * Tests inject their own gateway through the panel body's `createGateway` prop and
 * never depend on this production path.
 *
 * 面板决定插件经济事实来源的唯一位置。Phase B 已生效：角色路由已挂载，因此这里返回真实 HTTP 网关。测试通过
 * 面板主体的 `createGateway` prop 注入自己的网关，绝不依赖这条生产路径。
 *
 * @module @veren/game-ui/client/plugin-source
 */

import type { PluginGateway } from './plugin-gateway.ts'
import { PluginApi } from './plugin-api.ts'

/**
 * Build the plugin-economy gateway for one bound session.
 * @param sessionId - the host session id the panel acts as.
 * @returns the gateway the store and author tabs read.
 */
export function createPluginGateway(sessionId: string): PluginGateway {
  return new PluginApi(sessionId)
}
