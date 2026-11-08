/**
 * The write-journal table: one accepted write request per (scope, business key),
 * binding the caller's key to the full request fingerprint so a replay returns the
 * first outcome instead of applying twice.
 *
 * 写入日志表：每个（作用域, 业务键）一行已接受的写请求，把调用方键绑定到完整请求指纹，使重放返回首次结果而
 * 不是再执行一次。
 *
 * @module @veren/game-character/entities/journal
 */

import { EntitySchema } from '@veren/orm'

/**
 * One write-journal row: a caller key bound to a full request fingerprint.
 * `scope` names the authenticated subject, so two people may reuse the same key.
 * 一行写入日志：调用方键绑定完整请求指纹。`scope` 标识认证主体，因此两个人可以复用同一个键。
 */
export interface JournalEntity {
  readonly id: string
  readonly scope: string
  readonly business_key: string
  readonly fingerprint: string
  readonly kind: string
  readonly status: string
  readonly result_json: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_write_journal` table; one row per accepted write request. `game_write_journal` 表；每个被接受的写请求一行。 */
export const JournalSchema = new EntitySchema<JournalEntity>({
  name: 'GameWriteJournal',
  tableName: 'game_write_journal',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    scope: { type: 'varchar', length: 128, default: '' },
    business_key: { type: 'varchar', length: 200 },
    fingerprint: { type: 'varchar', length: 64 },
    kind: { type: 'varchar', length: 32 },
    status: { type: 'varchar', length: 16 },
    result_json: { type: 'text', default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_write_journal_scope_key_uq', columns: ['scope', 'business_key'], unique: true },
  ],
})
