/** Link identity, files, liveness, and log evidence. */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedConfig } from './config.js'

/** One link's three files; the log outlives a stop, the other two do not. */
export interface LinkPaths {
  readonly toml: string
  readonly log: string
  readonly pid: string
}

const NAME_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'
const NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const MAX_NAME_LENGTH = 63
const LOG_TAIL_BYTES = 8192

/**
 * Resolve one link's files under the configured directory.
 * @param config - resolved plugin configuration.
 * @param name - validated link name.
 * @returns the toml, log, and pid paths.
 */
export function pathsOf(config: ResolvedConfig, name: string): LinkPaths {
  return {
    toml: join(config.linksDir, `${name}.toml`),
    log: join(config.linksDir, `${name}.log`),
    pid: join(config.linksDir, `${name}.pid`),
  }
}

/** Generate a random 6-character subdomain label. */
export function randomName(): string {
  let name = ''
  for (let index = 0; index < 6; index++) {
    name += NAME_ALPHABET[Math.floor(Math.random() * NAME_ALPHABET.length)]
  }
  return name
}

/**
 * Validate a requested name, or mint one when it is absent.
 * @param raw - the tool argument, if any.
 * @returns a lowercase label that satisfies the subdomain charset.
 */
export function normalizeName(raw: unknown): string {
  if (raw === undefined || raw === null) return randomName()
  if (typeof raw !== 'string') throw new Error('name must be a string')
  const name = raw.trim().toLowerCase()
  if (name === '') throw new Error('name must not be empty')
  if (name.length > MAX_NAME_LENGTH) throw new Error(`name must be at most ${MAX_NAME_LENGTH} characters`)
  if (!NAME_PATTERN.test(name)) {
    throw new Error('name may contain only a-z, 0-9 and "-", and must not start or end with "-"')
  }
  return name
}

/** Whether a process with this id currently exists. */
export function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Read a pid file, or null when absent or malformed. */
export function readPid(path: string): number | null {
  try {
    const value = Number(readFileSync(path, 'utf8').trim())
    return Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

/** Create the links directory when it does not exist. */
export function ensureLinksDir(config: ResolvedConfig): void {
  try {
    mkdirSync(config.linksDir, { recursive: true })
  } catch (error) {
    throw new Error(`cannot create ${config.linksDir}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** List the link names recorded in the links directory. */
export function listLinkNames(config: ResolvedConfig): string[] {
  if (!existsSync(config.linksDir)) return []
  return readdirSync(config.linksDir)
    .filter(entry => entry.endsWith('.toml'))
    .map(entry => entry.slice(0, -'.toml'.length))
    .sort()
}

/** Read the bounded tail of a link log for diagnostics. */
export function logTail(path: string): string {
  try {
    const text = readFileSync(path, 'utf8')
    return text.length <= LOG_TAIL_BYTES ? text : text.slice(text.length - LOG_TAIL_BYTES)
  } catch {
    return ''
  }
}

/**
 * Whether frpc reported this link's proxy as started. Without this evidence a
 * bare 404 is the edge answering for a subdomain no client holds, not the
 * backend answering.
 * @param logPath - the link log.
 * @param name - validated link name.
 * @returns whether registration succeeded.
 */
export function hasRegistered(logPath: string, name: string): boolean {
  return logTail(logPath).includes(`[${name}] start proxy success`)
}

/** Wait for one abortable delay. */
export function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('cancelled'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort(): void {
      clearTimeout(timer)
      reject(new Error('cancelled'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Remove a link's config and pid, keeping its log. */
export function removeRuntimeFiles(config: ResolvedConfig, name: string): void {
  const paths = pathsOf(config, name)
  rmSync(paths.toml, { force: true })
  rmSync(paths.pid, { force: true })
}

/** Modification time of a file as an ISO string, or null. */
export function modifiedAt(path: string): string | null {
  try {
    return statSync(path).mtime.toISOString()
  } catch {
    return null
  }
}
