/**
 * The ledger-facing API: accounts, balances, issuance and the supply check.
 *
 * These are the calls a page or a tool makes when it needs to show or open an
 * account. None of them can move money directly — money movement belongs to the
 * business modules, which go through the same posting primitive.
 *
 * 面向账本的 API：账户、余额、发行与供应检查。
 *
 * 这些是页面或工具在展示、开户时调用的接口。它们都不能直接移动资金——资金移动属于业务模块，
 * 走同一套记账原语。
 *
 * @module @veren/economy/api-ledger
 */

import type { AccountId, Balances } from '@veren/economy-domain'
import { accountOf, balancesOf, issue, supplyOf } from './ledger.ts'
import type { OwnerRef } from './types.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The ledger API surface. 账本 API 面。 */
export interface LedgerApi {
  /** Resolve or create one owner's account. 解析或创建一个所有者的账户。 */
  account(input: OwnerRef): Promise<AccountId>
  /** Read one account's two buckets. 读一个账户的两个桶。 */
  balance(input: { readonly accountId: AccountId }): Promise<Balances>
  /** Grant the starter budget to a new controlling subject. 给新控制主体发放起始预算。 */
  grantStarter(input: { readonly personId: string; readonly controllerId: string }): Promise<AccountId>
  /** Read the whole supply. 读全量供应。 */
  supply(): Promise<number>
  /**
   * List the person identities that already hold an account (id and controller
   * only — never a balance). The panel uses it as a subject picker so an operator
   * can find the identity to view without typing opaque ids.
   *
   * 列出已有账户的人身份（只含 id 与控制主体，绝不含余额）。面板用它做主体选择器，运营者取号查看时不必手打
   * 不透明 id。
   */
  directory(): Promise<readonly DirectoryEntry[]>
}

/**
 * Build the ledger API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export interface DirectoryEntry {
  readonly personId: string
  readonly controllerId: string
}

/**
 * The ledger HTTP API bound to one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function ledgerApi(runtime: EconomyRuntime): LedgerApi {
  return {
    account: async input => await accountOf(runtime, input),
    balance: async input => await balancesOf(runtime, input.accountId),
    grantStarter: async input => {
      const accountId = await accountOf(runtime, {
        ownerKind: 'person', ownerId: input.personId, controllerId: input.controllerId,
      })
      const businessKey = `starter:${input.controllerId}`
      const existing = await runtime.repos.transactions.findOneBy({ business_key: businessKey })
      if (existing === undefined && runtime.config.starterBudget > 0) {
        await issue(runtime, {
          accountId, amount: runtime.config.starterBudget, businessKey, kind: 'mint', referenceId: input.controllerId,
        })
      }
      return accountId
    },
    supply: async () => await supplyOf(runtime),
    directory: async () => (await runtime.repos.accounts.find())
      .filter(account => account.owner_kind === 'person')
      .map(account => ({ personId: account.owner_id, controllerId: account.controller_id })),
  }
}
