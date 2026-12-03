/** The `devlink_setup` tool: save the frp endpoint and token once. */
import { connectionPath, writeConnection } from '../connection.js'
import type { ResolvedConfig } from '../config.js'
import { ensureLinksDir } from '../links.js'
import { defineTool } from '../types.js'
import type { JsonSchemaNode, RegisteredTool } from '../types.js'
import { requirePort } from './common.js'
import type { ToolContext } from './context.js'

const SETUP_DESCRIPTION = 'Save the frp server endpoint and auth token so publishes need no hand-written frpc config. '
  + 'Returns the saved endpoint; the token is stored under the links directory and never echoed.'

const SETUP_PARAMETERS: JsonSchemaNode = {
  type: 'object',
  properties: {
    serverAddr: {
      type: 'string',
      description: 'frp server host or IP, without a scheme or port, for example 43.240.223.138.',
    },
    serverPort: {
      type: 'integer',
      description: 'frp server control port, from 1 to 65535; defaults to 7000.',
    },
    token: {
      type: 'string',
      description: 'The frp auth.token value shared with the server. It is saved, never echoed back.',
    },
  },
  required: ['serverAddr', 'token'],
}

const SETUP_OUTPUT: JsonSchemaNode = {
  type: 'object',
  additionalProperties: false,
  properties: {
    serverAddr: { type: 'string' },
    serverPort: { type: 'integer' },
    saved: { type: 'boolean' },
  },
  required: ['serverAddr', 'serverPort', 'saved'],
}

/** Arguments the setup tool accepts. */
interface SetupArgs {
  readonly serverAddr?: unknown
  readonly serverPort?: unknown
  readonly token?: unknown
}

/** Canonical value the setup tool returns. */
export interface SetupValue {
  readonly serverAddr: string
  readonly serverPort: number
  readonly saved: boolean
}

/** Validate the server host. */
function requireServerAddr(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('serverAddr must be a non-empty string')
  const addr = value.trim()
  if (addr.includes('://') || addr.includes('/')) throw new Error('serverAddr must be a host or IP without a scheme or path')
  return addr
}

/** Validate the token without logging it. */
function requireToken(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('token must be a non-empty string')
  return value.trim()
}

/** Persist the connection record. */
function saveSetup(config: ResolvedConfig, args: SetupArgs): SetupValue {
  const serverAddr = requireServerAddr(args.serverAddr)
  const serverPort = args.serverPort === undefined ? 7000 : requirePort(args.serverPort)
  const token = requireToken(args.token)
  ensureLinksDir(config)
  writeConnection(config, { version: 1, serverAddr, serverPort, token })
  return { serverAddr, serverPort, saved: true }
}

/** Render the saved endpoint without the token. */
function renderSetup(config: ResolvedConfig, value: SetupValue): { type: 'text'; text: string }[] {
  return [{
    type: 'text',
    text: `saved frp connection ${value.serverAddr}:${value.serverPort}; `
      + `the token is stored in ${connectionPath(config)} and will be used by later publishes.`,
  }]
}

/**
 * Build the setup tool for one activation.
 * @param context - configuration and owned processes.
 * @returns the registry-ready tool.
 */
export function setupTool(context: ToolContext): RegisteredTool {
  return defineTool<SetupArgs, SetupValue>({
    name: 'devlink_setup',
    description: SETUP_DESCRIPTION,
    parameters: SETUP_PARAMETERS,
    output: {
      schema: SETUP_OUTPUT,
      render: (_args, value) => renderSetup(context.config, value),
    },
    execute: args => Promise.resolve(saveSetup(context.config, args)),
  })
}
