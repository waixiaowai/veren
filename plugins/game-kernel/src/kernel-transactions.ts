/**
 * Kernel write serialization: one data source has one transaction queue, so two concurrent kernel
 * operations can never start a second `BEGIN` on the single SQLite connection. Every query runner
 * the ORM acquires has its transaction boundary routed through that queue — repository saves open
 * their own implicit transactions too, so guarding only explicit `manager.transaction` calls would
 * miss them. A call made while the same async context already runs a kernel transaction fails loud
 * with `GAME_NESTED_TRANSACTION` instead of deadlocking. Two connections to the same file keep
 * independent queues because the gate is keyed by the data source instance.
 *
 * 内核写串行化：一个数据源一条事务队列，因此两个并发内核操作绝不可能在单条 SQLite 连接上开始第二个 `BEGIN`。
 * ORM 获取的每个 query runner 的事务边界都经过该队列——仓储保存也会开自己的隐式事务，只守护显式
 * `manager.transaction` 会漏掉它们。同一异步上下文已在内核事务中再次申请事务，会以 `GAME_NESTED_TRANSACTION`
 * 明确失败而不是死锁。同一文件的两条连接按数据源实例分键，因此各有独立队列。
 *
 * @module @veren/game-kernel/kernel-transactions
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import type { DataSource, EntityManager, QueryRunner } from '@veren/orm'
import { KernelError } from './states.ts'

/** The queue and reentrancy marker of one data source. 一个数据源的队列与重入标记。 */
interface KernelGate {
  /** The tail of the write queue; resolved once the running write settled. 写入队列尾部；当前写入结束后解析。 */
  tail: Promise<void>
  /** Marks the async context of one running transaction. 标记一个正在运行事务的异步上下文。 */
  inside: AsyncLocalStorage<boolean>
  /** Whether the query-runner guard was already installed. 是否已安装 query-runner 守卫。 */
  installed: boolean
}

/** The gates, one per data source instance. 门，每个数据源实例一个。 */
const GATES = new WeakMap<DataSource, KernelGate>()

/** Read or create the gate of one data source. 读取或创建某数据源的门。 */
function gateOf(source: DataSource): KernelGate {
  const existing = GATES.get(source)
  if (existing !== undefined) return existing
  const gate: KernelGate = { tail: Promise.resolve(), inside: new AsyncLocalStorage<boolean>(), installed: false }
  GATES.set(source, gate)
  return gate
}

/** Queue one transaction boundary behind the previous one; resolves with its release. 把一个事务边界排在上一个之后；解析为其释放函数。 */
async function acquire(gate: KernelGate): Promise<() => void> {
  const previous = gate.tail
  let release: () => void = () => {}
  gate.tail = new Promise<void>(resolve => { release = resolve })
  await previous
  return release
}

/** The queue slot one guarded runner currently holds. 一个受守护 runner 当前持有的队列槽。 */
interface HeldGate {
  release: (() => void) | undefined
}

/** Release the queue slot a runner holds, if any. 释放 runner 持有的队列槽（若有）。 */
function releaseGate(held: HeldGate): void {
  const done = held.release
  held.release = undefined
  done?.()
}

/** Guard one query runner's transaction boundaries against concurrent BEGIN. 守护一个 query runner 的事务边界，避免并发 BEGIN。 */
function guardRunner(gate: KernelGate, runner: QueryRunner): QueryRunner {
  const held: HeldGate = { release: undefined }
  guardStart(gate, runner, held)
  guardSettlement(runner, held)
  return runner
}

/** Queue a runner's `startTransaction` unless this async context already owns the queue. 让 runner 的 `startTransaction` 排队，除非本异步上下文已持有队列。 */
function guardStart(gate: KernelGate, runner: QueryRunner, held: HeldGate): void {
  const start = runner.startTransaction.bind(runner)
  runner.startTransaction = async isolation => {
    if (gate.inside.getStore() === true) return await start(isolation)
    held.release = await acquire(gate)
    try {
      return await start(isolation)
    } catch (error: unknown) {
      releaseGate(held)
      throw error
    }
  }
}

/** Release the queue slot on commit, rollback and release. 在提交、回滚与释放时归还队列槽。 */
function guardSettlement(runner: QueryRunner, held: HeldGate): void {
  const commit = runner.commitTransaction.bind(runner)
  const rollback = runner.rollbackTransaction.bind(runner)
  const release = runner.release.bind(runner)
  runner.commitTransaction = async () => { try { return await commit() } finally { releaseGate(held) } }
  runner.rollbackTransaction = async () => { try { return await rollback() } finally { releaseGate(held) } }
  runner.release = async () => { try { return await release() } finally { releaseGate(held) } }
}
/**
 * Route every query runner of one data source through the shared queue; idempotent per source.
 * 让一个数据源的全部 query runner 经过共享队列；每个数据源只安装一次，幂等。
 * @param source - the data source whose runners are guarded.
 */
export function installTransactionGuard(source: DataSource): void {
  const gate = gateOf(source)
  if (gate.installed) return
  gate.installed = true
  const original = source.createQueryRunner.bind(source)
  source.createQueryRunner = (): QueryRunner => guardRunner(gate, original())
}

/**
 * Run one kernel write inside the single serialized transaction of its data source. A call made
 * while the same async context already runs a kernel transaction is refused as a nested one.
 * 在数据源唯一串行事务内运行一次内核写。若同一异步上下文已在内核事务中再次调用，则以嵌套事务拒绝。
 * @param source - the data source that owns the queue.
 * @param run - the transaction body.
 * @returns the transaction body's value.
 * @throws KernelError with code `GAME_NESTED_TRANSACTION` when called inside another transaction.
 */
export async function transactionWithin<T>(
  source: DataSource, run: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  const gate = gateOf(source)
  if (gate.inside.getStore() === true) {
    throw new KernelError('GAME_NESTED_TRANSACTION', 'a kernel transaction cannot nest another kernel transaction')
  }
  const release = await acquire(gate)
  try {
    return await gate.inside.run(true, async () => await source.manager.transaction(run))
  } finally {
    release()
  }
}
