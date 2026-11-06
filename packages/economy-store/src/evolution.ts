/**
 * Evolution tables: niches, immutable candidates, trials, baselines, connectors
 * and explorations.
 *
 * Two uniques carry the design. A candidate is unique by capability and version
 * label, so "the same version" cannot be written twice with different content. A
 * trial is unique by its caller key, so a retried comparison is one piece of
 * evidence rather than two. A baseline row is appended, never updated: promotion
 * is a decision record and the previous default keeps its history.
 *
 * 进化表：生态位、不可变候选、试验、基线、连接器与探索。
 *
 * 两个唯一约束承载设计。候选按能力与版本标签唯一，因此「同一个版本」不能被写进两次不同内容。
 * 试验按调用方键唯一，因此重试的比较是一份证据而不是两份。基线行只追加不更新：晋升是一条决策
 * 记录，上一个默认保留其历史。
 *
 * @module @veren/economy-store/evolution
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, body, code, counter, createdColumn, index, optionalCode, stringList, unique } from './columns.ts'

/** One comparable environment observation key. 一个可比环境观察键。 */
export interface EconomyNicheEntity {
  id: string
  /** The derived observation key; unique, so equal environments are one niche. 推导出的观察键；唯一。 */
  niche_key: string
  observed_inputs: readonly string[]
  environment_facts: readonly string[]
  acceptance_refs: readonly string[]
  budget_class: string
  evidence_version: string
  /** `active`, `asleep` or `merged`. 活跃、休眠或已合并。 */
  status: string
  /** The niche keys this one was merged from, when it is a merge. 合并来源的生态位键。 */
  merged_from: readonly string[]
  create_time: number
  update_time: number
}

/** The `economy_niches` table; the observation key is unique. `economy_niches` 表；观察键唯一。 */
export const NicheSchema = new EntitySchema<EconomyNicheEntity>({
  name: 'EconomyNiche',
  tableName: 'economy_niches',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    niche_key: { type: 'varchar', length: 255 },
    observed_inputs: stringList(),
    environment_facts: stringList(),
    acceptance_refs: stringList(),
    budget_class: code(32),
    evidence_version: code(32),
    status: code(16),
    merged_from: stringList(),
    ...auditColumns(),
  },
  indices: [unique('economy_niches_key_uq', ['niche_key'])],
})

/** One immutable candidate asset version. 一个不可变候选资产版本。 */
export interface EconomyCandidateEntity {
  id: string
  niche_key: string
  /** The stable capability identifier across versions. 跨版本稳定的能力标识。 */
  capability_key: string
  /** `tool`, `skill`, `plugin`, `test` or `connector`. 道具、技能、插件、测试或连接器。 */
  asset_kind: string
  title: string
  artifact_ref: string
  /** The immutable version label. 不可变版本标签。 */
  version_label: string
  /** The parent version ids; empty for a genesis asset. 父版本 id；创世资产为空。 */
  parent_ids: readonly string[]
  /** Why the variation exists. 变异动因。 */
  motive: string
  author_id: string
  /** `trialing`, `promoted`, `retained` or `retired`. 试验中、已晋升、保留或已退役。 */
  status: string
  /** `active`, `maintenance` or `retired`; maintenance is not deletion. 维护状态；不等于删除。 */
  maintenance: string
  create_time: number
  update_time: number
}

/** The `economy_candidates` table; one immutable version per capability label. `economy_candidates` 表。 */
export const CandidateSchema = new EntitySchema<EconomyCandidateEntity>({
  name: 'EconomyCandidate',
  tableName: 'economy_candidates',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    niche_key: { type: 'varchar', length: 255 },
    capability_key: code(128),
    asset_kind: code(16),
    title: code(200),
    artifact_ref: code(512),
    version_label: code(32),
    parent_ids: stringList(),
    motive: body(),
    author_id: code(64),
    status: code(16),
    maintenance: code(16),
    ...auditColumns(),
  },
  indices: [
    unique('economy_candidates_version_uq', ['capability_key', 'version_label']),
    index('economy_candidates_niche', ['niche_key']),
  ],
})

/** One controlled comparison of a candidate against a baseline. 一次候选与基线的受控对照。 */
export interface EconomyTrialEntity {
  id: string
  candidate_id: string
  baseline_id: string | null
  niche_key: string
  budget_vc: number
  budget_tokens: number
  spent_vc: number
  spent_tokens: number
  acceptance_results: readonly string[]
  /** `passed`, `failed` or `uncertain`. 通过、失败或不确定。 */
  verdict: string
  /** The raw dimensions as JSON, never collapsed. 原始维度 JSON，不压成单一分。 */
  dimensions: string
  sample_size: number
  comparable: boolean
  evidence_refs: readonly string[]
  /** `open` or `settled`. 进行中或已结算。 */
  status: string
  idempotency_key: string
  create_time: number
  update_time: number
}

