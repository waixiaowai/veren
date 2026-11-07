/**
 * Node half of the game panel.
 *
 * The panel is browser-only: it reads the `/game/character/api` and `/game/api`
 * routes the game services already mount. This half registers nothing and exists
 * because a Client plugin still needs a Loader row whose package declares
 * `dsh.client`; the Web application discovers the browser half by scanning active
 * Loader entries.
 *
 * 游戏面板的 Node 半边。面板只存在于浏览器：它读取游戏服务已挂载的 `/game/character/api`
 * 与 `/game/api` 路由。这半边不注册任何东西，存在的理由只是：客户端插件仍需要一个 Loader 行，
 * 且其包声明 `dsh.client`；Web 应用通过扫描活跃 Loader 行发现浏览器半边。
 *
 * @module @veren/game-ui
 */

/** Contribute nothing on the Node side. 在 Node 侧不贡献任何东西。 */
export function apply(): void {}
