/**
 * Node half of the content-schedule panel.
 *
 * The panel is browser-only: it reads and writes the gateway the separately
 * installed `@veren/postiz` Host package mounts under `/postiz/api`, so this half
 * registers nothing. It exists because a Client plugin still needs a Loader row
 * whose package declares `dsh.client` — the Web application discovers the browser
 * half by scanning the active Loader entries' manifests
 * (`@deepseek-ai/dsh-client-modules`), and a row whose node half cannot be
 * imported never becomes an active entry.
 *
 * 内容排期面板的 Node 半边。面板只存在于浏览器：它读写由**单独安装**的
 * `@veren/postiz` 宿主包挂载在 `/postiz/api` 下的网关，因此这半边不注册任何东西。
 * 它存在的理由是：客户端插件仍然需要一个 Loader 行，而该行的包要声明 `dsh.client` ——
 * Web 应用通过扫描活跃 Loader 行的清单来发现浏览器半边
 * （`@deepseek-ai/dsh-client-modules`），而 Node 半边无法导入的行永远不会成为活跃条目。
 *
 * @module @veren/postiz-ui
 */

/**
 * Contribute nothing on the Node side.
 *
 * The browser half is the whole plugin; keeping this empty is what lets the panel
 * be installed, disabled, or removed independently of the Host package that owns
 * the gateway.
 *
 * @returns nothing.
 */
export function apply(): void {}
