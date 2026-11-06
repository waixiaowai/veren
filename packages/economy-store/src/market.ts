/**
 * Market tables: listings, their immutable versions, orders, licenses and uses.
 *
 * A version row is never updated; a fix publishes a new version and leaves the
 * sold one exactly as it was. An order snapshots price, fee, total and version,
 * so a later price change cannot rewrite history. The license bound to an order
 * is unique per order-and-version, which is what makes "pay once, get one grant"
 * structural rather than a retry convention.
 *
 * 市场表：目录条目、其不可变版本、订单、授权与使用记录。
 *
 * 版本行永不更新；修复发布新版本，已售版本原样保留。订单快照价格、手续费、总价与版本，
 * 因此之后的改价无法改写历史。订单与版本共同绑定唯一授权，「付一次、得一份」因此是结构性
 * 的，而不是重试约定。
 *
 * @module @veren/economy-store/market
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, body, code, counter, createdColumn, index, optionalCode, optionalMoney, stringList, unique } from './columns.ts'

/** One sellable catalog entry. 一条可售目录条目。 */
export interface EconomyListingEntity {
  id: string
  /** `tool` or `skill`. 道具或技能。 */
  kind: string
  author_id: string
  author_controller: string
  title: string
  summary: string
  dependencies: readonly string[]
  /** The author's price in VC, excluding fees. 作者的 VC 报价，不含手续费。 */
  price: number
  /** `permanent`, `uses` or `duration`: the license terms a buyer receives. 买方获得的授权方式。 */
  license_mode: string
  /** The use count a counted license grants; null for other modes. 次数型授权授予的次数；其他方式为空。 */
  license_uses: number | null
  /** `visible`, `hidden` or `delisted`. 可见、隐藏或已下架。 */
  status: string
  current_version_id: string | null
  create_time: number
  update_time: number
}

/** The `economy_listings` table. `economy_listings` 表。 */
export const ListingSchema = new EntitySchema<EconomyListingEntity>({
  name: 'EconomyListing',
  tableName: 'economy_listings',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: code(8),
    author_id: code(64),
    author_controller: code(64),
    title: code(200),
    summary: body(),
    dependencies: stringList(),
    price: counter(),
    license_mode: code(16),
    license_uses: optionalMoney(),
    status: code(16),
    current_version_id: optionalCode(64),
    ...auditColumns(),
  },
  indices: [
    index('economy_listings_author', ['author_id']),
    index('economy_listings_status', ['status']),
  ],
})

/** One immutable published version of a listing. 目录条目的一个不可变已发布版本。 */
export interface EconomyVersionEntity {
  id: string
  listing_id: string
  label: string
  /** Where the artifact lives; the economy never stores the binary itself. 产物位置；经济系统不存二进制本身。 */
  artifact_ref: string
  content_hash: string
  create_time: number
}

/** The `economy_versions` table; append-only. `economy_versions` 表；只追加。 */
export const VersionSchema = new EntitySchema<EconomyVersionEntity>({
  name: 'EconomyVersion',
  tableName: 'economy_versions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    listing_id: code(64),
    label: code(32),
    artifact_ref: code(512),
    content_hash: code(128),
    create_time: createdColumn(),
  },
  indices: [
    unique('economy_versions_label_uq', ['listing_id', 'label']),
    index('economy_versions_listing', ['listing_id']),
  ],
})

/** One purchase order. 一笔购买订单。 */
export interface EconomyOrderEntity {
  id: string
  buyer_id: string
  buyer_controller: string
  listing_id: string
  version_id: string
  /** The author price snapshot. 作者价格快照。 */
  price: number
  /** The platform fee snapshot. 平台手续费快照。 */
  fee: number
  /** What the buyer paid exactly. 买方实际支付总额。 */
  total: number
  /** A state from `ORDER_STATUSES`. `ORDER_STATUSES` 中的状态。 */
  status: string
  idempotency_key: string
  transaction_id: string | null
  create_time: number
  update_time: number
}

/** The `economy_orders` table; the unique key makes a refresh a retry, not a second charge. `economy_orders` 表。 */
export const OrderSchema = new EntitySchema<EconomyOrderEntity>({
  name: 'EconomyOrder',
  tableName: 'economy_orders',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    buyer_id: code(64),
    buyer_controller: code(64),
    listing_id: code(64),
    version_id: code(64),
    price: counter(),
    fee: counter(),
    total: counter(),
    status: code(16),
    idempotency_key: code(160),
    transaction_id: optionalCode(64),
    ...auditColumns(),
  },
  indices: [
    unique('economy_orders_key_uq', ['idempotency_key']),
    index('economy_orders_buyer', ['buyer_id']),
    index('economy_orders_listing', ['listing_id']),
  ],
})

/** One license granting a fixed version to one owner. 授予某个所有者固定版本的一份授权。 */
export interface EconomyLicenseEntity {
  id: string
  owner_id: string
  owner_controller: string
  /** `tool` or `skill`. 道具或技能。 */
  kind: string
  listing_id: string
  version_id: string
  order_id: string
  /** `permanent`, `uses` or `duration`. 永久、次数或期限。 */
  mode: string
  remaining_uses: number | null
  expires_at: number | null
  /** `active`, `exhausted` or `revoked`. 有效、已用完或已撤销。 */
  status: string
  create_time: number
  update_time: number
}

/** The `economy_licenses` table; one license per order-and-version. `economy_licenses` 表；每订单每版本一份授权。 */
export const LicenseSchema = new EntitySchema<EconomyLicenseEntity>({
  name: 'EconomyLicense',
  tableName: 'economy_licenses',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner_id: code(64),
    owner_controller: code(64),
    kind: code(8),
    listing_id: code(64),
    version_id: code(64),
    order_id: code(64),
    mode: code(16),
    remaining_uses: optionalMoney(),
    expires_at: optionalMoney(),
    status: code(16),
    ...auditColumns(),
  },
  indices: [
    unique('economy_licenses_order_uq', ['order_id', 'version_id']),
    index('economy_licenses_owner', ['owner_id']),
  ],
})

/** One consumed use of a counted license. 次数型授权的一次使用记录。 */
export interface EconomyConsumptionEntity {
  id: string
  license_id: string
  /** The execution that consumed it; unique, so a retry consumes once. 消费它的执行 id；唯一，因此重试只扣一次。 */
  execution_id: string
  create_time: number
}

/** The `economy_consumptions` table. `economy_consumptions` 表。 */
export const ConsumptionSchema = new EntitySchema<EconomyConsumptionEntity>({
  name: 'EconomyConsumption',
  tableName: 'economy_consumptions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    license_id: code(64),
    execution_id: code(160),
    create_time: createdColumn(),
  },
  indices: [
    unique('economy_consumptions_exec_uq', ['execution_id']),
    index('economy_consumptions_license', ['license_id']),
  ],
})
