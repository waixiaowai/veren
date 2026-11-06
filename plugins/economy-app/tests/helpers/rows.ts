/**
 * 测试夹具的行工厂：从应用真实导出的行类型出发，用 `Partial` 覆盖只改需要的那几项，
 * 因此后端实体加字段时这里不会悄悄漂移（类型检查会失败）。
 *
 * Test-fixture row factories: they start from the row types the app really
 * exports and override only the fields a case cares about with `Partial`, so a
 * backend entity field addition fails type checking instead of drifting silently.
 * @module @veren/economy-app/tests/helpers/rows
 */
import { asAccountId, asTransactionId } from '@veren/economy-domain'
import type {
  AllowanceRow, BalanceRow, BudgetViewRow, CraftRow, DeliveryRow, HealthRow, LicenseRow, ListingRow, OrderRow,
  ParametersRow, PriceReferenceRow, ProposalRow, QuestRow, QuoteRow, ReceiptRow, SettlementRow, UsageRow,
} from '../../src/types.ts'

/** 一条任务行 / one quest row */
export function questRow(overrides: Partial<QuestRow> = {}): QuestRow {
  return {
    id: 'q-1', publisher_id: 'p-1', publisher_controller: 'c-1', title: '示例任务', body: '任务说明',
    requirements: [], acceptance: ['可运行的测试通过'], required_assets: [], reward: 100, hold_id: 'h-1',
    status: 'open', task_id: null, claimant_id: null, claimant_controller: null, expires_at: null,
    idempotency_key: 'key-q-1', revision: 1, create_time: 1_700_000_000_000, update_time: 1_700_000_000_000,
    ...overrides,
  }
}

/** 一条目录行 / one listing row */
export function listingRow(overrides: Partial<ListingRow> = {}): ListingRow {
  return {
    id: 'l-1', kind: 'tool', author_id: 'p-2', author_controller: 'c-2', title: '示例道具', summary: '摘要',
    dependencies: [], price: 80, license_mode: 'permanent', license_uses: null, status: 'visible',
    current_version_id: 'v-1', create_time: 1_700_000_000_000, update_time: 1_700_000_000_000,
    ...overrides,
  }
}

/** 一条授权行 / one license row */
export function licenseRow(overrides: Partial<LicenseRow> = {}): LicenseRow {
  return {
    id: 'lic-1', owner_id: 'p-1', owner_controller: 'c-1', kind: 'tool', listing_id: 'l-1', version_id: 'v-1',
    order_id: 'o-1', mode: 'uses', remaining_uses: 3, expires_at: null, status: 'active',
    create_time: 1_700_000_000_000, update_time: 1_700_000_000_000,
    ...overrides,
  }
}

/** 一张生产单行 / one production-order row */
export function craftRow(overrides: Partial<CraftRow> = {}): CraftRow {
  return {
    id: 'c-1', author_id: 'p-1', author_controller: 'c-1', kind: 'tool', title: '示例作品', artifact_ref: 'file://x',
    dependencies: [], test_evidence: ['自测通过'], status: 'draft', review_fee: 0, price: 50, license_mode: 'permanent',
    license_uses: null, transaction_id: null, reviewer_id: null, version_id: null, reject_reason: null,
    idempotency_key: 'key-c-1', create_time: 1_700_000_000_000, update_time: 1_700_000_000_000,
    ...overrides,
  }
}

/** 一份报价 / one quote */
export function quoteRow(overrides: Partial<QuoteRow> = {}): QuoteRow {
  return { listingId: 'l-1', versionId: 'v-1', price: 80, fee: 2, total: 82, expiresAt: 1_700_000_300_000, related: false, ...overrides }
}

/** 一笔订单 / one order */
export function orderRow(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: 'o-1', buyer_id: 'p-1', buyer_controller: 'c-1', listing_id: 'l-1', version_id: 'v-1', price: 80, fee: 2,
    total: 82, status: 'granted', idempotency_key: 'key-o-1', transaction_id: 't-1',
    create_time: 1_700_000_000_000, update_time: 1_700_000_000_000,
    ...overrides,
  }
}

