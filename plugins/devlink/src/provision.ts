/** Download, verify, and install the frp client for the running platform. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ResolvedConfig } from './config.js'
import { archiveName, archiveRoot, binaryName, detectPlatform } from './platform.js'
import type { FrpPlatform } from './platform.js'

const OFFICIAL_BASE = 'https://github.com/fatedier/frp/releases/download'

/** Built-in download sources, tried in order: official first, mirrors after it. */
const DEFAULT_SOURCES = [
  OFFICIAL_BASE,
  'https://ghfast.top/https://github.com/fatedier/frp/releases/download',
  'https://gh-proxy.com/https://github.com/fatedier/frp/releases/download',
]

/** SHA256 pins for release versions this plugin knows how to install safely. */
const PINNED_HASHES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  '0.72.0': {
    'windows/amd64': '5197c1b69564089cdc229fc1260a0e25db1e722b1b7db45fe1542c3c43edf9ae',
    'windows/arm64': 'e4b83b66c4045971dd9a47cdef16dd02af471aaa6667dd303e63b1a669162927',
    'darwin/amd64': '60439dc6bf794c4182a1a4cac147d642f839d55201607208979eb23aecd09be9',
    'darwin/arm64': '6e8576c5b6b9914a86850f6ff4fb81c5a09e706f91f70f64d5f398558bdc9db8',
    'linux/amd64': 'daf719b32ca2778770bb92955e231a07414d754378b9af328aa2642862479804',
    'linux/arm64': '02180b857480302fd934e9ddbd50fe2f73229f99062f88756abc6de9df5e95cf',
    'linux/arm': 'd0531b20c7fef4c7d2efb281931e62f0612bb7f0de62d200fa9020fd58d319ca',
  },
}

const pending = new Map<string, Promise<string>>()

/** Whether a path is an existing regular file. */
export function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Download sources to try for this configuration. */
function sourcesOf(config: ResolvedConfig): string[] {
  return config.frpcDownloadBase === undefined ? DEFAULT_SOURCES : [config.frpcDownloadBase]
}

/** Fetch one URL into memory with the per-attempt deadline. */
async function fetchBytes(url: string, config: ResolvedConfig, signal: AbortSignal): Promise<Buffer> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(config.frpcDownloadTimeoutMs)]),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/** Try every source until one returns the file. */
async function fetchFromSources(path: string, config: ResolvedConfig, signal: AbortSignal): Promise<Buffer> {
  const failures: string[] = []
  for (const base of sourcesOf(config)) {
    try {
      return await fetchBytes(`${base}/${path}`, config, signal)
    } catch (error) {
      if (signal.aborted) throw new Error('cancelled while downloading frpc')
      failures.push(`${base}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`cannot download ${path}; tried ${failures.join(' | ')}`)
}

/** Find the archive hash in the release checksum file. */
function expectedHash(checksums: string, archive: string): string | undefined {
  for (const line of checksums.split('\n')) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(\S+)$/.exec(line.trim())
    if (match !== null && match[2] === archive) return match[1].toLowerCase()
  }
  return undefined
}

/** Resolve the expected hash: explicit pin, built-in pin, then the release checksum file. */
async function resolveHash(
  config: ResolvedConfig,
  platform: FrpPlatform,
  archive: string,
  signal: AbortSignal,
): Promise<string> {
  if (config.frpcSha256 !== undefined) return config.frpcSha256.toLowerCase()
  const pinned = PINNED_HASHES[config.frpcVersion]?.[`${platform.os}/${platform.arch}`]
  if (pinned !== undefined) return pinned
  const url = `v${config.frpcVersion}/frp_sha256_checksums.txt`
  const text = (await fetchFromSources(url, config, signal)).toString('utf8')
  const hash = expectedHash(text, archive)
  if (hash === undefined) throw new Error(`no SHA256 entry for ${archive} in the release checksums`)
  return hash
}

/** Verify bytes against the expected SHA256. */
function verify(bytes: Buffer, expected: string, archive: string): void {
  const actual = createHash('sha256').update(bytes).digest('hex')
  if (actual !== expected) {
    throw new Error(`SHA256 mismatch for ${archive}: expected ${expected}, got ${actual}`)
  }
}

/** Extract the archive with the platform tar and return the frpc path inside it. */
function extract(archivePath: string, workDir: string, version: string, platform: FrpPlatform): string {
  const result = spawnSync('tar', ['-xf', archivePath, '-C', workDir], { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) {
    throw new Error(`cannot extract ${archivePath} with tar: ${result.stderr ?? result.error?.message ?? 'unknown error'}`)
  }
  const binary = join(workDir, archiveRoot(version, platform), binaryName())
  if (!isFile(binary)) throw new Error(`archive did not contain ${binary}`)
  return binary
}

/** Download, verify, and install one release into the managed directory. */
async function install(config: ResolvedConfig, platform: FrpPlatform, signal: AbortSignal): Promise<string> {
  const version = config.frpcVersion
  const archive = archiveName(version, platform)
  const expected = await resolveHash(config, platform, archive, signal)
  const bytes = await fetchFromSources(`v${version}/${archive}`, config, signal)
  verify(bytes, expected, archive)
  const workDir = mkdtempSync(join(tmpdir(), 'dsh-devtunnel-'))
  try {
    const archivePath = join(workDir, archive)
    writeFileSync(archivePath, bytes)
    const binary = extract(archivePath, workDir, version, platform)
    const targetDir = join(config.frpcInstallDir, version)
    mkdirSync(targetDir, { recursive: true })
    const target = join(targetDir, binaryName())
    copyFileSync(binary, target)
    if (process.platform !== 'win32') chmodSync(target, 0o755)
    return target
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

/**
 * Return a usable frpc executable: the configured one, a previously installed
 * copy, or a fresh verified download for this platform.
 * @param config - resolved plugin configuration.
 * @param signal - caller cancellation.
 * @returns the executable path to spawn.
 */
export async function ensureFrpc(config: ResolvedConfig, signal: AbortSignal): Promise<string> {
  if (isFile(config.frpcPath)) return config.frpcPath
  const platform = detectPlatform()
  if (platform === undefined) {
    throw new Error(`no prebuilt frp client exists for ${process.platform}/${process.arch}; set frpcPath to a local frpc`)
  }
  if (!config.autoInstallFrpc) {
    throw new Error(`frpc not found at ${config.frpcPath} and autoInstallFrpc is false; `
      + `install frp ${config.frpcVersion} and set frpcPath, or enable autoInstallFrpc`)
  }
  const target = join(config.frpcInstallDir, config.frpcVersion, binaryName())
  if (isFile(target)) return target
  const running = pending.get(target)
  if (running !== undefined) return running
  const task = install(config, platform, signal).finally(() => pending.delete(target))
  pending.set(target, task)
  return task
}
