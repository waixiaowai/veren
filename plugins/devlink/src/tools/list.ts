/** The `devlink_list` tool: describe every link recorded on this machine. */
import { readFileSync } from 'node:fs'
import type { ResolvedConfig } from '../config.js'
import { isAlive, listLinkNames, modifiedAt, pathsOf, readPid } from '../links.js'
import { defineTool } from '../types.js'
import type { ContentBlock, JsonSchemaNode, RegisteredTool } from '../types.js'
import { urlsOf } from './common.js'
import type { ToolContext } from './context.js'

const LIST_DESCRIPTION = 'List the links recorded on this machine. Returns each link\'s name, local port, URLs, '
  + 'frpc process id, whether that process is still running, and when the link was created.'

const LIST_OUTPUT: JsonSchemaNode = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string' },
      port: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
      url: { type: 'string' },
      httpsUrl: { type: 'string' },
      pid: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
      running: { type: 'boolean' },
      startedAt: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    },
    required: ['name', 'port', 'url', 'httpsUrl', 'pid', 'running', 'startedAt'],
  },
}

/** One link as listed. */
export interface ListValue {
  readonly name: string
  readonly port: number | null
  readonly url: string
  readonly httpsUrl: string
  readonly pid: number | null
  readonly running: boolean
  readonly startedAt: string | null
}

/** No arguments: the list tool takes none. */
type ListArgs = Record<string, never>

/** Read `localPort` back from a link config, or null. */
function readPort(tomlPath: string): number | null {
  try {
    const match = /^\s*localPort\s*=\s*(\d+)/m.exec(readFileSync(tomlPath, 'utf8'))
    return match === null ? null : Number(match[1])
  } catch {
    return null
  }
}

/** Describe one recorded link, checking the process rather than trusting the pid file. */
function describeLink(config: ResolvedConfig, name: string): ListValue {
  const paths = pathsOf(config, name)
  const recorded = readPid(paths.pid)
  const running = recorded !== null && isAlive(recorded)
  const urls = urlsOf(config, name)
  return {
    name,
    port: readPort(paths.toml),
    url: urls.url,
    httpsUrl: urls.httpsUrl,
    pid: running ? recorded : null,
    running,
    startedAt: modifiedAt(paths.toml),
  }
}

/** Render one row of the list. */
function renderRow(link: ListValue): string {
  const status = link.running ? `running (pid ${link.pid})` : 'stopped'
  return `${link.name}  ${link.httpsUrl}  port ${link.port ?? '?'}  ${status}  ${link.startedAt ?? ''}`.trim()
}

/** Render the whole list. */
function renderList(_args: ListArgs, value: ListValue[]): ContentBlock[] {
  return [{ type: 'text', text: value.length === 0 ? 'No links.' : value.map(renderRow).join('\n') }]
}

/** List every recorded link. */
function listLinks(context: ToolContext): ListValue[] {
  return listLinkNames(context.config).map(name => describeLink(context.config, name))
}

/**
 * Build the list tool for one activation.
 * @param context - configuration and owned processes.
 * @returns the registry-ready tool.
 */
export function listTool(context: ToolContext): RegisteredTool {
  return defineTool<ListArgs, ListValue[]>({
    name: 'devlink_list',
    description: LIST_DESCRIPTION,
    parameters: { type: 'object', properties: {} },
    output: { schema: LIST_OUTPUT, render: renderList },
    execute: (_args, _exec) => Promise.resolve(listLinks(context)),
  })
}
