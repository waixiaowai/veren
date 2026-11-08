/**
 * Startup support: everything the character service needs while it activates — the
 * connection choice, the profile-root install lookup, content-profession checks,
 * legacy metric attribution and the browser-secret watch. These are helpers over a
 * host context and the service configuration, so they live outside the service class
 * and keep it within the file-size rule.
 *
 * 启动支持：角色服务激活期间需要的一切——连接选择、profile 根目录的安装查询、内容职业校验、历史指标归属与
 * 浏览器密钥监听。它们是对宿主 context 与配置的辅助函数，因此放在服务类之外，使服务类不超文件行数规则。
 *
 * @module @veren/game-character/startup-support
 */

import { isAbsolute, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import { DEFAULT_SQLITE_PRAGMAS } from '@veren/orm/driver/sqlite'
import { readBrowserSecret } from '@veren/game-auth'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { contentProfessions } from './catalog.ts'
import type { Config } from './config.ts'
import { CHARACTER_ENTITIES } from './entities.ts'
import { backfillMetricOwners } from './metric-backfill.ts'
import type { RunMetricBook } from './metrics.ts'
import type { ProfessionRoster } from './roster.ts'

/**
 * Use the shared source when it already carries the character tables, else open the
 * service's own SQLite file and dispose it with the context. The owned file opens with
 * the ORM's connection pragmas (WAL, busy timeout, synchronous NORMAL), so two writers
 * on the same file wait for the lock instead of failing on the first collision.
 * 共享源已带角色表时复用它，否则打开服务自己的 SQLite 文件并随 context 一起释放。自有文件按 ORM 的
 * 连接 pragma（WAL、忙等待超时、synchronous NORMAL）打开，因此同一文件上的两个写者会等锁而不是第一次撞锁就失败。
 * @param ctx - the owning context, for logging and disposal.
 * @param settings - the service configuration.
 * @param shared - the host's shared data source.
 * @returns the source the character books use.
 */
export async function connectionOf(ctx: Context, settings: Config, shared: DataSource): Promise<DataSource> {
  if (missingEntities(shared).length === 0) return shared
  const filename = isAbsolute(settings.databaseFile)
    ? settings.databaseFile
    : resolve(process.env['DSH_HOME'] ?? process.cwd(), settings.databaseFile)
  const own = new DataSource({
    type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: settings.autoSync,
    sqlitePragmas: DEFAULT_SQLITE_PRAGMAS,
  })
  await own.initialize()
  ctx.effect(() => async () => { await own.destroy() }, 'game-character:owned-database')
  return own
}

/**
 * Refuse to start when the starter content names a profession this host does not
 * carry: a missing preset would make every quest for it unreachable. The check only
 * warns, matching the earlier behaviour of the service.
 * 初始内容点名了本机没有的职业时报告：缺 preset 会让该职业的所有委托不可达。检查只告警，与服务此前行为一致。
 * @param ctx - the owning context, for logging.
 * @param roster - the profession roster, when activation built one.
 */
export async function verifyContentProfessionsOf(ctx: Context, roster: ProfessionRoster | undefined): Promise<void> {
  if (roster === undefined) return
  const missing = await roster.verifyContent(contentProfessions())
  if (missing.length === 0) return
  ctx.logger.warn(`game-character: starter content names professions this host does not register: ${missing.join(', ')}`)
}

/** Attribute legacy metric rows through the kernel's goal owners. 通过内核目标创建者回填历史指标行。 */
export async function repairMetricOwnersOf(ctx: Context, settings: Config, metrics: RunMetricBook | undefined): Promise<void> {
  if (settings.kernelDatabaseFile === '' || metrics === undefined) return
  const file = isAbsolute(settings.kernelDatabaseFile)
    ? settings.kernelDatabaseFile
    : resolve(process.env['DSH_HOME'] ?? process.cwd(), settings.kernelDatabaseFile)
  const changed = await backfillMetricOwners(metrics, file)
  if (changed > 0) ctx.logger.info(`game-character: attributed ${String(changed)} legacy metric row(s)`)
}

/**
 * Load the host browser-session signing secret and refresh it on record changes,
 * handing every fresh value to the caller's setter.
 * 读取宿主浏览器会话签名密钥，并在记录变更时刷新，把每个新值交给调用方的 setter。
 * @param ctx - the owning context, for logging and lifecycle.
 * @param onSecret - receives every freshly read secret.
 */
export function watchBrowserSecretOf(ctx: Context, onSecret: (secret: Buffer | undefined) => void): void {
  ctx.inject(['credentials'], injected => {
    const key = credentialKey('client-connection', 'browser-session')
    const load = async (): Promise<void> => {
      try {
        onSecret(readBrowserSecret(await injected.credentials.readRecord(key)))
      } catch (error: unknown) {
        ctx.logger.warn(`game-character: cannot read the browser-session secret: ${String(error)}`)
      }
    }
    void load()
    return ctx.on('credentials/record-updated', updated => { if (updated === key) void load() })
  })
}

/** List the character tables a source does not carry. 列出数据源缺少的角色表。 */
function missingEntities(source: DataSource): readonly string[] {
  const missing: string[] = []
  for (const schema of CHARACTER_ENTITIES) {
    try {
      source.getMetadata(schema)
    } catch {
      missing.push(schema.name)
    }
  }
  return missing
}
