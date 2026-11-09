/**
 * Snapshot wiring: decide where snapshots live and build the one store the service exposes.
 * The source is the host profile the character plugin was loaded from (`ctx.baseUrl`), so a
 * snapshot always records the bytes of the profile that really runs, and the directory is
 * absolute before anything is copied into it.
 *
 * 快照接线：决定快照放在哪，并构造服务暴露的唯一存储。来源是角色插件被加载时所在的宿主 profile
 * （`ctx.baseUrl`），因此快照记录的永远是真正运行的那份 profile 的字节；目录在拷贝任何东西之前先绝对化。
 *
 * @module @veren/game-character/plugin-snapshot-wiring
 */

import { dirname, isAbsolute, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Config } from './config.ts'
import { PluginSnapshotBook } from './plugin-snapshot-store.ts'
import { HostSnapshotSource } from './plugin-snapshot-source.ts'
import type { AtomicWriter } from './tx.ts'

/** The absolute directory published-version snapshots are copied into. 已发布版本快照被拷贝到的绝对目录。 */
export function snapshotDirOf(settings: Config): string {
  const configured = settings.snapshotDir.trim()
  if (configured !== '') return isAbsolute(configured) ? configured : resolve(homeOf(), configured)
  return resolve(dirname(databasePathOf(settings)), 'plugin-snapshots')
}

/** Build the snapshot store over one writer, the host context and the configuration. 在一个写入器、宿主上下文与配置之上构造快照存储。 */
export function snapshotBookOf(writer: AtomicWriter, ctx: Context, settings: Config): PluginSnapshotBook {
  const source = new HostSnapshotSource({ ...ctx.baseUrl === undefined ? {} : { baseUrl: ctx.baseUrl }, snapshotDir: snapshotDirOf(settings), now: Date.now })
  return new PluginSnapshotBook({ writer, source, now: Date.now })
}

/** The absolute path of the configured character database file. 已配置角色库文件的绝对路径。 */
function databasePathOf(settings: Config): string {
  const file = settings.databaseFile.trim() === '' ? 'game-character.sqlite' : settings.databaseFile
  return isAbsolute(file) ? file : resolve(homeOf(), file)
}

/** The deployment home the configuration resolves relative paths against. 配置据以解析相对路径的部署 home。 */
function homeOf(): string {
  const home = process.env['DSH_HOME']
  return home === undefined || home.trim() === '' ? process.cwd() : home
}
