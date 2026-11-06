/**
 * Operator read audit: one append-only row per god-view read.
 *
 * The founder view is read-only and always leaves a trace. The row records who
 * looked and which person the look targeted; a whole-ecosystem look records the
 * empty target. Nothing here can move money.
 *
 * 运营者读取审计：每次上帝视角读取追加一行。创始人视图只读且必留痕：记录谁在看、看的是谁；
 * 查看全生态时目标为空串。这张表不能移动任何资金。
 *
 * @module @veren/economy-store/operator
 */

import { EntitySchema } from '@veren/orm'
import { code, createdColumn, index } from './columns.ts'

/** One audited operator read. 一次已审计的运营者读取。 */
export interface EconomyOperatorReadEntity {
  readonly id: string
  /** Who looked: the operator's person id or the panel's operator label. 谁在看：运营者人 id 或面板标签。 */
  readonly operator_id: string
  /** Which person was looked at; an empty string means the whole ecosystem. 看的是谁；空串表示全生态。 */
  readonly target_person_id: string
  readonly create_time: number
}

/** The `economy_operator_reads` table. `economy_operator_reads` 表。 */
export const OperatorReadSchema = new EntitySchema<EconomyOperatorReadEntity>({
  name: 'EconomyOperatorRead',
  tableName: 'economy_operator_reads',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    operator_id: code(64),
    target_person_id: code(64),
    create_time: createdColumn(),
  },
  indices: [index('economy_operator_reads_time', ['create_time'])],
})
