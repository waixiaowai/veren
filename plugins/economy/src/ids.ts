/**
 * One place that brands raw strings at the storage boundary.
 *
 * Storage rows and configuration come back as plain strings; every module needs
 * them branded. Grouping the casts here means a module never casts by hand and
 * the set of ids the economy knows is visible in one list.
 *
 * 在存储边界品牌化普通字符串的唯一位置。
 *
 * 存储行与配置回来的是普通字符串，每个模块都需要品牌化。把转型集中在这里意味着模块从不手写
 * 转型，且经济系统认识的 id 集合在一处可见。
 *
 * @module @veren/economy/ids
 */

import {
  asAccountId, asAllowanceId, asCraftId, asDeliveryId, asHoldId, asLicenseId, asListingId, asNegotiationId,
  asOrderId, asPersonId, asQuestId, asSettlementId, asTransactionId, asUserId, asVersionId,
} from '@veren/economy-domain'

/** The branded-id constructors, grouped for call sites that read rows. 品牌化 id 构造器，按读行的调用点分组。 */
export const economicIds = {
  account: asAccountId,
  transaction: asTransactionId,
  hold: asHoldId,
  quest: asQuestId,
  delivery: asDeliveryId,
  settlement: asSettlementId,
  listing: asListingId,
  version: asVersionId,
  order: asOrderId,
  license: asLicenseId,
  craft: asCraftId,
  allowance: asAllowanceId,
  negotiation: asNegotiationId,
  person: asPersonId,
  user: asUserId,
} as const
