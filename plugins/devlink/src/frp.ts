/** The frpc side: endpoint resolution, TOML rendering, and process termination. */
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { ResolvedConfig } from './config.js'
import { readConnection } from './connection.js'
import { isAlive } from './links.js'

/** Server endpoint and token used for every link. */
export interface Auth {
  readonly token: string
  readonly serverAddr: string
  readonly serverPort: number
}

const FALLBACK_ADDR = '43.240.223.138'
const FALLBACK_PORT = 7000

/**
 * Resolve one quoted field from a frpc config.
 * @param text - the config text.
 * @param key - the field key, already regex-escaped.
 * @returns the quoted value, if present.
 */
export function readBaseField(text: string, key: string): string | undefined {
  const match = new RegExp(`^\\s*${key}\\s*=\\s*"([^"]+)"`, 'm').exec(text)
  return match?.[1]
}

/** Optional values found in the base frpc config. */
interface BaseFields {
  readonly token?: string
  readonly serverAddr?: string
  readonly serverPort?: number
}

/** Read the base config when it exists; a missing file is not an error. */
function readBaseFields(config: ResolvedConfig): BaseFields | undefined {
  let text: string
  try {
    text = readFileSync(config.baseConfigPath, 'utf8')
  } catch {
    return undefined
  }
  const token = readBaseField(text, 'auth\\.token')
  const serverAddr = readBaseField(text, 'serverAddr')
  const portMatch = /^\s*serverPort\s*=\s*(\d+)/m.exec(text)
  return {
    ...token === undefined || token === '' ? {} : { token },
    ...serverAddr === undefined ? {} : { serverAddr },
    ...portMatch === null ? {} : { serverPort: Number(portMatch[1]) },
  }
}

/** Read a token from a dedicated file, wrapping errors. */
function readTokenFile(path: string): string {
  let token: string
  try {
    token = readFileSync(path, 'utf8').trim()
  } catch (error) {
    throw new Error(`cannot read authTokenFile ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (token === '') throw new Error(`authTokenFile ${path} is empty`)
  return token
}

/**
 * Resolve the server endpoint and token. Explicit configuration wins, then the
 * one-time setup record, then the existing base client config; a missing token
 * names both remedies.
 * @param config - resolved plugin configuration.
 * @returns the endpoint and token copied into every link config.
 */
export function readAuth(config: ResolvedConfig): Auth {
  const base = readBaseFields(config)
  const connection = readConnection(config)
  const serverAddr = config.serverAddr ?? connection?.serverAddr ?? base?.serverAddr ?? FALLBACK_ADDR
  const serverPort = config.serverPort ?? connection?.serverPort ?? base?.serverPort ?? FALLBACK_PORT
  const token = config.authTokenFile === undefined
    ? connection?.token ?? base?.token
    : readTokenFile(config.authTokenFile)
  if (token === undefined || token === '') {
    throw new Error('no frp auth token: call devlink_setup to save the server endpoint and token, '
      + 'or set authTokenFile, or keep auth.token in baseConfigPath')
  }
  return { token, serverAddr, serverPort }
}

/** Escape one TOML basic string value. */
export function tomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/** Render the client and logging section of a link config. */
function renderHeader(auth: Auth, logPath: string): string {
  return `serverAddr = "${tomlString(auth.serverAddr)}"
serverPort = ${auth.serverPort}
auth.method = "token"
auth.token = "${tomlString(auth.token)}"
transport.tls.enable = true
loginFailExit = false
transport.heartbeatInterval = 30
transport.heartbeatTimeout = 90
log.to = "${tomlString(logPath)}"
log.level = "info"
log.maxDays = 3`
}

/** Render the proxy section, including the two forwarded-header overrides. */
function renderProxy(name: string, port: number): string {
  return `[[proxies]]
name = "${tomlString(name)}"
type = "http"
localIP = "127.0.0.1"
localPort = ${port}
subdomain = "${tomlString(name)}"
requestHeaders.set.X-Forwarded-Proto = "https"
requestHeaders.set.X-Forwarded-Ssl = "on"`
}

/**
 * Render the link config exactly as the deployment expects: token auth over a
 * TLS control channel plus the two client-side forwarded-header overrides that
 * keep the TLS scheme visible behind frp's plain-text vhost listener.
 * @param auth - token and server endpoint.
 * @param name - validated link name.
 * @param port - local TCP port.
 * @param logPath - frpc log target.
 * @returns the TOML document.
 */
export function buildToml(auth: Auth, name: string, port: number, logPath: string): string {
  return `${renderHeader(auth, logPath)}\n\n${renderProxy(name, port)}\n`
}

/** Start `taskkill` for one process tree and settle when it returns. */
function taskkill(pid: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    const done = (): void => {
      if (!settled) {
        settled = true
        resolve()
      }
    }
    try {
      const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
      child.once('error', done)
      child.once('close', done)
    } catch {
      done()
    }
  })
}

/** Wait until a process disappears, killing it directly if needed. */
async function waitUntilGone(pid: number): Promise<void> {
  for (let attempt = 0; attempt < 25 && isAlive(pid); attempt++) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Already gone or not ours; the liveness check decides.
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
}

/**
 * Kill one process tree and wait for it to disappear.
 * @param pid - process id.
 */
export async function terminate(pid: number): Promise<void> {
  if (!isAlive(pid)) return
  if (process.platform === 'win32') await taskkill(pid)
  await waitUntilGone(pid)
}

/**
 * Kill one process synchronously during plugin unload. Synchronous on purpose:
 * a teardown path cannot await.
 * @param pid - process id.
 */
export function terminateSync(pid: number): void {
  if (!isAlive(pid)) return
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } catch {
      // Fall through to the direct signal below.
    }
  }
  if (!isAlive(pid)) return
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // Nothing else can be done from a synchronous teardown.
  }
}
