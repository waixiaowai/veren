/** Plugin configuration: defaults, validation, and the Cordis-facing schema. */
import { defaultFrpcInstallDir, defaultLinksDir } from './platform.js'
import type { StandardSchema } from './types.js'

/** Configuration after defaults are applied; optional keys stay absent until set. */
export interface ResolvedConfig {
  readonly baseDomain: string
  readonly frpcPath: string
  readonly baseConfigPath: string
  readonly linksDir: string
  readonly maxLinks: number
  readonly readyTimeoutMs: number
  readonly frpcVersion: string
  readonly frpcDownloadBase?: string
  readonly frpcInstallDir: string
  readonly autoInstallFrpc: boolean
  readonly frpcDownloadTimeoutMs: number
  readonly serverAddr?: string
  readonly serverPort?: number
  readonly authTokenFile?: string
  readonly frpcSha256?: string
}

/** Defaults for every key; `baseConfigPath` is read, never written. */
export const DEFAULTS: ResolvedConfig = Object.freeze({
  baseDomain: 'dev.veren.top',
  frpcPath: 'C:\\ProgramData\\frp\\frpc.exe',
  baseConfigPath: 'C:\\ProgramData\\frp\\frpc.toml',
  linksDir: defaultLinksDir(),
  maxLinks: 5,
  readyTimeoutMs: 20000,
  frpcVersion: '0.72.0',
  frpcInstallDir: defaultFrpcInstallDir(),
  autoInstallFrpc: true,
  frpcDownloadTimeoutMs: 60000,
})

const REQUIRED_STRINGS = [
  'baseDomain', 'frpcPath', 'baseConfigPath', 'linksDir',
  'frpcVersion', 'frpcInstallDir',
] as const
const OPTIONAL_STRINGS = ['serverAddr', 'authTokenFile', 'frpcSha256', 'frpcDownloadBase'] as const
const REQUIRED_NUMBERS = ['maxLinks', 'readyTimeoutMs', 'frpcDownloadTimeoutMs'] as const
const OPTIONAL_NUMBERS = ['serverPort'] as const
const BOOLEAN_KEYS = ['autoInstallFrpc'] as const

const KNOWN_KEYS = new Set<string>([
  ...REQUIRED_STRINGS, ...OPTIONAL_STRINGS, ...REQUIRED_NUMBERS, ...OPTIONAL_NUMBERS, ...BOOLEAN_KEYS,
])

/** Whether a value is a plain record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validate one non-empty string field. */
function stringField(value: unknown, key: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${key} must be a non-empty string`)
  return value
}

/** Validate one positive-integer field. */
function positiveInteger(value: unknown, key: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error(`${key} must be a positive integer`)
  }
  return value
}

/** Validate one port field. */
function portField(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error('serverPort must be an integer from 1 to 65535')
  }
  return value
}

/** Validate one boolean field. */
function booleanField(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${key} must be a boolean`)
  return value
}

/**
 * Fill defaults, reject unknown keys and wrong types.
 * @param raw - the row config, possibly absent.
 * @returns the frozen complete configuration.
 */
export function resolveConfig(raw: unknown): ResolvedConfig {
  const source = isRecord(raw) ? raw : {}
  for (const key of Object.keys(source)) {
    if (!KNOWN_KEYS.has(key)) throw new Error(`unknown configuration key "${key}"`)
  }
  const config: Record<string, string | number | boolean> = { ...DEFAULTS }
  for (const key of REQUIRED_STRINGS) {
    const value = source[key]
    if (value !== undefined && value !== null) config[key] = stringField(value, key)
  }
  for (const key of OPTIONAL_STRINGS) {
    const value = source[key]
    if (value !== undefined && value !== null) config[key] = stringField(value, key)
  }
  for (const key of REQUIRED_NUMBERS) {
    const value = source[key]
    if (value !== undefined && value !== null) config[key] = positiveInteger(value, key)
  }
  for (const key of OPTIONAL_NUMBERS) {
    const value = source[key]
    if (value !== undefined && value !== null) config[key] = portField(value)
  }
  for (const key of BOOLEAN_KEYS) {
    const value = source[key]
    if (value !== undefined && value !== null) config[key] = booleanField(value, key)
  }
  return Object.freeze(config) as unknown as ResolvedConfig
}

/** Cordis validates a plugin's Config through its Standard Schema port. */
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'dsh-devtunnel',
    validate(value: unknown) {
      try {
        return { value: resolveConfig(value) }
      } catch (error) {
        return { issues: [{ message: error instanceof Error ? error.message : String(error) }] }
      }
    },
  },
} satisfies StandardSchema<ResolvedConfig>
