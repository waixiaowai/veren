/**
 * The bootstrap module: turning an empty deployment into a site someone can sign
 * into, exactly once.
 *
 * bootstrap.md calls this 外围域 — 只在生命周期起点执行一次，但其失败会阻断全部能力 —
 * and the two halves of that sentence are why the package is shaped this way: the
 * gate runs on every request (because the failure it prevents is total), while the
 * installer runs once and must be idempotent enough to retry.
 *
 * 安装模块：把一个空部署变成有人能登录的站点，且只发生一次。
 *
 * bootstrap.md 称它为外围域——只在生命周期起点执行一次，但其失败会阻断全部能力——这句话的两半正是本包形状的原因：
 * 闸门在每次请求上运行（因为它预防的失败是全面的），而安装器只运行一次，且必须足够幂等以便重试。
 *
 * @module @veren/forum-bootstrap
 */

export type {
  BootstrapDeps, BootstrapStore, DbConfig, InstallInput, InstallStatus, MigrationMark, SetupTokenFile,
} from './ports.ts'

export type { InstallRequiredBody } from './gate.ts'
export {
  INSTALL_ALLOWED_PATHS, INSTALL_REQUIRED_STATUS, installRequiredBody, isInstallPath, mayPassInstallGate,
} from './gate.ts'

export type { InstallRefusal, MarkInstant } from './install.ts'
export {
  ensureSetupToken, Installer, mintSetupToken, OWNER_PASSWORD_MAX_CHARS, OWNER_PASSWORD_MIN_CHARS,
  SITE_TITLE_MAX_CHARS, timingSafeEqual,
} from './install.ts'
