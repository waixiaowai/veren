/** Shared state handed to every tool factory. */
import type { ChildProcess } from 'node:child_process'
import type { ResolvedConfig } from '../config.js'

/** One activation's configuration and the frpc processes it owns. */
export interface ToolContext {
  readonly config: ResolvedConfig
  readonly children: Map<string, ChildProcess>
}
