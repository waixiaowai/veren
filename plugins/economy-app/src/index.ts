/**
 * @veren/economy-app 插件入口：把经济服务注册成一个 Veren 应用（定义 → 十页），
 * 并在同一个 effect 里绑定页面运行时；卸载按 页面 → 定义 逆序清理。
 *
 * 依赖全部显式声明（硬 inject）：apps / pageRegistry / economy——本插件就是
 * 应用层，缺任何一个都不激活，绝不运行期探测。
 *
 * @veren/economy-app plugin entry: registers the economy service as one Veren
 * application (definition → ten pages) and binds the page runtime inside the
 * same effect; disposal unwinds pages → definition in reverse.
 *
 * Every dependency is a declared hard inject: apps / pageRegistry / economy —
 * this plugin IS the application layer and stays inactive without any of them,
 * never probing at runtime.
 * @module @veren/economy-app
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
// 仅类型导入：声明合并把 ctx.apps / ctx.pageRegistry / ctx.economy 拉进本文件
// Type-only: the declaration merges bring ctx.apps / ctx.pageRegistry / ctx.economy in
import type {} from '@veren/app-registry'
import type {} from '@veren/page-registry'
import type {} from '@veren/economy'
import { hostOf, registerEconomyApp } from './app-host.ts'
import { createRuntime } from './economy-face.ts'
import { bindRuntime } from './runtime.ts'

export const name = 'veren-economy-app'

/** 插件配置（最小面：只有首屏读取上限）/ the plugin configuration (minimal: only the read cap) */
export interface Config {
  /** 首屏列表读取上限（缺省 50，最大语义由服务侧 limit 承担）/ the first-screen list read cap (default 50) */
  readLimit: number
}

/** 配置 schema：首屏读取上限 / the configuration schema: the first-screen read cap */
export const Config: z<Config> = z.object({
  readLimit: z.number().default(50).description(
    '首屏列表读取上限（正整数；缺省 50）。/ the first-screen list read cap (positive integer; default 50).',
  ),
})

/** 三个服务依赖全部显式声明：本插件是应用层，缺任一不激活 / the three declared hard injects */
export const inject = ['apps', 'pageRegistry', 'economy']
export const provide = []

/**
 * 装配：单个 effect 内完成"定义 → 十页"注册（失败逆序回滚）并绑定页面运行时；
 * 销毁时解绑运行时并逆序撤销注册。
 * Assembly: inside one effect, register "definition → ten pages" (reverse
 * rollback on failure) and bind the page runtime; disposal unbinds the runtime
 * and unwinds the registrations in reverse.
 * @param ctx - the plugin context.
 * @param config - the resolved plugin configuration.
 */
export const apply = (ctx: Context, config: Config): void => {
  ctx.effect(() => {
    const runtime = createRuntime(ctx, config.readLimit)
    // 注册阶段本身不读运行时；失败时 registerEconomyApp 已自行逆序回滚。
    // / registration reads no runtime; on failure registerEconomyApp has already rolled itself back.
    const dispose = registerEconomyApp(hostOf(ctx))
    const previous = bindRuntime(runtime)
    return () => {
      dispose()
      bindRuntime(previous)
    }
  }, 'economy-app:app')
}
