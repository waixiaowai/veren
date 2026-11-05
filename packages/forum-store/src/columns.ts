/**
 * Column-declaration helpers shared by every forum entity.
 *
 * data.md is precise about two conventions that a bare column list would lose:
 * timestamps are millisecond integers (not `datetime`), and state fields are
 * small integer enums whose numeric values are fixed. Both live here so an
 * entity file reads as a table, not as a pile of column options.
 *
 * 每个论坛实体共用的列声明助手。
 *
 * data.md 有两条约定，光秃秃的列清单会丢掉：时间统一是毫秒整数（不是 `datetime`），状态是小整数
 * 枚举且数值固定。两者住在这里，因此实体文件读起来像一张表，而不是一堆列选项。
 *
 * @module @veren/forum-store/columns
 */

import type { EntitySchemaColumnOptions, EntitySchemaIndexOptions } from '@veren/orm'

/** A nullable `varchar` column. 可空的 `varchar` 列。 */
export function text(length = 255): EntitySchemaColumnOptions {
  return { type: 'varchar', length, nullable: true }
}

/** A nullable unbounded text column. 可空的无长度上限文本列。 */
export function longText(): EntitySchemaColumnOptions {
  return { type: 'text', nullable: true }
}

/**
 * The `create_time` / `update_time` pair, both in epoch milliseconds.
 * `create_time` / `update_time` 两列，均为毫秒时间戳。
 */
export function auditColumns(): Record<'create_time' | 'update_time', EntitySchemaColumnOptions> {
  return {
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  }
}

/** A `create_time`-only column for append-only rows. 只追加行的 `create_time` 列。 */
export function createdColumn(): EntitySchemaColumnOptions {
  return { type: 'bigint', default: 0 }
}

/** A boolean flag that defaults to false. 默认假的布尔标记。 */
export function flag(): EntitySchemaColumnOptions {
  return { type: 'boolean', default: false }
}

/** A non-negative counter that defaults to zero. 默认零的非负计数。 */
export function counter(): EntitySchemaColumnOptions {
  return { type: 'bigint', default: 0 }
}

/**
 * A state column stored as its fixed numeric code.
 * @param comment - what the numbers mean, for the schema comment.
 * @returns the column.
 */
export function stateColumn(comment: string): EntitySchemaColumnOptions {
  return { type: 'smallint', default: 0, comment }
}

/** One named unique constraint over a column set. 一条命名唯一约束。 */
export function unique(name: string, columns: readonly string[]): EntitySchemaIndexOptions {
  return { name, columns, unique: true }
}
