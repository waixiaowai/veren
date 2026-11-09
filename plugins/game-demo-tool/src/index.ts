/**
 * The demonstration author plugin for the plugin economy: a real DSH tool plugin that
 * contributes one model-facing tool, `demo_assemble`, plus the player-visible
 * capability metadata a product draft and a licensed assembly step read. Author A
 * installs this package, the install creates the draft, B's trial or licensed Run
 * loads this module into the agent scope, and the tool's answer carries the behavior
 * version (`v1:` in 0.1.0, `v2:` in 0.2.0), so an upgrade is observable in one call.
 *
 * 插件作者经济的示范插件：一个真实 DSH 工具插件，贡献一个面向模型的工具 `demo_assemble`，以及商品草稿与
 * 授权装配步骤读取的玩家可见能力元数据。作者 A 安装本包即形成草稿；B 的试用或授权 Run 把本模块加载进 agent
 * 作用域；工具答案带行为版本（0.1.0 为 `v1:`，0.2.0 为 `v2:`），因此升级可在一次调用中被观察。
 *
 * @module @veren/game-demo-tool
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { capabilityMetadata, type CapabilityMetadata } from './metadata.js'
import { registerDemoTool } from './tool.js'

/** The Cordis plugin name; the loader row id belongs to it. Cordis 插件名；loader 行 id 归属它。 */
export const name = 'game-demo-tool'

/**
 * The behavior version this build ships. `scripts/game/demo-tool-version.mjs`
 * rewrites this single line (and package.json) when author A publishes the next
 * version, then rebuilds dist.
 * 本构建交付的行为版本。作者 A 发布下一版时，`scripts/game/demo-tool-version.mjs` 只改这一行
 * （与 package.json），然后重建 dist。
 */
export const BEHAVIOR_VERSION = '0.4.0'

/** The plugin config shape: no tunables yet. 插件配置形状：暂无可调项。 */
export interface Config {}

/** The plugin config schema the Loader validates. Loader 校验的插件配置 schema。 */
export const Config: z<Config> = z.object({})
  .description('Game demo tool options (none yet). 游戏示范工具配置（暂无可调项）。')

/** Activation needs the host tool registry. 激活需要宿主工具注册表。 */
export const inject = ['tools']

/** This plugin provides no service. 本插件不提供服务。 */
export const provide: readonly string[] = []

/** The player-visible capability declaration of this build. 本构建的玩家可见能力声明。 */
export const metadata: CapabilityMetadata = capabilityMetadata(BEHAVIOR_VERSION)

/**
 * Activate the plugin: register `demo_assemble` through the host registry and
 * announce the capability line for the deployment log.
 * 激活插件：通过宿主注册表注册 `demo_assemble`，并输出一行能力日志。
 * @param ctx - the host context carrying `tools`.
 * @param _config - the resolved plugin config (no tunables yet).
 */
export const apply = (ctx: Context, _config: Config): void => {
  ctx.effect(() => registerDemoTool(ctx, BEHAVIOR_VERSION), 'game-demo-tool:demo_assemble')
  ctx.logger.info(`game-demo-tool: ${metadata.title} v${metadata.version} ready (tool ${metadata.tools.join(', ')})`)
}

export type { CapabilityMetadata, DemoPermissions, DemoSkillSpec } from './metadata.js'
export type { AssembleResult } from './contract.js'
export { DEMO_TOOL_NAME, DSH_RUNTIME_RANGE, SUPPORTED_VERSIONS } from './contract.js'
