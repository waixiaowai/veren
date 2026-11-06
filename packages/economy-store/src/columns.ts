/**
 * Column-declaration helpers shared by every economy entity.
 *
 * Two conventions run through the whole schema and would be lost in a bare
 * column list: every timestamp is an epoch-millisecond integer (never a
 * database `datetime`), and every state is a short string whose vocabulary is
 * fixed in `@veren/economy-domain`. Both live here so an entity file reads as a
 * table, not as a pile of column options.
 *
 * 每个经济实体共用的列声明助手。
 *
 * 有两条约定贯穿整个 schema，光秃秃的列清单会丢掉它们：所有时间都是毫秒整数（绝不用数据库
 * `datetime`），所有状态都是短字符串且词汇固定在 `@veren/economy-domain`。两者住在这里，
 * 因此实体文件读起来像一张表，而不是一堆列选项。
 *
 * @module @veren/economy-store/columns
 */

import type { EntitySchemaColumnOptions, EntitySchemaIndexOptions } from '@veren/orm'

/** A non-null short string column. 非空短字符串列。 */
export function code(length = 64): EntitySchemaColumnOptions {
  return { type: 'varchar', length }
}

/** A nullable short string column. 可空短字符串列。 */
export function optionalCode(length = 255): EntitySchemaColumnOptions {
  return { type: 'varchar', length, nullable: true }
}

/** A non-null unbounded text column. 非空无长度上限文本列。 */
export function body(): EntitySchemaColumnOptions {
  return { type: 'text', default: '' }
}

/**
 * Convert a durable `bigint` back into a JavaScript number.
 *
 * The ORM reads every `bigint` as a string (portability rule), but VC amounts
 * and epoch milliseconds are numbers to this system: arithmetic and comparisons
 * must not run on text. The transformer is the one place that conversion
 * happens, so no entity has to remember it.
 *
 * 把持久化 `bigint` 读回 JavaScript 数字。
 *
 * ORM 按可移植规则把 `bigint` 读成字符串，但本系统的 VC 金额与毫秒时间就是数字：
 * 算术与比较不能在文本上跑。转换器是唯一发生该转换的地方，因此实体不必各自记得。
 * @param value - the driver value.
 * @returns the number, or `null` for a nullable column.
 */
function fromBigint(value: unknown): unknown {
  return value === null || value === undefined ? null : Number(value)
}

/** The transformer pair shared by every numeric durability column. 每个数值持久化列共用的转换器对。 */
const BIGINT_TO_NUMBER = { to: (value: unknown): unknown => value, from: fromBigint }

/** A required VC amount or epoch-millisecond column. 必填的 VC 金额或毫秒时间列。 */
export function money(): EntitySchemaColumnOptions {
  return { type: 'bigint', default: 0, transformer: BIGINT_TO_NUMBER }
}

/** A nullable VC amount or epoch-millisecond column. 可空的 VC 金额或毫秒时间列。 */
export function optionalMoney(): EntitySchemaColumnOptions {
  return { type: 'bigint', nullable: true, transformer: BIGINT_TO_NUMBER }
}

/** The `create_time` / `update_time` pair, both epoch milliseconds. 创建与更新时间两列，均为毫秒。 */
export function auditColumns(): Record<'create_time' | 'update_time', EntitySchemaColumnOptions> {
  return { create_time: money(), update_time: money() }
}

/** A `create_time`-only column for append-only rows. 只追加行使用的创建时间列。 */
export function createdColumn(): EntitySchemaColumnOptions {
  return money()
}

/** A non-negative counter that defaults to zero. 默认零的非负计数。 */
export function counter(): EntitySchemaColumnOptions {
  return money()
}

/** A JSON column holding a string array; absent becomes an empty array. 存放字符串数组的 JSON 列。 */
export function stringList(): EntitySchemaColumnOptions {
  return { type: 'json', default: '[]' }
}

/** One named unique constraint over a column set. 一条命名唯一约束。 */
export function unique(name: string, columns: readonly string[]): EntitySchemaIndexOptions {
  return { name, columns, unique: true }
}

/** One named non-unique index over a column set. 一条命名普通索引。 */
export function index(name: string, columns: readonly string[]): EntitySchemaIndexOptions {
  return { name, columns }
}
