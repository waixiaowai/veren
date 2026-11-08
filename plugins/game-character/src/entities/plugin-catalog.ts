/**
 * Plugin-economy catalogue tables: what the host really has installed, the sellable
 * offer an author publishes, the immutable version rows behind it, the explicit author
 * claim an operator must verify, and the learned-skill rows that replace the old
 * equipment skill slots.
 *
 * The observation row is host truth (never hand written); offer and version rows are
 * the author's declaration; the claim row is the only place an author identity is
 * established, and it counts only after an operator verified it.
 *
 * 插件经济目录表：宿主真实安装了什么、作者发布的商品、其背后不可变的版本行、必须由 operator 认证的
 * 显式作者声明，以及替代旧装备技能槽的已学技能行。
 *
 * 观察行是宿主事实（绝不手写）；报价与版本行是作者的声明；作者身份只在声明行建立，且只有 operator 认证后才生效。
 *
 * @module @veren/game-character/entities/plugin-catalog
 */

import { EntitySchema } from '@veren/orm'

/** One host-installed plugin as the host facts port reported it. 宿主事实端口报告的一行已安装插件。 */
export interface PluginObservationEntity {
  readonly package_name: string
  readonly module_name: string
  readonly detected_version: string
  /** 1 when the host reports it enabled, 0 when disabled. 宿主报告为启用时为 1，禁用时为 0。 */
  readonly enabled: number
  readonly fiber_phase: string
  /** The full facts entry as JSON, so nothing the host said is lost. 宿主报告的全部事实 JSON，不丢任何字段。 */
  readonly facts_json: string
  readonly last_seen: number
}

/** The `game_plugin_observation` table, one row per installed package. `game_plugin_observation` 表，每个已安装包一行。 */
export const PluginObservationSchema = new EntitySchema<PluginObservationEntity>({
  name: 'GamePluginObservation',
  tableName: 'game_plugin_observation',
  columns: {
    package_name: { type: 'varchar', length: 200, primary: true },
    module_name: { type: 'varchar', length: 200 },
    detected_version: { type: 'varchar', length: 64 },
    enabled: { type: 'bigint', default: 0 },
    fiber_phase: { type: 'varchar', length: 32 },
    facts_json: { type: 'text', default: '' },
    last_seen: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One sellable plugin offer. 一个可售插件商品。 */
export interface PluginOfferEntity {
  readonly name: string
  readonly title: string
  readonly summary: string
  /** The verified author; empty while the offer has no verified owner. 已认证作者；商品尚无认证属主时为空。 */
  readonly author_person: string
  /** pending-owner / draft / public / delisted / suspended. 待归属 / 草稿 / 公开 / 已下架 / 已隔离。 */
  readonly status: string
  readonly price_vc: number
  readonly trial_tokens: number
  readonly trial_minutes: number
  readonly upgrade_notes: string
  /** The version currently on sale; empty until the author publishes. 当前在售版本；作者发布前为空。 */
  readonly current_version: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_plugin_offer` table, keyed by package name. `game_plugin_offer` 表，以包名为键。 */
export const PluginOfferSchema = new EntitySchema<PluginOfferEntity>({
  name: 'GamePluginOffer',
  tableName: 'game_plugin_offer',
  columns: {
    name: { type: 'varchar', length: 200, primary: true },
    title: { type: 'varchar', length: 200 },
    summary: { type: 'text', default: '' },
    author_person: { type: 'varchar', length: 64, default: '' },
    status: { type: 'varchar', length: 16 },
    price_vc: { type: 'bigint', default: 0 },
    trial_tokens: { type: 'bigint', default: 0 },
    trial_minutes: { type: 'bigint', default: 0 },
    upgrade_notes: { type: 'text', default: '' },
    current_version: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One immutable declared version of an offer. 一个商品不可变的已声明版本。 */
export interface PluginVersionEntity {
  readonly offer_name: string
  readonly version: string
  readonly tools_json: string
  readonly skills_json: string
  readonly permissions_json: string
  readonly compatibility_json: string
  readonly known_issues_json: string
  readonly changes: string
  readonly issues_json: string
  readonly test_evidence_json: string
  readonly token_cost: number
  readonly published_by: string
  readonly upgrade_advice: string
  readonly create_time: number
}

/** The `game_plugin_version` table, append-only and keyed by (offer, version). `game_plugin_version` 表，只追加，以（商品，版本）为键。 */
export const PluginVersionSchema = new EntitySchema<PluginVersionEntity>({
  name: 'GamePluginVersion',
  tableName: 'game_plugin_version',
  columns: {
    offer_name: { type: 'varchar', length: 200, primary: true },
    version: { type: 'varchar', length: 64, primary: true },
    tools_json: { type: 'text', default: '[]' },
    skills_json: { type: 'text', default: '[]' },
    permissions_json: { type: 'text', default: '{}' },
    compatibility_json: { type: 'text', default: '{}' },
    known_issues_json: { type: 'text', default: '[]' },
    changes: { type: 'text', default: '' },
    issues_json: { type: 'text', default: '[]' },
    test_evidence_json: { type: 'text', default: '[]' },
    token_cost: { type: 'bigint', default: 0 },
    published_by: { type: 'varchar', length: 64 },
    upgrade_advice: { type: 'text', default: '' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One person's explicit claim to author one package. 一个人对一个包名的显式作者声明。 */
export interface AuthorClaimEntity {
  readonly package_name: string
  readonly person_id: string
  /** pending / verified / rejected. 待认证 / 已认证 / 已拒绝。 */
  readonly status: string
  readonly evidence: string
  readonly verified_by: string
  readonly verified_at: number
  readonly create_time: number
  readonly update_time: number
}

/** The `game_author_claim` table: one claim per package, only operator verification counts. `game_author_claim` 表：每包一条声明，只有 operator 认证才生效。 */
export const AuthorClaimSchema = new EntitySchema<AuthorClaimEntity>({
  name: 'GameAuthorClaim',
  tableName: 'game_author_claim',
  columns: {
    package_name: { type: 'varchar', length: 200, primary: true },
    person_id: { type: 'varchar', length: 64 },
    status: { type: 'varchar', length: 16 },
    evidence: { type: 'text', default: '' },
    verified_by: { type: 'varchar', length: 64, default: '' },
    verified_at: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One learned skill row from a licensed plugin version. 一行来自已授权插件版本的已学技能。 */
export interface PluginSkillEntity {
  readonly person_id: string
  readonly skill_id: string
  readonly level: number
  /** The package/version the skill came from; empty for migration-era rows. 技能来源的包/版本；迁移期行可为空。 */
  readonly source_plugin: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_skill` table, replacing the equipment-era skill slots. `game_skill` 表，替代装备时代的技能槽。 */
export const PluginSkillSchema = new EntitySchema<PluginSkillEntity>({
  name: 'GamePluginSkill',
  tableName: 'game_skill',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    skill_id: { type: 'varchar', length: 64, primary: true },
    level: { type: 'bigint', default: 1 },
    source_plugin: { type: 'varchar', length: 200, default: '' },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})
