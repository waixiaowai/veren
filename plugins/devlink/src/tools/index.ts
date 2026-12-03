/** Compose the three tools for one activation. */
import type { ChildProcess } from 'node:child_process'
import type { ResolvedConfig } from '../config.js'
import type { RegisteredTool } from '../types.js'
import { listTool } from './list.js'
import { publishTool } from './publish.js'
import { setupTool } from './setup.js'
import { stopTool } from './stop.js'

/**
 * Build every tool bound to this activation's configuration and processes.
 * @param config - resolved plugin configuration.
 * @param children - processes this plugin instance owns.
 * @returns the registry-ready tools.
 */
export function createTools(config: ResolvedConfig, children: Map<string, ChildProcess>): RegisteredTool[] {
  return [
    publishTool({ config, children }),
    listTool({ config, children }),
    stopTool({ config, children }),
    setupTool({ config, children }),
  ]
}