/** 一条交付 / one delivery */
export function deliveryRow(overrides: Partial<DeliveryRow> = {}): DeliveryRow {
  return {
    id: 'd-1', quest_id: 'q-1', claimant_id: 'p-1', summary: '已完成', artifacts: ['file://out'], evidence: ['测试截图'],
    create_time: 1_700_000_000_000, ...overrides,
  }
}

/** 一次结算视图 / one settlement view */
export function settlementRow(overrides: Partial<SettlementRow> = {}): SettlementRow {
  return { questId: 'q-1', status: 'paid', verdict: 'approved', transactionId: 't-1', reason: '验收通过', ...overrides }
}

/** 一份价格参考 / one price reference */
export function priceReferenceRow(overrides: Partial<PriceReferenceRow> = {}): PriceReferenceRow {
  return { samples: 2, median: 80, relatedExcluded: 0, ...overrides }
}

/** 一份余额 / one balance */
export function balanceRow(overrides: Partial<BalanceRow> = {}): BalanceRow {
  return { available: 900, held: 100, ...overrides }
}

/** 一份预算视图 / one budget view */
export function budgetViewRow(overrides: Partial<BudgetViewRow> = {}): BudgetViewRow {
  return {
    personId: 'p-1',
    account: asAccountId('a-1'),
    allowance: { vcLimit: 500, modelTokenLimit: 50_000, requiresApprovalAbove: 200, period: 'day', expiresAt: null },
    usage: { reported: true, usage: { uncachedInputTokens: 10, outputTokens: 20, cacheReadTokens: 5, cacheWriteTokens: 5 } },
    ...overrides,
  }
}

/** 一份额度行 / one allowance row */
export function allowanceRow(overrides: Partial<AllowanceRow> = {}): AllowanceRow {
  return {
    id: 'al-1', user_id: 'p-1', person_id: 'p-2', vc_limit: 500, model_token_limit: 50_000,
    requires_approval_above: 200, period: 'day', expires_at: null,
    create_time: 1_700_000_000_000, update_time: 1_700_000_000_000, ...overrides,
  }
}

/** 一条用量行 / one usage row */
export function usageRow(overrides: Partial<UsageRow> = {}): UsageRow {
  return {
    id: 'u-1', owner_id: 'p-1', session_id: 's-1', quest_id: null, uncached_input_tokens: 10, output_tokens: 20,
    cache_read_tokens: 5, cache_write_tokens: 5, reported: true, create_time: 1_700_000_000_000, ...overrides,
  }
}

/** 一份转账收据 / one transfer receipt */
export function receiptRow(overrides: Partial<ReceiptRow> = {}): ReceiptRow {
  return {
    transactionId: asTransactionId('t-1'),
    businessKey: 'fund:key-1',
    balances: [
      { accountId: asAccountId('a-1'), available: 800, held: 0 },
      { accountId: asAccountId('a-2'), available: 200, held: 0 },
    ],
    ...overrides,
  }
}

/** 一套已发布参数 / one published parameter set */
export function parametersRow(overrides: Partial<ParametersRow> = {}): ParametersRow {
  return {
    id: 'params-1', version: 1, market_fee_bps: 200, craft_review_fee: 20, starter_budget: 1000,
    updated_by: 'system', create_time: 1_700_000_000_000, ...overrides,
  }
}

/** 一份聚合健康 / one aggregate health snapshot */
export function healthRow(overrides: Partial<HealthRow> = {}): HealthRow {
  return {
    supply: 1_000, recycleBalance: 20, quests: { open: 1 }, ordersGranted: 1, relatedOrders: 0,
    settledRewards: 100, disputes: 0, modelTokens: 40, unreportedUsageCalls: 0, ...overrides,
  }
}

/** 一条提议行 / one proposal row */
export function proposalRow(overrides: Partial<ProposalRow> = {}): ProposalRow {
  return {
    id: 'n-1', reference_kind: 'quest', reference_id: 'q-1', revision: 1, proposer_id: 'p-1',
    proposer_controller: 'c-1', body: '把奖励降到 80', amount: 80, status: 'open',
    create_time: 1_700_000_000_000, decided_at: null, ...overrides,
  }
}
