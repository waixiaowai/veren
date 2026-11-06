/**
 * Node half of the economy panel.
 *
 * The panel is browser-only: it reads the `/economy/api` routes the Host economy
 * service already mounts. This half registers nothing, and exists because a
 * Client plugin still needs a Loader row whose package declares `dsh.client` — the
 * Web application discovers the browser half by scanning active Loader entries,
 * and a row whose node half cannot be imported never becomes one.
 *
 * 经济面板的 Node 半边。
 *
 * 面板只存在于浏览器：它读取宿主经济服务已经挂载的 `/economy/api` 路由。这半边不注册任何东西，
 * 它存在的理由是：客户端插件仍然需要一个 Loader 行，而该行的包要声明 `dsh.client`——Web 应用
 * 通过扫描活跃 Loader 行来发现浏览器半边，Node 半边无法导入的行永远不会成为活跃条目。
 *
 * @module @veren/economy-ui
 */

/** Contribute nothing on the Node side. 在 Node 侧不贡献任何东西。 */
export function apply(): void {}
