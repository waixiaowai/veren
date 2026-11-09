/**
 * Plugin-economy commerce tables: the order that snapshots what a buyer paid for, the
 * license that grants one exact version, the trial that lets somebody try before buying,
 * and the feedback/test-case loop through which an author proves a fix.
 *
 * An order and its finance rows and its license commit in one transaction, so a buyer can
 * never be charged without a license and an author can never be paid twice for one order.
 * A delisted offer keeps every existing license; a feedback can only be resolved by the
 * author and only with a passing test case.
 *
 * 插件经济交易表：记录买方买到什么的订单、授予精确版本的授权、允许先试后买的试用，以及作者据此证明修复的
 * 反馈/测试案例闭环。
 *
 * 订单与其资金行、授权在同一事务提交，因此买方绝不会扣了钱却拿不到授权，作者也不会为一笔订单被付两次。
 * 下架商品保留全部存量授权；反馈只能由作者在有通过测试案例时才会被解决。
 *
 * @module @veren/game-character/entities/plugin-commerce
 */

import { EntitySchema } from '@veren/orm'

/** One paid order for one exact offer version. 一笔针对精确商品版本的已付款订单。 */
export interface PluginOrderEntity {
  readonly id: string
  /** The idempotency key: offer@version@buyer@requestId. 幂等键：offer@version@buyer@requestId。 */
  readonly business_key: string
  readonly buyer: string
  readonly offer_name: string
  readonly version: string
  /** The price snapshot at purchase time; later price changes never rewrite it. 购买时的价格快照；之后改价绝不重写它。 */
  readonly price_vc: number
  readonly author_person: string
  /** The policy snapshot (trial limits, upgrade notes) at purchase time. 购买时的政策快照（试用上限、升级说明）。 */
  readonly policy_json: string
  /** paid / refunded. 已付 / 已退。 */
  readonly status: string
  readonly create_time: number
}

/** The `game_order` table, one row per idempotent purchase. `game_order` 表，每次幂等购买一行。 */
export const PluginOrderSchema = new EntitySchema<PluginOrderEntity>({
  name: 'GamePluginOrder',
  tableName: 'game_order',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    business_key: { type: 'varchar', length: 200 },
    buyer: { type: 'varchar', length: 64 },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    price_vc: { type: 'bigint', default: 0 },
    author_person: { type: 'varchar', length: 64 },
    policy_json: { type: 'text', default: '{}' },
    status: { type: 'varchar', length: 16 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_order_business_uq', columns: ['business_key'], unique: true },
  ],
})

/** One license: a person may use one exact plugin version. 一条授权：某人可使用某个精确插件版本。 */
export interface PluginLicenseEntity {
  readonly id: string
  readonly person_id: string
  readonly offer_name: string
  readonly version: string
  /** The order that granted it; empty for a free upgrade or a migration grant. 授予它的订单；免费升级或迁移授予时为空。 */
  readonly order_id: string
  /** The granted scope as JSON (tools/skills/capabilities), immutable per version. 授权范围 JSON（工具/技能/能力），按版本不可变。 */
  readonly scope_json: string
  readonly create_time: number
}

/** The `game_license` table, unique per (person, offer, version). `game_license` 表，按（人、商品、版本）唯一。 */
export const PluginLicenseSchema = new EntitySchema<PluginLicenseEntity>({
  name: 'GamePluginLicense',
  tableName: 'game_license',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    person_id: { type: 'varchar', length: 64 },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    order_id: { type: 'varchar', length: 64, default: '' },
    scope_json: { type: 'text', default: '{}' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_license_version_uq', columns: ['person_id', 'offer_name', 'version'], unique: true },
  ],
})

