/**
 * Patron tables: the user's budget for one person, the approvals it demands, the
 * model usage that budget also limits, and the published economy parameters.
 *
 * A user is the special economic actor: money flows from their account to a
 * person as an explicit transfer, never as a number on a page, and the allowance
 * row is the only place a limit is stored. Usage rows are the resource ledger —
 * they carry tokens and a `reported` flag, never VC.
 *
 * 用户表：用户给某个人的预算、它要求的批准、该预算同时限制的模型用量，以及已发布的经济参数。
 *
 * 用户是特殊经济角色：资金以显式转账从其账户流向个人，而不是页面上一个数字；额度只存放在
 * allowance 行。用量行是资源账——携带 token 与 `reported` 标记，绝不携带 VC。
 *
 * @module @veren/economy-store/patron
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, code, counter, createdColumn, index, optionalCode, optionalMoney, unique } from './columns.ts'

/** One user budget granted to one person. 用户授予某个人的一份预算。 */
export interface EconomyAllowanceEntity {
  id: string
  user_id: string
  person_id: string
  /** The VC ceiling for one action. 单次动作的 VC 上限。 */
  vc_limit: number
  /** The model-token ceiling for one budget period. 一个预算周期的模型 token 上限。 */
  model_token_limit: number
  /** The amount above which the user must approve. 超过该金额需要用户批准。 */
  requires_approval_above: number
  /** `task`, `day` or `month`. 任务、日或月。 */
  period: string
  expires_at: number | null
  create_time: number
  update_time: number
}

/** The `economy_allowances` table; one budget per user-person pair. `economy_allowances` 表；每用户每人一份预算。 */
export const AllowanceSchema = new EntitySchema<EconomyAllowanceEntity>({
  name: 'EconomyAllowance',
  tableName: 'economy_allowances',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    user_id: code(64),
    person_id: code(64),
    vc_limit: counter(),
    model_token_limit: counter(),
    requires_approval_above: counter(),
    period: code(8),
    expires_at: optionalMoney(),
    ...auditColumns(),
  },
  indices: [unique('economy_allowances_pair_uq', ['user_id', 'person_id'])],
})

/** One approval a user must give before an action charges anything. 用户必须在动作扣款前给出的批准。 */
export interface EconomyApprovalEntity {
  id: string
  allowance_id: string
  /** The person the action belongs to. 动作所属的人。 */
  person_id: string
  /** The action's stable key; unique, so asking twice returns the first request. 动作稳定键；唯一，因此重复请求返回首次。 */
  action_key: string
  /** What kind of action is being approved, e.g. `purchase`. 待批准的动作种类，例如购买。 */
  kind: string
  amount: number
  /** `pending`, `approved` or `rejected`. 待定、已批准或已拒绝。 */
  status: string
  create_time: number
  decided_at: number | null
}

/** The `economy_approvals` table; uniqueness is what stops a second pending charge. `economy_approvals` 表；唯一性阻止第二笔待批准扣款。 */
export const ApprovalSchema = new EntitySchema<EconomyApprovalEntity>({
  name: 'EconomyApproval',
  tableName: 'economy_approvals',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    allowance_id: code(64),
    person_id: code(64),
    action_key: code(160),
    kind: code(32),
    amount: counter(),
    status: code(16),
    create_time: createdColumn(),
    decided_at: optionalMoney(),
  },
  indices: [
    unique('economy_approvals_key_uq', ['action_key']),
    index('economy_approvals_person', ['person_id']),
  ],
})

/** One recorded model-usage aggregate. 一条模型用量归集记录。 */
export interface EconomyUsageEntity {
  id: string
  owner_id: string
  session_id: string
  quest_id: string | null
  uncached_input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  /** False when the provider returned no usage: the aggregate is unknown, not zero. 提供方未返回用量时为假：聚合是未知而不是零。 */
  reported: boolean
  create_time: number
}

/** The `economy_usage` table; tokens only, never VC. `economy_usage` 表；只有 token，绝无 VC。 */
export const UsageSchema = new EntitySchema<EconomyUsageEntity>({
  name: 'EconomyUsage',
  tableName: 'economy_usage',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner_id: code(64),
    session_id: code(64),
    quest_id: optionalCode(64),
    uncached_input_tokens: counter(),
    output_tokens: counter(),
    cache_read_tokens: counter(),
    cache_write_tokens: counter(),
    reported: { type: 'boolean', default: false },
    create_time: createdColumn(),
  },
  indices: [index('economy_usage_owner', ['owner_id']), index('economy_usage_session', ['session_id'])],
})

/** One published economy parameter set. 一套已发布的经济参数。 */
export interface EconomyParametersEntity {
  id: string
  version: number
  market_fee_bps: number
  craft_review_fee: number
  starter_budget: number
  /** Who published this version. 谁发布了该版本。 */
  updated_by: string
  create_time: number
}

/** The `economy_parameters` table; append-only versions, the newest wins. `economy_parameters` 表；只追加版本，最新生效。 */
export const ParametersSchema = new EntitySchema<EconomyParametersEntity>({
  name: 'EconomyParameters',
  tableName: 'economy_parameters',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    version: { type: 'integer', default: 1 },
    market_fee_bps: { type: 'integer', default: 0 },
    craft_review_fee: counter(),
    starter_budget: counter(),
    updated_by: code(64),
    create_time: createdColumn(),
  },
  indices: [unique('economy_parameters_version_uq', ['version'])],
})
