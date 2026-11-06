/**
 * The test harness: one real SQLite data source registered as `ctx.verenOrm`, and
 * one economy service composed on top of it exactly the way a deployment composes
 * them. Nothing is mocked, so every spec exercises the same posting, table and
 * transaction code the host would run.
 *
 * 测试基座：一个真实 SQLite 数据源注册为 `ctx.verenOrm`，以及按部署同样方式组合在其上的经济
 * 服务。没有任何 mock，因此每个用例跑的都是宿主会跑的同一份记账、表与事务代码。
 *
 * @module @veren/economy/tests/support/harness
 */

import { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import '../../../../packages/orm/src/driver/sqlite.ts'
import { asAccountId, asControllerId, asPersonId, type AccountId, type Party } from '@veren/economy-domain'
import { ECONOMY_ENTITIES } from '@veren/economy-store'
import EconomyService from '../../src/index.ts'
import type { EconomyConfig } from '../../src/config.ts'
import { accountOf, issue } from '../../src/ledger.ts'
import type { EconomyRuntime } from '../../src/runtime.ts'

/** One booted economy, ready to be driven. 一个已启动、可直接驱动的经济系统。 */
export interface Harness {
  readonly ctx: Context
  readonly economy: EconomyService
  readonly source: DataSource
  readonly runtime: EconomyRuntime
  /** Tear everything down in reverse order. 逆序拆除一切。 */
  dispose(): Promise<void>
}

/**
 * Boot one isolated economy over an in-memory database.
 * @param overrides - configuration overrides for the case.
 * @returns the harness.
 */
export async function boot(overrides: Partial<EconomyConfig> = {}): Promise<Harness> {
  const source = new DataSource({ type: 'sqlite', entities: [...ECONOMY_ENTITIES], synchronize: true })
  await source.initialize()
  const ctx = new Context()
  const ormFiber = ctx.plugin(ormPlugin as never, { dataSource: source, autoInitialize: false } as never)
  await ormFiber.await()
  const economyFiber = ctx.plugin(EconomyService as never, { autoSync: false, ...overrides } as never)
  await economyFiber.await()
  const economy = ctx.economy
  return {
    ctx,
    economy,
    source,
    runtime: economy.runtime,
    dispose: async (): Promise<void> => {
      await economyFiber.dispose()
      await ormFiber.dispose()
      await source.destroy()
    },
  }
}

/**
 * Build one independent party from a short name.
 * @param name - the party's short name.
 * @returns the party.
 */
export function party(name: string): Party {
  return { personId: asPersonId(`person_${name}`), controllerId: asControllerId(`ctrl_${name}`) }
}

/**
 * Build a second person sharing another party's controller; the economy must
 * recognise it as the same controlling subject.
 * @param name - the sibling's short name.
 * @param controller - the shared controller.
 * @returns the sibling.
 */
export function sibling(name: string, controller: Party): Party {
  return { personId: asPersonId(`person_${name}`), controllerId: controller.controllerId }
}

/**
 * Give one party the starter budget its controller receives once.
 * @param harness - the harness.
 * @param who - the party.
 * @returns the party's account id.
 */
export async function fundWithStarter(harness: Harness, who: Party): Promise<AccountId> {
  return await harness.economy.ledger.grantStarter({ personId: who.personId, controllerId: who.controllerId })
}

/**
 * Mint test money into one party's account so a spec can set up a scenario.
 * Production code never exposes issuance through the public service.
 * @param harness - the harness.
 * @param who - the party.
 * @param amount - the amount to issue.
 * @returns the account id.
 */
export async function credit(harness: Harness, who: Party, amount: number): Promise<AccountId> {
  const accountId = await accountOf(harness.runtime, {
    ownerKind: 'person', ownerId: who.personId, controllerId: who.controllerId,
  })
  await issue(harness.runtime, {
    accountId, amount, businessKey: `test:issue:${String(who.personId)}:${String(amount)}:${String(Math.random())}`,
    kind: 'mint', referenceId: 'test',
  })
  return accountId
}

/**
 * Read one party's balance.
 * @param harness - the harness.
 * @param who - the party.
 * @returns the available and held buckets.
 */
export async function balanceOf(harness: Harness, who: Party): Promise<{ available: number; held: number }> {
  const accountId = await accountOf(harness.runtime, {
    ownerKind: 'person', ownerId: who.personId, controllerId: who.controllerId,
  })
  return await harness.economy.ledger.balance({ accountId: asAccountId(accountId) })
}

/**
 * Capture the stable code of a rejected call.
 * @param run - the call expected to fail.
 * @returns the error code, or `undefined` when it did not fail.
 */
export async function errorCodeOf(run: Promise<unknown>): Promise<string | undefined> {
  try {
    await run
    return undefined
  } catch (error: unknown) {
    return (error as { readonly code?: string }).code
  }
}