/** One trial run of an offer version. 一次商品版本的试用运行。 */
export interface PluginTrialEntity {
  readonly id: string
  readonly person_id: string
  readonly offer_name: string
  readonly version: string
  /** The real work run the trial drives; empty until the runner starts it. 试用驱动的真实工作运行；运行器启动前为空。 */
  readonly run_id: string
  /** The goal the runner created for the trial run; '' until the runner starts it. 运行器为试用创建的 goal；启动前为空。 */
  readonly goal_id: string
  readonly workspace: string
  /** created / running / passed / failed / expired. 已创建 / 运行中 / 通过 / 失败 / 已过期。 */
  readonly status: string
  readonly tokens: number
  readonly duration_ms: number
  readonly result_json: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_trial` table: a bounded real run that never converts into a license. `game_trial` 表：受限的真实运行，绝不自动转为授权。 */
export const PluginTrialSchema = new EntitySchema<PluginTrialEntity>({
  name: 'GamePluginTrial',
  tableName: 'game_trial',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    person_id: { type: 'varchar', length: 64 },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    run_id: { type: 'varchar', length: 64, default: '' },
    goal_id: { type: 'varchar', length: 64, default: '' },
    workspace: { type: 'varchar', length: 400, default: '' },
    status: { type: 'varchar', length: 16 },
    tokens: { type: 'bigint', default: 0 },
    duration_ms: { type: 'bigint', default: 0 },
    result_json: { type: 'text', default: '{}' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [
    { name: 'game_trial_offer', columns: ['offer_name', 'version'] },
  ],
})

/** One feedback report against an offer version. 一条针对商品版本的反馈。 */
export interface PluginFeedbackEntity {
  readonly id: string
  readonly offer_name: string
  readonly version: string
  readonly reporter: string
  /** The verified author who owns the offer at report time. 报告时拥有该商品的已认证作者。 */
  readonly author_person: string
  readonly run_id: string
  readonly trial_id: string
  /** bug / idea / question / praise. 缺陷 / 建议 / 疑问 / 称赞。 */
  readonly kind: string
  readonly title: string
  readonly body: string
  /** open / acked / resolved / closed. 待处理 / 已确认 / 已解决 / 已关闭。 */
  readonly status: string
  readonly resolution: string
  /** private by default; public only when the reporter explicitly shares it. 默认私有；仅当报告者显式公开时公开。 */
  readonly visibility: string
  /** The case version that proved the fix; empty until resolved. 证明修复的案例版本；解决前为空。 */
  readonly fixed_version: string
  /** When the reporter authorised public sharing; 0 while private. 报告者授权公开的时间；私有为 0。 */
  readonly shared_at: number
  readonly create_time: number
  readonly update_time: number
}

/** The `game_feedback` table: private-by-default reports the author works through. `game_feedback` 表：默认私有、由作者处理的反馈。 */
export const PluginFeedbackSchema = new EntitySchema<PluginFeedbackEntity>({
  name: 'GamePluginFeedback',
  tableName: 'game_feedback',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    reporter: { type: 'varchar', length: 64 },
    author_person: { type: 'varchar', length: 64 },
    run_id: { type: 'varchar', length: 64, default: '' },
    trial_id: { type: 'varchar', length: 64, default: '' },
    kind: { type: 'varchar', length: 16 },
    title: { type: 'varchar', length: 200 },
    body: { type: 'text', default: '' },
    status: { type: 'varchar', length: 16 },
    resolution: { type: 'text', default: '' },
    visibility: { type: 'varchar', length: 16 },
    fixed_version: { type: 'varchar', length: 64, default: '' },
    shared_at: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [
    { name: 'game_feedback_offer', columns: ['offer_name', 'version'] },
  ],
  uniques: [
    { name: 'game_feedback_run_uq', columns: ['offer_name', 'version', 'reporter', 'run_id'], unique: true },
  ],
})

/** One reproducible test case that proves a fix. 一个证明修复的可复现测试案例。 */
export interface PluginTestCaseEntity {
  readonly id: string
  readonly offer_name: string
  readonly version: string
  /** The feedback this case answers; empty for an author-authored regression case. 本案例回应的反馈；作者自建回归案例时为空。 */
  readonly feedback_id: string
  readonly author_person: string
  readonly steps: string
  readonly expected: string
  readonly actual: string
  /** The executable assertions as stored JSON; '[]' for a manual needs-review case. 存储为 JSON 的可执行断言；人工复核案例为 '[]'。 */
  readonly assertions_json: string
  /** 1 when the case needs human review and cannot run or prove a fix. 需要人工复核、不可运行也不可证明修复时为 1。 */
  readonly manual: number
  /** draft / needs-review / running / pass / fail. 草稿 / 待人工复核 / 运行中 / 通过 / 失败。 */
  readonly status: string
  readonly run_id: string
  /** The goal the runner created for the case run; '' until started. 运行器为案例运行创建的 goal；启动前为空。 */
  readonly goal_id: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_test_case` table: a feedback can only be resolved with a passing case. `game_test_case` 表：反馈只有在测试案例通过后才能被解决。 */
export const PluginTestCaseSchema = new EntitySchema<PluginTestCaseEntity>({
  name: 'GamePluginTestCase',
  tableName: 'game_test_case',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    offer_name: { type: 'varchar', length: 200 },
    version: { type: 'varchar', length: 64 },
    feedback_id: { type: 'varchar', length: 64, default: '' },
    author_person: { type: 'varchar', length: 64 },
    steps: { type: 'text', default: '' },
    expected: { type: 'text', default: '' },
    actual: { type: 'text', default: '' },
    assertions_json: { type: 'text', default: '[]' },
    manual: { type: 'bigint', default: 0 },
    status: { type: 'varchar', length: 16 },
    run_id: { type: 'varchar', length: 64, default: '' },
    goal_id: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [
    { name: 'game_test_case_offer', columns: ['offer_name', 'version'] },
  ],
})
