/**
 * Site configuration: the strongly typed read face every module uses, the
 * validated write path the operator console drives, and the anonymous
 * projection that carries no credentials.
 *
 * Modules read configuration here and never touch configuration storage
 * (architecture.md §2.3 rule 5); a missing key takes its default instead of
 * failing, so an upgrade that adds one cannot stop the site from starting.
 *
 * 站点配置：每个模块使用的强类型读取面、运营台驱动的受控写入路径，以及不含凭据的匿名投影。
 *
 * 模块在这里读配置，永不碰配置存储（architecture.md §2.3 第 5 条）；缺键取默认值而不是失败，
 * 因此新增了键的升级不会让站点起不来。
 *
 * @module @veren/forum-config
 */

export type {
  AttachmentPolicy, ConfigPatch, ConfigSnapshot, DictEntry, LoginOptions, LoginProvider,
  ModuleSwitches, NoticeChannels, NoticePolicy, PartialLoginOptions, PublishThresholds,
  ScriptInjection, SiteInfo,
} from './snapshot.ts'
export {
  DEFAULT_CONFIG, MAX_SCRIPT_CODE_BYTES, MAX_SCRIPT_INJECTIONS, MAX_SCRIPT_NAME_CHARS, mergeConfig,
} from './snapshot.ts'

export type { FieldIssue } from './validate.ts'
export { NOTICE_TYPES, validateConfigPatch } from './validate.ts'
export type { OidcProviderInput } from './validate.ts'

export type { PublicConfig } from './public-face.ts'
export { moduleOpen, publicConfigOf } from './public-face.ts'

export type { ConfigPersistence } from './service.ts'
export { ConfigService } from './service.ts'
