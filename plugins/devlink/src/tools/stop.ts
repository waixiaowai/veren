/** The `devlink_stop` tool: stop one link and release its public address. */
import { existsSync } from 'node:fs'
import type { ResolvedConfig } from '../config.js'
import { terminate } from '../frp.js'
import { pathsOf, readPid, removeRuntimeFiles } from '../links.js'
import { defineTool } from '../types.js'
import type { ContentBlock, JsonSchemaNode, RegisteredTool } from '../types.js'
import { requireName } from './common.js'
import type { ToolContext } from './context.js'

const STOP_DESCRIPTION = 'Stop a published link and release its public address. The link log is kept. '
  + 'Returns the link name and whether it stopped.'

const STOP_PARAMETERS: JsonSchemaNode = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'Link name as returned by devlink_publish or devlink_list.',
    },
  },
  required: ['name'],
}

const STOP_OUTPUT: JsonSchemaNode = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    stopped: { type: 'boolean' },
  },
  required: ['name', 'stopped'],
}

/** Arguments the stop tool accepts. */
interface StopArgs {
  readonly name?: unknown
}

/** Canonical value the stop tool returns. */
export interface StopValue {
  readonly name: string
  readonly stopped: boolean
}

/** Stop one link, keeping its log. */
async function stopLink(context: ToolContext, args: StopArgs): Promise<StopValue> {
  const name = requireName(args.name)
  const paths = pathsOf(context.config, name)
  const tracked = context.children.get(name)
  const recorded = readPid(paths.pid)
  if (tracked === undefined && recorded === null && !existsSync(paths.toml)) {
    throw new Error(`no link named "${name}"`)
  }
  const pid = recorded ?? tracked?.pid ?? null
  if (pid !== null) await terminate(pid)
  context.children.delete(name)
  removeRuntimeFiles(context.config, name)
  return { name, stopped: true }
}

/** Render one stopped link, naming the released address. */
function renderStop(config: ResolvedConfig, value: StopValue): ContentBlock[] {
  return [{
    type: 'text',
    text: `https://${value.name}.${config.baseDomain} released; the link "${value.name}" is stopped and `
      + 'its address no longer routes to a local port.',
  }]
}

/**
 * Build the stop tool for one activation.
 * @param context - configuration and owned processes.
 * @returns the registry-ready tool.
 */
export function stopTool(context: ToolContext): RegisteredTool {
  return defineTool<StopArgs, StopValue>({
    name: 'devlink_stop',
    description: STOP_DESCRIPTION,
    parameters: STOP_PARAMETERS,
    output: {
      schema: STOP_OUTPUT,
      render: (_args, value) => renderStop(context.config, value),
    },
    execute: args => stopLink(context, args),
  })
}
