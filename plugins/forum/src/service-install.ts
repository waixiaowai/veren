/**
 * The installer wiring: the token file and the bootstrap store, built from configuration.
 *
 * bootstrap.md's key decision is that the token is a **file** seam rather than a row,
 * because the database it protects may not exist yet. That decision lands here, where the
 * file's path is resolved and the token is minted exactly once.
 *
 * 安装器接线：由配置构造的令牌文件与 bootstrap 存储。
 *
 * bootstrap.md 的关键决策是令牌走**文件**接缝而不是行，因为它所保护的数据库可能还不存在。那条决定落在这里——路径在此
 * 解析，令牌只生成一次。
 *
 * @module @veren/forum/service-install
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import type { DataSource, EntityManager } from '@veren/orm'
import { Installer, mintSetupToken, type InstallInput } from '@veren/forum-bootstrap'
import { createBootstrapStore, createTokenFile } from './installer-store.ts'
import type { ForumConfig } from './config.ts'

/** The install marker key inside the configuration table. 配置表里的安装标记键。 */
const INSTALL_MARKER_KEY = 'sys.installed'

/** The logger a caller may supply; both methods are optional so a test context works. 调用方可提供的日志器；两个方法都可选，以便测试上下文也能用。 */
export interface InstallLogger {
  readonly info?: (message: string) => void
  readonly warn?: (message: string) => void
}

/**
 * Resolve the install-token path, relative paths against the process directory.
 * 解析安装令牌路径，相对路径以进程目录为基准。
 * @param configured - the configured path.
 * @returns the absolute path.
 */
export function resolveTokenPath(configured: string): string {
  return isAbsolute(configured) ? configured : resolve(process.cwd(), configured)
}

/**
 * Whether the install marker exists in this database.
 * @param manager - the entity manager.
 * @returns true once installation finished.
 */
export async function isInstalled(manager: EntityManager): Promise<boolean> {
  try {
    const row = await manager.findOne('SysConfig', { where: { config_key: INSTALL_MARKER_KEY } as never })
    return row !== null && row !== undefined
  } catch {
    // 表还不存在：当然是没装过。 / The table does not exist yet: certainly not installed.
    return false
  }
}

/**
 * Make sure an uninstalled site has a one-time install token, and say where it is.
 *
 * The token is deliberately *not* printed twice: one fixed line naming the file is enough,
 * and a token in a rotating log is a token that leaks into every log aggregation.
 * 确保未安装的站点有一个一次性安装令牌，并说明它在哪。令牌刻意不打印两遍：一行点明文件位置的固定日志就够，而写进滚动日志
 * 的令牌就是写进每一个日志汇总系统的令牌。
 * @param source - the opened data source.
 * @param settings - the plugin configuration.
 * @param logger - where to say so, when a logger exists.
 */
export async function mintAndWriteToken(
  source: DataSource,
  settings: ForumConfig,
  logger: InstallLogger | undefined,
): Promise<void> {
  const path = resolveTokenPath(settings.setupTokenFile)
  if (existsSync(path)) return
  if (await isInstalled(source.manager)) return
  const token = mintSetupToken()
  try {
    writeFileSync(path, token, { encoding: 'utf8', mode: 0o600 })
    logger?.info?.(`forum: install token written to ${path}`)
  } catch (error: unknown) {
    // 写不出令牌不是致命错误：运营者仍可用日志里的那一条。
    // Failing to write the token is not fatal: the operator still has the log line.
    logger?.warn?.(`forum: cannot write install token to ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Run one installation through the bootstrap package.
 * 经 bootstrap 包运行一次安装。
 * @param source - the open data source.
 * @param settings - the plugin configuration.
 * @param input - the operator's submission.
 * @returns the owner's member id.
 */
export async function runInstall(source: DataSource, settings: ForumConfig, input: InstallInput): Promise<string> {
  const installer = new Installer({
    store: createBootstrapStore({ source: () => source, now: () => Date.now() }),
    tokenFile: createTokenFile({
      directory: dirname(resolveTokenPath(settings.setupTokenFile)),
      readFile: (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
      writeFile: (path: string, content: string) => { writeFileSync(path, content, { encoding: 'utf8', mode: 0o600 }) },
      removeFile: (path: string) => { rmSync(path, { force: true }) },
      mintToken: mintSetupToken,
    }),
    now: () => Date.now(),
    mintToken: mintSetupToken,
    builtin: { dbType: settings.db.dialect, mysql: settings.db.dialect === 'mysql' },
  })
  return String(await installer.install(input))
}
