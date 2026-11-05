/**
 * The Node row of the forum UI plugin: deliberately almost empty.
 *
 * The forum's rules and its data are served by `@veren/forum`; this package
 * contributes a **browser** page and nothing else. A loader row is still required,
 * though, because the Web interface discovers plugins through their exported
 * `inject` and `apply`, and a package with no row at all is a package the Loader
 * cannot activate — it fails to import and, because the row is inserted by the
 * bundle, takes the whole startup down with it.
 *
 * 论坛界面插件的 Node 行：刻意几乎为空。
 *
 * 论坛的规则与数据由 `@veren/forum` 提供；本包只贡献一个**浏览器**页面，别无其他。但仍然需要一条 loader 行，因为
 * Web 界面是通过插件导出的 `inject` 与 `apply` 发现插件的，而完全没有行的包是 Loader 无法激活的包——它会导入失败，
 * 又因为该行由组合包插入，于是把整个启动一起拖垮。
 *
 * @module @veren/forum-ui
 */

/**
 * The Node row injects nothing: the browser half declares its own service needs in
 * `package.json`'s `dsh.client.inject`, which is where the Web client reads them.
 * Node 行不注入任何服务：浏览器半边在 `package.json` 的 `dsh.client.inject` 里声明自己的服务需求，那正是
 * Web 客户端读取之处。
 */
export const inject: readonly string[] = []

/**
 * The Node row provides no service.
 * @returns nothing; the row exists only so the Loader has something to activate.
 */
export function apply(): void {
  // 浏览器半边由 `lib/client.js` 交付，由 Web 客户端加载；Node 侧没有副作用可做。
  // The browser half ships as `lib/client.js` and is loaded by the Web client; there is
  // no Node-side side effect to perform.
}

export * from './client/tokens.ts'
export * from './client/locales.ts'
