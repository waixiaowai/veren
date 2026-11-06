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
  AccountSchema, ApprovalSchema, BaselineSchema, CandidateSchema, ConnectorSchema, ConsumptionSchema,
  CraftSchema, DeliverySchema, EntrySchema, ExplorationSchema, HoldSchema, LicenseSchema, ListingSchema,
  NegotiationSchema, NicheSchema, OrderSchema, ParametersSchema, QuestSchema, ReputationSchema,
  SettlementSchema, SessionBindingSchema, OperatorReadSchema, TransactionSchema, TrialSchema, UsageSchema, VersionSchema, AllowanceSchema,
} from '@veren/economy-store'
import type {
  EconomyAccountEntity, EconomyApprovalEntity, EconomyAllowanceEntity, EconomyBaselineEntity,
  EconomyCandidateEntity, EconomyConnectorEntity, EconomyConsumptionEntity, EconomyCraftEntity,
  EconomyDeliveryEntity, EconomyEntryEntity, EconomyExplorationEntity, EconomyHoldEntity,
  EconomyLicenseEntity, EconomyListingEntity, EconomyNegotiationEntity, EconomyNicheEntity,
  EconomyOrderEntity, EconomyParametersEntity, EconomyQuestEntity, EconomyReputationEntity,
  EconomySessionBindingEntity, EconomySettlementEntity, EconomyTransactionEntity, EconomyTrialEntity, EconomyUsageEntity,
  EconomyVersionEntity, EconomyOperatorReadEntity,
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
  readonly sessionBindings: Repository<EconomySessionBindingEntity>
  readonly operatorReads: Repository<EconomyOperatorReadEntity>
  readonly niches: Repository<EconomyNicheEntity>
  readonly candidates: Repository<EconomyCandidateEntity>
  readonly trials: Repository<EconomyTrialEntity>
  readonly baselines: Repository<EconomyBaselineEntity>
  readonly connectors: Repository<EconomyConnectorEntity>
  readonly explorations: Repository<EconomyExplorationEntity>
}

/**
 * Collect every repository from one manager.
 * @param manager - the data source manager or a transaction manager.
 * @returns the repository set.
 */
export function repositoriesOf(manager: EntityManager): EconomyRepos {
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
    sessionBindings: manager.getRepository(SessionBindingSchema),
    operatorReads: manager.getRepository(OperatorReadSchema),
    niches: manager.getRepository(NicheSchema),
    candidates: manager.getRepository(CandidateSchema),
    trials: manager.getRepository(TrialSchema),
    baselines: manager.getRepository(BaselineSchema),
    connectors: manager.getRepository(ConnectorSchema),
    explorations: manager.getRepository(ExplorationSchema),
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
  /** The tail of the serialised write chain. 串行写链的队尾。 */
  private chain: Promise<void> = Promise.resolve()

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
    return repositoriesOf(this.source.manager)
  }

  /**
   * Run one callback inside a data-source transaction, serialised behind every
   * earlier write.
   *
   * The money modules decide from a read and then write; letting two of those
   * interleave on one connection produces "cannot start a transaction within a
   * transaction" instead of a second honest refusal. One FIFO chain makes the
   * second caller observe the first caller's committed result, which is exactly
   * the idempotency the ledger promises.
   *
   * 在数据源事务里运行回调，并排在此前每一次写之后。
   *
   * 资金模块先读后写；让两个这样的操作在同一条连接上交错，会得到「事务中不能开启事务」而不是
   * 第二次诚实的拒绝。一条 FIFO 链让第二个调用方观察到第一个已提交的结果，这正是账本承诺的幂等。
   * @param run - the callback receiving the transaction manager.
   * @returns the callback's result.
   */
  async transaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T> {
    const previous = this.chain
    let release!: () => void
    this.chain = new Promise<void>(resolve => { release = resolve })
    try {
      await previous
      return await this.source.transaction(run)
    } finally {
      release()
    }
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
