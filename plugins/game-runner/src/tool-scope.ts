/**
 * The generic tool-scope primitives of the runner. They install one real plugin module
 * into an agent's own cordis scope, enumerate what that scope really exposes, and uninstall
 * everything in reverse. The licence seam builds on these primitives: a run's surface is
 * exactly its licensed packages, so no capability table lives here.
 *
 * 运行器的通用工具作用域原语：把一个真实插件模块装进 agent 自己的 cordis 作用域、枚举该作用域真正暴露的
 * 工具、并逆序卸载全部内容。license 接缝建立在这些原语之上；这里不再有任何装备能力表，因为一次运行的作用面
 * 就是它已授权的包。
 *
 * @module @veren/game-runner/tool-scope
 */

import type { Context, Plugin } from '@deepseek-ai/cordis'
import { scopeOf as scopeKeyOf } from '@deepseek-ai/dsh-scope'

/** The stable scoping failure codes. 稳定的作用域失败码。 */
export type ToolScopeErrorCode = 'scope-unavailable' | 'install-failed' | 'tool-not-registered'

/** One scoping failure with a stable code and machine-readable fields. 一个带稳定码与机器可读字段的作用域失败。 */
export class ToolScopeError extends Error {
  readonly code: ToolScopeErrorCode
  readonly details: Readonly<Record<string, string>>

  /**
   * @param code - the stable failure code.
   * @param message - the human-readable reason.
   * @param details - the machine-readable fields.
   */
  constructor(code: ToolScopeErrorCode, message: string, details: Readonly<Record<string, string>> = {}) {
    super(message)
    this.name = 'ToolScopeError'
    this.code = code
    this.details = details
  }
}

/** The live agent scope one installation targets. 一次安装的目标 agent 作用域。 */
export interface ToolScopeTarget {
  readonly ctx: Context
  readonly session: { readonly id: string }
}

/** The tools service a target ctx must expose. 目标 ctx 必须暴露的工具服务。 */
interface ToolsFace {
  schemas(scope: object | undefined): readonly { readonly name: string }[]
  restrict(scope: object | undefined, config: { readonly deny?: readonly string[]; readonly allow?: readonly string[] }): () => void
}

/** Read the real tool names this agent scope can see; empty when the scope carries no tool list. 读取该 agent 作用域真正可见的工具名；作用域无工具清单时为空。 */
export function visibleTools(target: ToolScopeTarget): readonly string[] {
  const tools = target.ctx.get('tools') as ToolsFace | undefined
  if (tools === undefined) return []
  try {
    return [...new Set(tools.schemas(scopeKeyOf(target.ctx)).map(schema => schema.name))].sort()
  } catch {
    return []
  }
}

/**
 * Install one plugin module into the agent's own cordis scope and return its disposer.
 * An activation refusal is reported with a stable code so the caller can fail the run
 * loudly instead of pretending the surface exists.
 * 把一个插件模块装进 agent 自己的 cordis 作用域并返回其释放器。激活被拒绝时用稳定码上报，调用方因此可以让运行
 * 大声失败，而不是假装作用面存在。
 * @param target - the live agent scope.
 * @param plugin - the real plugin module.
 * @param packageName - the package this module installs, for the failure details.
 * @param config - the optional plugin config.
 * @returns the disposer that lifts exactly this installation.
 */
export async function installPlugin(
  target: ToolScopeTarget, plugin: Plugin, packageName: string, config?: object,
): Promise<() => void> {
  try {
    const fiber = await target.ctx.plugin(plugin, config) as unknown as { readonly dispose?: () => void } | (() => void)
    return typeof fiber === 'function' ? fiber : () => { fiber.dispose?.() }
  } catch (error: unknown) {
    throw new ToolScopeError('install-failed', `${packageName} could not be activated: ${messageOf(error)}`, { packageName })
  }
}

/** Uninstall every accepted plugin in reverse install order. 按安装逆序卸载每个已接受的插件。 */
export function uninstallPlugins(uninstallers: readonly (() => void)[]): void {
  for (const uninstall of [...uninstallers].reverse()) uninstall()
}

/** Read one failure's message without letting a thrown non-Error escape the diagnosis. 读取一次失败的消息，避免非 Error 值逃出诊断。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
