/** Host half of the devlink bundle: three tools over independent frpc links. */
import type { ChildProcess } from 'node:child_process'
import type { ResolvedConfig } from './config.js'
import { Config, resolveConfig } from './config.js'
import { terminateSync } from './frp.js'
import { removeRuntimeFiles } from './links.js'
import { createTools } from './tools/index.js'
import type { Context } from './types.js'

/** Loader-facing plugin name. */
export const name = 'devlink'

/** Host services this plugin consumes. */
export const inject = ['tools']

export { Config }

/** Stop every link this instance started and drop its stale config and pid. */
function shutdownTrackedLinks(config: ResolvedConfig, children: Map<string, ChildProcess>): void {
  for (const [linkName, child] of children) {
    terminateSync(child.pid ?? -1)
    removeRuntimeFiles(config, linkName)
  }
  children.clear()
}

/** Register the exit hook and return the teardown that removes it. */
function registerShutdown(config: ResolvedConfig, children: Map<string, ChildProcess>): () => void {
  const onExit = (): void => shutdownTrackedLinks(config, children)
  process.on('exit', onExit)
  return () => {
    process.off('exit', onExit)
    shutdownTrackedLinks(config, children)
  }
}

/**
 * Register the devlink tools and own the frpc processes they start.
 * @param ctx - the plugin context.
 * @param rawConfig - the row configuration.
 */
export function apply(ctx: Context, rawConfig: unknown): void {
  const config = resolveConfig(rawConfig)
  const children = new Map<string, ChildProcess>()
  for (const tool of createTools(config, children)) {
    ctx.effect(() => ctx.tools.register(tool))
  }
  ctx.effect(() => registerShutdown(config, children))
}
