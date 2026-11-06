/**
 * 假经济服务面：实现应用真实 `EconomyFace` 的全部窄方法，记录每次调用，并允许
 * 按方法名注入结构化失败——页面四态与工具结构化拒绝都靠它驱动，不启动数据库。
 *
 * The fake economy face: implements every narrow method of the app's real
 * `EconomyFace`, records each call, and lets a test inject a structured failure by
 * method name — the page four states and the tools' structured refusals are
 * driven through it without starting a database.
 * @module @veren/economy-app/tests/helpers/fake-economy
 */
import { economyError } from '@veren/economy-domain'
import type {
  AllowanceRow, BalanceRow, BudgetViewRow, CraftRow, DeliveryRow, EconomyFace, HealthRow, LicenseRow, ListingRow,
  OrderRow, ParametersRow, PriceReferenceRow, ProposalRow, QuestRow, QuoteRow, ReceiptRow, SettlementRow, UsageRow,
} from '../../src/types.ts'
import {
  allowanceRow, balanceRow, budgetViewRow, craftRow, deliveryRow, healthRow, licenseRow, listingRow, orderRow,
  parametersRow, priceReferenceRow, proposalRow, questRow, quoteRow, receiptRow, settlementRow, usageRow,
} from './rows.ts'

/** 假服务的可变状态（测试直接改需要的那几项）/ the fake's mutable state */
export interface FakeState {
  quests: QuestRow[]
  delivery: DeliveryRow | undefined
  settlement: SettlementRow | undefined
  listings: ListingRow[]
  references: Map<string, PriceReferenceRow>
  quote: QuoteRow
  order: OrderRow
  licenses: LicenseRow[]
  crafts: CraftRow[]
  parameters: ParametersRow
  health: HealthRow
  budget: BudgetViewRow
  balances: Map<string, BalanceRow>
  allowance: AllowanceRow
  usage: UsageRow
  receipt: ReceiptRow
  proposal: ProposalRow
  reviewedQuest: QuestRow
}

/** 假服务 / the fake service */
export interface FakeEconomy {
  readonly face: EconomyFace
  readonly state: FakeState
  /** 已记录的方法名（`组.方法`）/ recorded method names (`group.method`) */
  readonly calls: string[]
  /** 让某方法下次调用抛结构化错误 / make one method throw a structured error */
  fail(method: string, error: Error): void
  /** 清空调用记录 / clear the call log */
  clearCalls(): void
}

/** 缺记录的默认任务 / the default quest a read falls back to */
const FOUND = (state: FakeState, questId: string): QuestRow => {
  const found = state.quests.find(quest => quest.id === questId)
  if (found !== undefined) return found
  throw economyError('notFound', `no quest ${questId}`)
}

/** 构造假服务 / build the fake service */
export function createFakeEconomy(): FakeEconomy {
  const calls: string[] = []
  const failures = new Map<string, Error>()
  const state: FakeState = {
    quests: [questRow()],
    delivery: undefined,
    settlement: undefined,
    listings: [listingRow()],
    references: new Map([['l-1', priceReferenceRow()]]),
    quote: quoteRow(),
    order: orderRow(),
    licenses: [licenseRow()],
    crafts: [craftRow()],
    parameters: parametersRow(),
    health: healthRow(),
    budget: budgetViewRow(),
    balances: new Map([['a-1', balanceRow()]]),
    allowance: allowanceRow(),
    usage: usageRow(),
    receipt: receiptRow(),
    proposal: proposalRow(),
    reviewedQuest: questRow({ id: 'q-1', status: 'open', revision: 2, reward: 80 }),
  }
  const hit = (method: string): void => {
    calls.push(method)
    const failure = failures.get(method)
    if (failure !== undefined) throw failure
  }
  const face: EconomyFace = {
    ledger: {
      account: async () => { hit('ledger.account'); return state.budget.account },
      balance: async input => { hit('ledger.balance'); return state.balances.get(input.accountId) ?? balanceRow() },
    },
    quests: {
      list: async () => { hit('quests.list'); return state.quests },
      read: async input => { hit('quests.read'); return FOUND(state, input.questId) },
      deliveryOf: async input => { hit('quests.deliveryOf'); void input; return state.delivery },
      publish: async input => {
        hit('quests.publish')
        return questRow({ id: 'q-new', title: input.title, publisher_id: input.publisher.personId, reward: input.reward })
      },
      claim: async input => {
        hit('quests.claim')
        return questRow({ id: input.questId, status: 'claimed', claimant_id: input.claimant.personId })
      },
      submit: async input => {
        hit('quests.submit')
        return deliveryRow({ quest_id: input.questId, claimant_id: input.actor.personId, summary: input.summary })
      },
      settle: async input => { hit('quests.settle'); return settlementRow({ questId: input.questId, verdict: input.verdict }) },
      settlement: async input => { hit('quests.settlement'); void input; return state.settlement },
      cancel: async input => { hit('quests.cancel'); return questRow({ id: input.questId, status: 'refunded' }) },
    },
    market: {
      search: async () => { hit('market.search'); return state.listings },
      quote: async input => { hit('market.quote'); return { ...state.quote, listingId: input.listingId } },
      buy: async input => { hit('market.buy'); return { ...state.order, idempotency_key: input.idempotencyKey } },
      priceReference: async input => {
        hit('market.priceReference')
        return state.references.get(input.listingId) ?? priceReferenceRow({ samples: 0, median: null })
      },
    },
    rights: {
      list: async () => { hit('rights.list'); return state.licenses },
      consume: async input => {
        hit('rights.consume')
        return licenseRow({ id: input.licenseId, remaining_uses: 2 })
      },
    },
    crafts: {
      list: async () => { hit('crafts.list'); return state.crafts },
      create: async input => {
        hit('crafts.create')
        return craftRow({ id: 'c-new', title: input.title, price: input.price, artifact_ref: input.artifactRef })
      },
      fund: async input => { hit('crafts.fund'); return craftRow({ id: input.craftId, status: 'funded', review_fee: 20 }) },
      advance: async input => { hit('crafts.advance'); return craftRow({ id: input.craftId, status: input.to }) },
      review: async input => {
        hit('crafts.review')
        return craftRow({ id: input.craftId, status: input.verdict === 'approve' ? 'published' : 'rejected' })
      },
    },
    patron: {
      budget: async () => { hit('patron.budget'); return state.budget },
      setAllowance: async () => { hit('patron.setAllowance'); return state.allowance },
      fund: async () => { hit('patron.fund'); return state.receipt },
      recordUsage: async () => { hit('patron.recordUsage'); return state.usage },
    },
    policy: {
      health: async () => { hit('policy.health'); return state.health },
      parameters: async () => { hit('policy.parameters'); return state.parameters },
    },
    social: {
      propose: async () => { hit('social.propose'); return state.proposal },
      decide: async input => {
        hit('social.decide')
        return { ...state.proposal, status: input.accepted ? 'accepted' : 'rejected' }
      },
      apply: async () => { hit('social.apply'); return state.reviewedQuest },
    },
  }
  return {
    face, state, calls,
    fail: (method, error) => { failures.set(method, error) },
    clearCalls: () => { calls.length = 0 },
  }
}
