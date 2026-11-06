/**
 * Session bindings: which person a model session spends on behalf of.
 *
 * The host reports model usage per session; the economy reports cost per person.
 * This table is the join between the two: a page session records its acting person
 * once at open, and the usage bridge then attributes each reported sample to that
 * person. The row also stores the last cumulative sample, so a delta cannot be
 * counted twice after a restart or a replay.
 *
 * 会话绑定：一个模型会话在替谁花钱。
 *
 * 宿主按会话报告模型用量，经济按人报告成本。本表就是两者的连接：页面会话在打开时记录一次执行主体，用量桥随后
 * 把每个已报告的样本归到那个人。行里还保存最近一次累计样本，因此重启或重放之后增量不会被重复计入。
 *
 * @module @veren/economy-store/session
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, code, counter, index } from './columns.ts'

/** One session-to-person binding with its last counted cumulative usage. 一条会话到人的绑定，附最近一次已计累计用量。 */
export interface EconomySessionBindingEntity {
  /** The host session id; one binding per session. 宿主会话 id；每个会话一条绑定。 */
  session_id: string
  person_id: string
  controller_id: string
  /** The cumulative usage already counted for this session. 本会话已计入的累计用量。 */
  last_uncached_input: number
  last_output: number
  last_cache_read: number
  last_cache_write: number
  create_time: number
  update_time: number
}

/** The `economy_session_bindings` table; the session id is the key. `economy_session_bindings` 表；会话 id 即键。 */
export const SessionBindingSchema = new EntitySchema<EconomySessionBindingEntity>({
  name: 'EconomySessionBinding',
  tableName: 'economy_session_bindings',
  columns: {
    session_id: { type: 'varchar', length: 128, primary: true },
    person_id: code(64),
    controller_id: code(64),
    last_uncached_input: counter(),
    last_output: counter(),
    last_cache_read: counter(),
    last_cache_write: counter(),
    ...auditColumns(),
  },
  indices: [index('economy_session_bindings_person', ['person_id'])],
})
