/**
 * Site configuration, dictionary, links and the migration marker.
 *
 * `sys_configs` stores a JSON-or-scalar string per key, which is what lets
 * `@veren/forum-config` merge a stored patch over its defaults without the
 * database knowing the shape of the configuration.
 *
 * 站点配置、字典、友链与迁移标记。
 *
 * `sys_configs` 每键存一个可存储的 JSON 或标量字符串，这正是 `@veren/forum-config` 能把已存补丁
 * 合并到默认值之上、而数据库无需知道配置形状的原因。
 *
 * @module @veren/forum-store/site
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, flag, stateColumn, text, unique } from './columns.ts'

/** One site configuration entry. 一条站点配置。 */
export interface SysConfigEntity {
  id: string
  /** Unique key, e.g. `publish.topicPending`. 唯一键，如 `publish.topicPending`。 */
  config_key: string
  /** Stringified JSON or a scalar. 字符串化的 JSON 或标量。 */
  config_value: string
  name: string
  description: string
  update_time: number
}

/** The `sys_configs` table. `sys_configs` 表。 */
export const SysConfigSchema = new EntitySchema<SysConfigEntity>({
  name: 'SysConfig',
  tableName: 'sys_configs',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    config_key: { type: 'varchar', length: 128 },
    config_value: { type: 'text' },
    name: { type: 'varchar', length: 128, default: '' },
    description: { type: 'varchar', length: 512, default: '' },
    update_time: createdColumn(),
  },
  indices: [unique('forum_sys_configs_key_uq', ['config_key'])],
})

/** One dictionary type. 一个字典类型。 */
export interface DictTypeEntity {
  id: string
  name: string
  code: string
  status: number
  remark: string
}

/** The `dict_types` table. `dict_types` 表。 */
export const DictTypeSchema = new EntitySchema<DictTypeEntity>({
  name: 'DictType',
  tableName: 'dict_types',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 64 },
    code: { type: 'varchar', length: 64 },
    status: stateColumn('0 启用 / 1 停用'),
    remark: { type: 'varchar', length: 512, default: '' },
  },
  indices: [unique('forum_dict_types_code_uq', ['code'])],
})

/** One dictionary entry. 一条字典项。 */
export interface DictEntity {
  id: string
  type_id: string
  parent_id: string
  name: string
  label: string
  value: string
  sort_no: number
  status: number
}

/** The `dicts` table; unique per type and name. `dicts` 表；按类型与名称唯一。 */
export const DictSchema = new EntitySchema<DictEntity>({
  name: 'Dict',
  tableName: 'dicts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    type_id: { type: 'varchar', length: 64 },
    parent_id: { type: 'varchar', length: 64, default: '0' },
    name: { type: 'varchar', length: 64 },
    label: { type: 'varchar', length: 128 },
    value: { type: 'varchar', length: 256 },
    sort_no: { type: 'integer', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
  },
  indices: [unique('forum_dicts_uq', ['type_id', 'name'])],
})

/** One friendly link. 一条友链。 */
export interface LinkEntity {
  id: string
  url: string
  title: string
  summary: string
  sort_no: number
  status: number
}

/** The `links` table. `links` 表。 */
export const LinkSchema = new EntitySchema<LinkEntity>({
  name: 'Link',
  tableName: 'links',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    url: { type: 'varchar', length: 512 },
    title: { type: 'varchar', length: 128 },
    summary: { type: 'varchar', length: 512, default: '' },
    sort_no: { type: 'integer', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
  },
})

/** One applied migration. 一条已执行的迁移。 */
export interface MigrationEntity {
  id: string
  version: string
  remark: string
  success: boolean
  error_info: string
  retry_count: number
  update_time: number
}

/** The `migrations` table; the version is unique so a migration never runs twice. `migrations` 表；版本唯一，因此迁移绝不重复执行。 */
export const MigrationSchema = new EntitySchema<MigrationEntity>({
  name: 'Migration',
  tableName: 'migrations',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    version: { type: 'varchar', length: 64 },
    remark: { type: 'varchar', length: 512, default: '' },
    success: flag(),
    error_info: text(1024),
    retry_count: { type: 'integer', default: 0 },
    update_time: createdColumn(),
  },
  indices: [unique('forum_migrations_version_uq', ['version'])],
})


/**
 * The `search_documents` table: the index the search backend reads (discover.md §3).
 *
 * A table rather than an in-memory map so a rebuild survives a restart. The row keeps the
 * plain-text body the indexer produced, which is why `body` is not the topic's content
 * column: markup must not be matched.
 * `search_documents` 表：检索后端读取的索引（discover.md §3）。是一张表而不是内存映射，因此重建能跨重启存活。
 * 行里保存索引器产出的纯文本正文，这正是 `body` 不是话题内容列的原因：标记不该参与匹配。
 */
export interface SearchDocumentEntity {
  id: string
  kind: string
  doc_id: string
  title: string
  body: string
  tags: string
  category_id: string
  published_at: number
  indexed_at: number
}

/** The `search_documents` table. `search_documents` 表。 */
export const SearchDocumentSchema = new EntitySchema<SearchDocumentEntity>({
  name: 'SearchDocument',
  tableName: 'search_documents',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    kind: { type: 'varchar', length: 16 },
    doc_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 255 },
    body: { type: 'text' },
    tags: { type: 'text', default: '[]' },
    category_id: { type: 'varchar', length: 64, default: '' },
    published_at: { type: 'bigint', default: 0 },
    indexed_at: { type: 'bigint', default: 0 },
  },
  indices: [unique('forum_search_documents_uq', ['kind', 'doc_id'])],
})