/** The `economy_trials` table; the caller key makes a retried comparison one entry. `economy_trials` 表。 */
export const TrialSchema = new EntitySchema<EconomyTrialEntity>({
  name: 'EconomyTrial',
  tableName: 'economy_trials',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    candidate_id: code(64),
    baseline_id: optionalCode(64),
    niche_key: { type: 'varchar', length: 255 },
    budget_vc: counter(),
    budget_tokens: counter(),
    spent_vc: counter(),
    spent_tokens: counter(),
    acceptance_results: stringList(),
    verdict: code(16),
    dimensions: body(),
    sample_size: { type: 'integer', default: 0 },
    comparable: { type: 'boolean', default: false },
    evidence_refs: stringList(),
    status: code(16),
    idempotency_key: code(160),
    ...auditColumns(),
  },
  indices: [
    unique('economy_trials_key_uq', ['idempotency_key']),
    index('economy_trials_niche', ['niche_key']),
    index('economy_trials_candidate', ['candidate_id']),
  ],
})

/** One baseline decision; appending a row only affects new sessions. 一次基线决策；追加行只影响新会话。 */
export interface EconomyBaselineEntity {
  id: string
  niche_key: string
  candidate_id: string
  previous_baseline_id: string | null
  decision_by: string
  evidence_refs: readonly string[]
  create_time: number
}

/** The `economy_baselines` table; append-only, the newest row is current. `economy_baselines` 表；只追加，最新即当前。 */
export const BaselineSchema = new EntitySchema<EconomyBaselineEntity>({
  name: 'EconomyBaseline',
  tableName: 'economy_baselines',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    niche_key: { type: 'varchar', length: 255 },
    candidate_id: code(64),
    previous_baseline_id: optionalCode(64),
    decision_by: code(64),
    evidence_refs: stringList(),
    create_time: createdColumn(),
  },
  indices: [index('economy_baselines_niche', ['niche_key'])],
})

/** One revocable external-access connector. 一个可退役的外界访问连接器。 */
export interface EconomyConnectorEntity {
  id: string
  owner_id: string
  owner_controller: string
  name: string
  /** `read-only` or `write`; write still needs per-request human approval. 只读或可写；可写仍需逐次人工批准。 */
  mode: string
  status: string
  /** The declared targets; leaving them is refused. 声明的目标；越界即拒绝。 */
  allowed_targets: readonly string[]
  token_budget: number
  create_time: number
  update_time: number
}

/** The `economy_connectors` table. `economy_connectors` 表。 */
export const ConnectorSchema = new EntitySchema<EconomyConnectorEntity>({
  name: 'EconomyConnector',
  tableName: 'economy_connectors',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner_id: code(64),
    owner_controller: code(64),
    name: code(120),
    mode: code(16),
    status: code(16),
    allowed_targets: stringList(),
    token_budget: counter(),
    ...auditColumns(),
  },
  indices: [index('economy_connectors_owner', ['owner_id'])],
})

/** One external exploration request. 一次外界探索请求。 */
export interface EconomyExplorationEntity {
  id: string
  connector_id: string
  /** The niche the evidence belongs to, when known. 证据所属生态位。 */
  niche_key: string | null
  target: string
  purpose: string
  /** `read`, `write`, `credential`, `install` or `payment`. 读取、写入、凭据、安装或付费。 */
  risk: string
  estimated_tokens: number
  /** `approved`, `pending-approval`, `denied` or `completed`. 已批准、待批准、已拒绝或已完成。 */
  status: string
  approved_by: string | null
  evidence_refs: readonly string[]
  idempotency_key: string
  create_time: number
  update_time: number
}

/** The `economy_explorations` table; the caller key makes a retry one request. `economy_explorations` 表。 */
export const ExplorationSchema = new EntitySchema<EconomyExplorationEntity>({
  name: 'EconomyExploration',
  tableName: 'economy_explorations',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    connector_id: code(64),
    niche_key: optionalCode(255),
    target: code(512),
    purpose: body(),
    risk: code(16),
    estimated_tokens: counter(),
    status: code(16),
    approved_by: optionalCode(64),
    evidence_refs: stringList(),
    idempotency_key: code(160),
    ...auditColumns(),
  },
  indices: [
    unique('economy_explorations_key_uq', ['idempotency_key']),
    index('economy_explorations_connector', ['connector_id']),
  ],
})

/** The economy's evolution entities, in dependency order. 经济的进化实体，按依赖顺序。 */
export const EVOLUTION_ENTITIES = [
  NicheSchema, CandidateSchema, TrialSchema, BaselineSchema, ConnectorSchema, ExplorationSchema,
] as const
