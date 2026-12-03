/** The `devlink_publish` tool: start one link and wait until its address routes. */
import { readAuth } from '../frp.js'
import { rollback, startLink, waitForReady } from '../link-process.js'
import { isAlive, listLinkNames, normalizeName, pathsOf, readPid } from '../links.js'
import { defineTool } from '../types.js'
import type { JsonSchemaNode, RegisteredTool, ToolExecution } from '../types.js'
import { requirePort, urlsOf } from './common.js'
import type { ToolContext } from './context.js'

const PUBLISH_DESCRIPTION = 'Publish a local HTTP server on a public HTTPS address and wait until that address routes. '
  + 'Returns the assigned name, the public URLs, the local port, and the frpc process id.'

const PUBLISH_PARAMETERS: JsonSchemaNode = {
  type: 'object',
  properties: {
    port: {
      type: 'integer',
      description: 'Local TCP port of the running server to publish, from 1 to 65535.',
    },
    name: {
      type: 'string',
      description: 'Subdomain label for the address: a-z, 0-9 and "-" only, not starting or ending with "-", '
        + 'at most 63 characters. Omit for a random 6-character label.',
    },
  },
  required: ['port'],
}

const PUBLISH_OUTPUT: JsonSchemaNode = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    url: { type: 'string' },
    httpsUrl: { type: 'string' },
    port: { type: 'integer' },
    pid: { type: 'integer' },
  },
  required: ['name', 'url', 'httpsUrl', 'port', 'pid'],
}

/** Arguments the publish tool accepts; validated inside the body. */
interface PublishArgs {
  readonly port?: unknown
  readonly name?: unknown
}

/** Canonical value the publish tool returns. */
export interface PublishValue {
  readonly name: string
  readonly url: string
  readonly httpsUrl: string
  readonly port: number
  readonly pid: number
}

/** Reject a name another live link already holds. */
function assertAvailable(context: ToolContext, name: string): void {
  const tracked = context.children.get(name)
  if (tracked !== undefined && isAlive(tracked.pid ?? -1)) {
    throw new Error(`link "${name}" is already running (pid ${tracked.pid}); stop it first`)
  }
  const recorded = readPid(pathsOf(context.config, name).pid)
  if (recorded !== null && isAlive(recorded)) {
    throw new Error(`link "${name}" is already in use (pid ${recorded}); stop it first`)
  }
}

/** Reject a new name once the configured link count is reached. */
function assertCapacity(context: ToolContext, name: string): void {
  const names = listLinkNames(context.config)
  if (!names.includes(name) && names.length >= context.config.maxLinks) {
    throw new Error(`maxLinks is ${context.config.maxLinks}; stop a link before publishing another`)
  }
}

/** Render one published link as a single line. */
function renderPublish(_args: PublishArgs, value: PublishValue): { type: 'text'; text: string }[] {
  return [{
    type: 'text',
    text: `${value.httpsUrl} -> 127.0.0.1:${value.port} (link "${value.name}", pid ${value.pid})`,
  }]
}

/** Publish one link and wait for readiness, rolling back on any failure. */
async function publish(context: ToolContext, args: PublishArgs, exec: ToolExecution): Promise<PublishValue> {
  const port = requirePort(args.port)
  const name = normalizeName(args.name)
  assertAvailable(context, name)
  assertCapacity(context, name)
  if (exec.signal.aborted) throw new Error('cancelled before publishing')
  const auth = readAuth(context.config)
  const child = await startLink(context.config, context.children, auth, name, port, exec.signal)
  try {
    await waitForReady(context.config, name, child, pathsOf(context.config, name).log, exec.signal)
  } catch (error) {
    await rollback(context.config, context.children, name, child)
    throw error
  }
  const pid = child.pid
  if (pid === undefined) throw new Error('frpc did not report a process id')
  const urls = urlsOf(context.config, name)
  return { name, url: urls.url, httpsUrl: urls.httpsUrl, port, pid }
}

/**
 * Build the publish tool for one activation.
 * @param context - configuration and owned processes.
 * @returns the registry-ready tool.
 */
export function publishTool(context: ToolContext): RegisteredTool {
  return defineTool<PublishArgs, PublishValue>({
    name: 'devlink_publish',
    description: PUBLISH_DESCRIPTION,
    parameters: PUBLISH_PARAMETERS,
    output: { schema: PUBLISH_OUTPUT, render: renderPublish },
    execute: (args, exec) => publish(context, args, exec),
  })
}
