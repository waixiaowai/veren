/** Start a link's frpc process and wait until the public address routes. */
import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import type { ResolvedConfig } from './config.js'
import type { Auth } from './frp.js'
import { buildToml, terminate } from './frp.js'
import { ensureFrpc } from './provision.js'
import { delay, ensureLinksDir, hasRegistered, pathsOf, removeRuntimeFiles } from './links.js'

const PROBE_INTERVAL_MS = 800
const PROBE_TIMEOUT_MS = 5000

/** Write the generated link config, wrapping filesystem failures. */
function writeLinkConfig(config: ResolvedConfig, auth: Auth, name: string, port: number): void {
  const paths = pathsOf(config, name)
  try {
    writeFileSync(paths.toml, buildToml(auth, name, port, paths.log), 'utf8')
  } catch (error) {
    throw new Error(`cannot write ${paths.toml}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Write the pid file, wrapping filesystem failures. */
function writePid(path: string, pid: number): void {
  try {
    writeFileSync(path, String(pid), 'utf8')
  } catch (error) {
    throw new Error(`cannot write ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Spawn frpc and wait for the OS to confirm the process started. */
async function spawnFrpc(executable: string, tomlPath: string): Promise<ChildProcess> {
  let child: ChildProcess
  try {
    child = spawn(executable, ['-c', tomlPath], { stdio: 'ignore', windowsHide: true })
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', () => resolve())
      child.once('error', reject)
    })
  } catch (error) {
    throw new Error(`cannot start ${executable}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return child
}

/** Track a started process so the plugin can stop it on unload. */
function trackChild(children: Map<string, ChildProcess>, name: string, child: ChildProcess): void {
  children.set(name, child)
  child.once('exit', () => {
    if (children.get(name) === child) children.delete(name)
  })
}

/**
 * Resolve a usable frpc (downloading it when needed), write the link config,
 * start its own process, and record the pid. A failure here leaves no config
 * and no process behind.
 * @param config - resolved plugin configuration.
 * @param children - processes this plugin instance owns.
 * @param auth - token and server endpoint.
 * @param name - validated link name.
 * @param port - local TCP port.
 * @param signal - caller cancellation.
 * @returns the started child process.
 */
export async function startLink(
  config: ResolvedConfig,
  children: Map<string, ChildProcess>,
  auth: Auth,
  name: string,
  port: number,
  signal: AbortSignal,
): Promise<ChildProcess> {
  const executable = await ensureFrpc(config, signal)
  ensureLinksDir(config)
  writeLinkConfig(config, auth, name, port)
  let child: ChildProcess
  try {
    child = await spawnFrpc(executable, pathsOf(config, name).toml)
  } catch (error) {
    removeRuntimeFiles(config, name)
    throw error
  }
  const pid = child.pid
  if (pid === undefined) {
    removeRuntimeFiles(config, name)
    throw new Error(`cannot start ${executable}: no process id`)
  }
  try {
    writePid(pathsOf(config, name).pid, pid)
  } catch (error) {
    await terminate(pid)
    removeRuntimeFiles(config, name)
    throw error
  }
  trackChild(children, name, child)
  return child
}

/** Request one public URL and return its HTTP status. */
async function probe(url: string, signal: AbortSignal): Promise<number> {
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]),
  })
  try {
    await response.body?.cancel()
  } catch {
    // The status is already the answer; a body cancellation failure is noise.
  }
  return response.status
}

/** Probe once, keeping the previous status when the transport failed. */
async function probeLink(url: string, signal: AbortSignal, previous: number | undefined): Promise<number | undefined> {
  try {
    return await probe(url, signal)
  } catch {
    if (signal.aborted) throw new Error('cancelled before the link became reachable')
    return previous
  }
}

/** Whether a link is demonstrably live: the backend answered, or frpc registered and the edge answered. */
function isReady(status: number | undefined, logPath: string, name: string): boolean {
  return status !== undefined && (status !== 404 || hasRegistered(logPath, name))
}

/** Fail fast when frpc already exited. */
function ensureRunning(child: ChildProcess, url: string, logPath: string): void {
  if (child.exitCode === null) return
  throw new Error(`frpc exited with code ${child.exitCode} before ${url} answered; see ${logPath}`)
}

/** Fail the publish when the readiness deadline passed. */
function ensureNotTimedOut(
  config: ResolvedConfig,
  url: string,
  lastStatus: number | undefined,
  deadline: number,
  logPath: string,
): void {
  if (Date.now() < deadline) return
  const detail = lastStatus === undefined ? 'no HTTP answer' : `last HTTP status ${lastStatus}`
  throw new Error(`timed out after ${config.readyTimeoutMs} ms waiting for ${url} (${detail}); see ${logPath}`)
}

/** Wait one probe interval, surfacing cancellation as a publish failure. */
async function pause(signal: AbortSignal): Promise<void> {
  try {
    await delay(PROBE_INTERVAL_MS, signal)
  } catch {
    throw new Error('cancelled before the link became reachable')
  }
}

/**
 * Poll the public URL until the routing path is live or the deadline passes.
 * @param config - resolved plugin configuration.
 * @param name - validated link name.
 * @param child - the link's frpc process.
 * @param logPath - its log target.
 * @param signal - caller cancellation.
 */
export async function waitForReady(
  config: ResolvedConfig,
  name: string,
  child: ChildProcess,
  logPath: string,
  signal: AbortSignal,
): Promise<void> {
  const url = `https://${name}.${config.baseDomain}/`
  const deadline = Date.now() + config.readyTimeoutMs
  let lastStatus: number | undefined
  while (true) {
    ensureRunning(child, url, logPath)
    lastStatus = await probeLink(url, signal, lastStatus)
    if (isReady(lastStatus, logPath, name)) return
    ensureNotTimedOut(config, url, lastStatus, deadline, logPath)
    await pause(signal)
  }
}

/**
 * Kill a started link and delete its config and pid, keeping its log.
 * @param config - resolved plugin configuration.
 * @param children - processes this plugin instance owns.
 * @param name - validated link name.
 * @param child - its child process.
 */
export async function rollback(
  config: ResolvedConfig,
  children: Map<string, ChildProcess>,
  name: string,
  child: ChildProcess,
): Promise<void> {
  await terminate(child.pid ?? -1)
  children.delete(name)
  removeRuntimeFiles(config, name)
}
