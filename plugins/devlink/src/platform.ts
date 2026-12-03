/** Platform detection and OS-appropriate default directories for frp assets. */
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Supported frp target triples. */
export interface FrpPlatform {
  readonly os: 'windows' | 'darwin' | 'linux'
  readonly arch: 'amd64' | 'arm64' | 'arm'
}

/** Detect the platform and architecture, or undefined when no prebuilt client exists. */
export function detectPlatform(): FrpPlatform | undefined {
  const os = process.platform === 'win32' ? 'windows'
    : process.platform === 'darwin' ? 'darwin'
      : process.platform === 'linux' ? 'linux' : undefined
  const arch = process.arch === 'x64' ? 'amd64'
    : process.arch === 'arm64' ? 'arm64'
      : process.arch === 'arm' ? 'arm' : undefined
  if (os === undefined || arch === undefined) return undefined
  if (os === 'darwin' && arch === 'arm') return undefined
  return { os, arch }
}

/** Executable name used by frp releases on this OS. */
export function binaryName(): string {
  return process.platform === 'win32' ? 'frpc.exe' : 'frpc'
}

/** Release archive name for one version and target. */
export function archiveName(version: string, platform: FrpPlatform): string {
  const extension = platform.os === 'windows' ? 'zip' : 'tar.gz'
  return `frp_${version}_${platform.os}_${platform.arch}.${extension}`
}

/** Top-level directory inside a release archive. */
export function archiveRoot(version: string, platform: FrpPlatform): string {
  return `frp_${version}_${platform.os}_${platform.arch}`
}

/** Per-user data root the plugin may create files in without elevation. */
export function defaultDataRoot(): string {
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'dsh-devtunnel')
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'dsh-devtunnel')
  }
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'dsh-devtunnel')
}

/** Default root that holds one directory per downloaded frpc version. */
export function defaultFrpcInstallDir(): string {
  return join(defaultDataRoot(), 'frp')
}

/**
 * Default link directory: the established Windows deployment keeps its
 * ProgramData directory, other platforms use the per-user data root.
 * @returns the link directory default.
 */
export function defaultLinksDir(): string {
  return process.platform === 'win32' ? 'C:\\ProgramData\\frp\\links' : join(defaultDataRoot(), 'links')
}
