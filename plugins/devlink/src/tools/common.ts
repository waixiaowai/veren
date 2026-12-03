/** Argument parsing and URL construction shared by the tools. */
import type { ResolvedConfig } from '../config.js'

/** The two public forms of one link address. */
export interface Urls {
  readonly url: string
  readonly httpsUrl: string
}

/**
 * Build both public addresses for a link.
 * @param config - resolved plugin configuration.
 * @param name - validated link name.
 * @returns the HTTP form and the HTTPS form.
 */
export function urlsOf(config: ResolvedConfig, name: string): Urls {
  return {
    url: `http://${name}.${config.baseDomain}`,
    httpsUrl: `https://${name}.${config.baseDomain}`,
  }
}

/**
 * Validate the required `port` argument.
 * @param value - the model-supplied value.
 * @returns the port as an integer.
 */
export function requirePort(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error('port must be an integer from 1 to 65535')
  }
  return value
}

/**
 * Validate the required `name` argument of the stop tool.
 * @param value - the model-supplied value.
 * @returns the normalized link name.
 */
export function requireName(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('name must be a non-empty string')
  return value.trim().toLowerCase()
}
