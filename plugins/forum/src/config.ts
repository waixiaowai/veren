/**
 * The forum plugin's configuration: the few facts that vary per deployment.
 *
 * Everything an operator *needs to change at runtime* lives in the site
 * configuration service (`@veren/forum-config`, editable from the console).
 * What stays here is only what must be decided before the site is running: where
 * the database lives, where uploads go, and where the installer finds its token.
 * Keeping that split means the plugin's own schema stays small enough to read.
 *
 * 论坛插件的配置：每个部署会变化的少数事实。
 *
 * 运营者**需要在运行期修改**的一切都在站点配置服务里（`@veren/forum-config`，可从运营台编辑）。留在这里的只有
 * 必须在站点运行之前就决定的东西：数据库在哪、上传存到哪、安装器从哪读口令。保持这条分界，使插件自身的 schema
 * 小到可以通读。
 *
 * @module @veren/forum/config
 */

import z from '@deepseek-ai/schemastery'

/** The database dialects the ORM layer can open. ORM 层可以打开的数据库方言。 */
export const DB_DIALECTS = ['sqlite', 'mysql', 'postgres'] as const

/** One database dialect. 一种数据库方言。 */
export type DbDialect = (typeof DB_DIALECTS)[number]

/** Forum plugin configuration. 论坛插件配置。 */
export interface ForumConfig {
  /** Where the site's tables live; SQLite by default, in the plugin's own data directory. 站点表的存放处；默认 SQLite，位于插件自己的数据目录。 */
  readonly db: {
    readonly dialect: DbDialect
    /** File path for SQLite; ignored by the server dialects. SQLite 的文件路径；服务端方言忽略它。 */
    readonly file: string
    readonly host: string
    readonly port: number
    readonly database: string
    readonly username: string
    readonly password: string
  }
  /** Where uploaded binaries land, and the public prefix they are served under. 上传二进制的落点，以及对外提供的地址前缀。 */
  readonly upload: {
    readonly driver: 'local' | 'aliyun' | 'tencent' | 'aws' | 's3-compatible'
    readonly directory: string
    readonly baseUrl: string
  }
  /** Where the one-time install token lives. 一次性安装口令的存放位置。 */
  readonly setupTokenFile: string
  /** Whether the HTTP surface is registered at all. 是否注册 HTTP 面。 */
  readonly http: boolean
  /** Whether the Remote namespace the Web panel reads is mounted. 是否挂载 Web 面板读取的 Remote 命名空间。 */
  readonly remote: boolean
}

/**
 * Config schema.
 *
 * Every field resolves a default here, so the plugin manager shows the operator
 * the value that will actually apply, and no reader has to invent a fallback.
 * 配置 schema。每个字段都在这里解析出默认值，因此插件管理器向运营者展示的是真正会生效的值，而读取方不必自行编造
 * 兜底值。
 */
export const Config: z<ForumConfig> = z.object({
  db: z.object({
    dialect: z.union([...DB_DIALECTS] as const).default('sqlite'),
    file: z.string().default('forum.sqlite'),
    host: z.string().default('127.0.0.1'),
    port: z.number().min(1).max(65535).default(3306),
    database: z.string().default('forum'),
    username: z.string().default(''),
    password: z.string().default(''),
  }).default({
    dialect: 'sqlite', file: 'forum.sqlite', host: '127.0.0.1', port: 3306,
    database: 'forum', username: '', password: '',
  }),
  upload: z.object({
    driver: z.union(['local', 'aliyun', 'tencent', 'aws', 's3-compatible'] as const).default('local'),
    directory: z.string().default('uploads'),
    baseUrl: z.string().default('/uploads'),
  }).default({ driver: 'local', directory: 'uploads', baseUrl: '/uploads' }),
  setupTokenFile: z.string().default('install-token'),
  http: z.boolean().default(true),
  remote: z.boolean().default(true),
})

/** The file name the one-time install token is written to, relative to the plugin's data directory. 一次性安装口令写入的文件名，相对于插件的数据目录。 */
export const DEFAULT_SETUP_TOKEN_FILE = 'install-token'
