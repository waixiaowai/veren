/** The one-time connection record written by `devlink_setup`. */
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedConfig } from './config.js'

/** Saved frp endpoint and token. */
export interface Connection {
  readonly version: 1
  readonly serverAddr: string
  readonly serverPort: number
  readonly token: string
}

/** Where the connection record lives; beside the links, never in the profile. */
export function connectionPath(config: ResolvedConfig): string {
  return join(config.linksDir, 'connection.json')
}

/** Whether a parsed value has the shape of a connection record. */
function isConnection(value: unknown): value is Connection {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return record.version === 1
    && typeof record.serverAddr === 'string' && record.serverAddr !== ''
    && typeof record.serverPort === 'number' && Number.isInteger(record.serverPort)
    && typeof record.token === 'string' && record.token !== ''
}

/** Read the saved connection, or undefined when absent or unreadable. */
export function readConnection(config: ResolvedConfig): Connection | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(connectionPath(config), 'utf8'))
    return isConnection(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Persist the connection record for later publishes. The file is readable by
 * the current user only where the platform supports POSIX modes.
 * @param config - resolved plugin configuration.
 * @param connection - endpoint and token to save.
 */
export function writeConnection(config: ResolvedConfig, connection: Connection): void {
  const path = connectionPath(config)
  writeFileSync(path, `${JSON.stringify(connection, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {
    // Windows ignores POSIX modes; the file stays inside the user's links dir.
  }
}
