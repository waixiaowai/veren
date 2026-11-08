/**
 * Column helpers shared by the game kernel's three tables.
 *
 * Two conventions run through the schema: every time and counter is an epoch
 * millisecond integer (never a database datetime), and every state is a short
 * string whose vocabulary lives in `@veren/game-kernel/types`.
 *
 * 游戏内核三张表共用的列声明助手。
 *
 * 两条约定贯穿 schema：所有时间与计数都是毫秒整数（绝不用数据库 datetime），所有状态都是短字符串，
 * 其词汇表在 `@veren/game-kernel/types`。
 *
 * @module @veren/game-kernel/columns
 */

import type { EntitySchemaColumnOptions, EntitySchemaIndexOptions } from '@veren/orm'

/** A non-null short string column. 非空短字符串列。 */
export function code(length = 64): EntitySchemaColumnOptions {
  return { type: 'varchar', length }
}

/** A non-null unbounded text column. 非空文本列。 */
export function text(): EntitySchemaColumnOptions {
  return { type: 'text', default: '' }
}

/** Convert a durable bigint back into a JavaScript number. 把持久化 bigint 读回数字。 */
function fromBigint(value: unknown): unknown {
  return value === null || value === undefined ? null : Number(value)
}

/** The transformer pair shared by every numeric durability column. 数值列共用的转换器对。 */
const BIGINT_TO_NUMBER = { to: (value: unknown): unknown => value, from: fromBigint }

/** A required counter or epoch-millisecond column. 必填计数或毫秒时间列。 */
export function count(): EntitySchemaColumnOptions {
  return { type: 'bigint', default: 0, transformer: BIGINT_TO_NUMBER }
}

/** The `create_time` / `update_time` pair, both epoch milliseconds. 创建与更新时间两列。 */
export function auditColumns(): Record<'create_time' | 'update_time', EntitySchemaColumnOptions> {
  return { create_time: count(), update_time: count() }
}

/** A `create_time`-only column for append-only rows. 只追加行的创建时间列。 */
export function createdColumn(): EntitySchemaColumnOptions {
  return count()
}

/** A JSON column holding a string array; absent becomes an empty array. 存放字符串数组的 JSON 列。 */
export function stringList(): EntitySchemaColumnOptions {
  return { type: 'json', default: '[]' }
}

/** One named unique constraint over a column set; it belongs in an entity's `uniques` list, never `indices`. 一条命名唯一约束；它必须放在实体的 `uniques` 里，绝不能放 `indices`。 */
export function unique(name: string, columns: readonly string[]): EntitySchemaIndexOptions {
  return { name, columns, unique: true }
}

/** One named non-unique index over a column set. 一条命名普通索引。 */
export function index(name: string, columns: readonly string[]): EntitySchemaIndexOptions {
  return { name, columns }
}
