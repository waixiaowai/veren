/**
 * The runtime dependencies every economy module shares: the host data source,
 * the resolved configuration, the clock and id factory, and the one fixed system
 * account.
 *
 * Modules receive this object instead of reaching for a Cordis context, which
 * keeps each of them a plain function group testable with a bare SQLite data
 * source. The system recycle account is created at activation and looked up here
 * so no module ever invents a second place money is burned.
 *
 * 每个经济模块共用的运行时依赖：宿主数据源、已解析配置、时钟与 id 工厂，以及唯一的固定系统账户。
 *
 * 模块接收该对象而不是去抓 Cordis 上下文，因此每个模块都是可用裸 SQLite 数据源测试的普通函数组。
 * 系统回收账户在激活时创建并从这里取用，任何模块都不会另造一个烧钱的位置。
 *
 * @module @veren/economy/runtime
 */

import { randomUUID } from 'node:crypto'
import type { DataSource, EntityManager, Repository } from '@veren/orm'
import { asAccountId, economyError, type AccountId } from '@veren/economy-domain'
import {
  AccountSchema, ApprovalSchema, ConsumptionSchema, CraftSchema, DeliverySchema, EntrySchema, HoldSchema,
  LicenseSchema, ListingSchema, NegotiationSchema, OrderSchema, ParametersSchema, QuestSchema, ReputationSchema,
  SettlementSchema, TransactionSchema, UsageSchema, VersionSchema, AllowanceSchema,
} from '@veren/economy-store'
import type {
  EconomyAccountEntity, EconomyApprovalEntity, EconomyAllowanceEntity, EconomyConsumptionEntity,
  EconomyCraftEntity, EconomyDeliveryEntity, EconomyEntryEntity, EconomyHoldEntity, EconomyLicenseEntity,
  EconomyListingEntity, EconomyNegotiationEntity, EconomyOrderEntity, EconomyParametersEntity,
  EconomyQuestEntity, EconomyReputationEntity, EconomySettlementEntity, EconomyTransactionEntity,
  EconomyUsageEntity, EconomyVersionEntity,
} from '@veren/economy-store'
import type { EconomyConfig } from './config.ts'

/** The repositories one module works through. 一个模块使用的仓储集合。 */
export interface EconomyRepos {
  readonly accounts: Repository<EconomyAccountEntity>
  readonly transactions: Repository<EconomyTransactionEntity>
  readonly entries: Repository<EconomyEntryEntity>
  readonly holds: Repository<EconomyHoldEntity>
  readonly quests: Repository<EconomyQuestEntity>
  readonly deliveries: Repository<EconomyDeliveryEntity>
  readonly settlements: Repository<EconomySettlementEntity>
  readonly listings: Repository<EconomyListingEntity>
  readonly versions: Repository<EconomyVersionEntity>
  readonly orders: Repository<EconomyOrderEntity>
  readonly licenses: Repository<EconomyLicenseEntity>
  readonly consumptions: Repository<EconomyConsumptionEntity>
  readonly crafts: Repository<EconomyCraftEntity>
  readonly reputation: Repository<EconomyReputationEntity>
  readonly negotiations: Repository<EconomyNegotiationEntity>
  readonly allowances: Repository<EconomyAllowanceEntity>
  readonly approvals: Repository<EconomyApprovalEntity>
  readonly usage: Repository<EconomyUsageEntity>
  readonly parameters: Repository<EconomyParametersEntity>
}

/**
 * Collect every repository from one manager.
 * @param manager - the data source manager or a transaction manager.
 * @returns the repository set.
 */
export function reposOf(manager: EntityManager): EconomyRepos {
  return {
    accounts: manager.getRepository(AccountSchema),
    transactions: manager.getRepository(TransactionSchema),
    entries: manager.getRepository(EntrySchema),
    holds: manager.getRepository(HoldSchema),
    quests: manager.getRepository(QuestSchema),
    deliveries: manager.getRepository(DeliverySchema),
    settlements: manager.getRepository(SettlementSchema),
    listings: manager.getRepository(ListingSchema),
    versions: manager.getRepository(VersionSchema),
    orders: manager.getRepository(OrderSchema),
    licenses: manager.getRepository(LicenseSchema),
    consumptions: manager.getRepository(ConsumptionSchema),
    crafts: manager.getRepository(CraftSchema),
    reputation: manager.getRepository(ReputationSchema),
    negotiations: manager.getRepository(NegotiationSchema),
    allowances: manager.getRepository(AllowanceSchema),
    approvals: manager.getRepository(ApprovalSchema),
    usage: manager.getRepository(UsageSchema),
    parameters: manager.getRepository(ParametersSchema),
  }
}

/**
 * Load one account or refuse with `ECON_NOT_FOUND`.
 * @param repos - the repository set.
 * @param accountId - the account to load.
 * @returns the account row.
 */
export async function requireAccount(repos: EconomyRepos, accountId: AccountId): Promise<EconomyAccountEntity> {
  const row = await repos.accounts.findOneBy({ id: accountId })
  if (row === undefined) throw economyError('notFound', `no account ${accountId}`, { accountId })
  return row
}

/** The runtime every economy module receives. 每个经济模块接收的运行时。 */
export class EconomyRuntime {
  /** The account money is burned into; set once at activation. 资金被回收进的那个账户；激活时设置一次。 */
  private recycleAccountId: AccountId | undefined

  /**
   * @param source - the host's data source registered as `ctx.verenOrm`.
   * @param config - the resolved plugin configuration.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly config: EconomyConfig,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** The global manager. 全局管理器。 */
  get manager(): EntityManager {
    return this.source.manager
  }

  /** The repositories on the global manager. 全局管理器上的仓储。 */
  get repos(): EconomyRepos {
    return reposOf(this.source.manager)
  }

  /**
   * Run one callback inside a data-source transaction.
   * @param run - the callback receiving the transaction manager.
   * @returns the callback's result.
   */
  async transaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T> {
    return await this.source.transaction(run)
  }

  /**
   * Record the system recycle account created during activation.
   * @param accountId - the account's id.
   */
  setRecycleAccount(accountId: AccountId): void {
    this.recycleAccountId = accountId
  }

  /**
   * The system recycle account; activation always sets it before any write.
   * @returns the account id.
   * @throws Error when read before activation, which would mean a programming fault.
   */
  recycle(): AccountId {
    if (this.recycleAccountId === undefined) throw new Error('economy: the recycle account is not initialised')
    return this.recycleAccountId
  }

  /**
   * Read a fixed system account id by its owner name.
   * @param owner - the fixed owner name.
   * @returns the branded account id.
   */
  systemAccount(owner: 'system:recycle' | 'system:treasury'): AccountId {
    return asAccountId(`acct_${owner}`)
  }
}
