/**
 * The game kernel: goals and runs are the only scheduling truth, and every move
 * is a persisted, append-only fact.
 *
 * Nothing here calls a model. `tick` claims one eligible run, asks the injected
 * worker to start real execution, and confirms the dispatch; observation and
 * verification are separate transitions driven by real host events. A restart
 * loses only in-memory promises, never the queue: a leased run whose lease
 * expired is reclaimed as a new attempt.
 *
 * 游戏内核：目标与运行是唯一调度真相，每次移动都是持久、只追加的事实。
 *
 * 这里不调用模型。`tick` 只领取一个满足条件的运行，请注入的 worker 启动真实执行并确认投递；
 * 观察与验收由真实宿主事件驱动，是独立的状态转移。重启只丢进程内 Promise，不会丢队列：租约过期的
 * 运行会作为新尝试被重领。
 *
 * @module @veren/game-kernel/kernel
 */

import { randomUUID } from 'node:crypto'
import type { DataSource, EntityManager } from '@veren/orm'
import { GoalSchema, RunEventSchema, RunSchema, type GoalEntity, type RunEntity } from './entities.ts'
import { KernelError, assertTransition, isTerminal } from './states.ts'
import {
  DEFAULT_KERNEL_CONFIG,
  type GoalRow, type KernelConfig, type RunRow, type RunState, type StopConditions,
  type Verifier, type Worker,
} from './types.ts'

/** What a caller supplies to create one goal. 创建目标时调用方提供的内容。 */
export interface CreateGoalInput {
  readonly title: string
  readonly description: string
  readonly acceptance: readonly string[]
  readonly budgetVc?: number
  readonly budgetTokens?: number
  readonly stopConditions?: Partial<StopConditions>
  readonly createdBy: string
  readonly workspace?: string
  readonly metadata?: Readonly<Record<string, string>>
}

/** What one tick produced. 一次 tick 的结果。 */
export type TickResult =
  | { readonly kind: 'idle' }
  | { readonly kind: 'dispatched'; readonly run: RunRow }
  | { readonly kind: 'failed'; readonly runId: string; readonly error: string }

/** Map one goal row onto the public shape. 把目标行映射为公开形状。 */
function toGoal(row: GoalEntity): GoalRow {
  return {
    id: row.id, title: row.title, description: row.description, acceptance: row.acceptance_json,
    budgetVc: Number(row.budget_vc), budgetTokens: Number(row.budget_tokens),
    stopConditions: JSON.parse(row.stop_conditions_json) as StopConditions,
    status: row.status as GoalRow['status'], revision: Number(row.revision), createdBy: row.created_by,
    workspace: row.workspace, metadata: row.metadata_json === '' ? {} : JSON.parse(row.metadata_json) as Record<string, string>,
    createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/** Map one run row onto the public shape. 把运行行映射为公开形状。 */
function toRun(row: RunEntity): RunRow {
  return {
    id: row.id, goalId: row.goal_id, goalRevision: Number(row.goal_revision),
    state: row.state as RunState, attempt: Number(row.attempt), leaseUntil: Number(row.lease_until),
    sessionId: row.session_id, idempotencyKey: row.idempotency_key, lastError: row.last_error,
    evidence: row.evidence_json, createTime: Number(row.create_time), updateTime: Number(row.update_time),
  }
}

/** The kernel over one data source. 建在一个数据源上的内核。 */
export class GameKernel {
  /**
   * @param source - the data source that carries the kernel entities.
   * @param config - lease and attempt limits.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly config: KernelConfig = DEFAULT_KERNEL_CONFIG,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /**
   * Run one callback inside a transaction on the shared connection.
   * @param run - the callback.
   * @returns the callback result.
   */
  private async inTransaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T> {
    return await this.source.manager.transaction(run)
  }

  /** Create one draft goal. 创建一个草稿目标。 */
  async createGoal(input: CreateGoalInput): Promise<GoalRow> {
    if (input.title.trim() === '') throw new KernelError('GAME_NOT_FOUND', 'a goal needs a title')
    if (input.acceptance.length === 0) throw new KernelError('GAME_NOT_FOUND', 'a goal needs acceptance items')
    const now = this.now()
    const row: GoalEntity = {
      id: this.newId('goal'), title: input.title, description: input.description,
      acceptance_json: input.acceptance, budget_vc: input.budgetVc ?? 0, budget_tokens: input.budgetTokens ?? 0,
      stop_conditions_json: JSON.stringify({
        maxRuns: input.stopConditions?.maxRuns ?? 0,
        maxConsecutiveFailures: input.stopConditions?.maxConsecutiveFailures ?? 3,
      }),
      status: 'draft', revision: 1, created_by: input.createdBy, workspace: input.workspace ?? '',
      metadata_json: JSON.stringify(input.metadata ?? {}),
      create_time: now, update_time: now,
    }
    await this.source.manager.getRepository(GoalSchema).save(row)
    return toGoal(row)
  }

  /** Read one goal, or undefined. 读一个目标。 */
  async goal(goalId: string): Promise<GoalRow | undefined> {
    const row = await this.source.manager.getRepository(GoalSchema).findOneBy({ id: goalId })
    return row === undefined ? undefined : toGoal(row)
  }

  /** Read one run, or undefined. 读一次运行。 */
  async run(runId: string): Promise<RunRow | undefined> {
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ id: runId })
    return row === undefined ? undefined : toRun(row)
  }

  /** List one goal's runs, oldest first. 列一个目标运行。 */
  async runsOf(goalId: string): Promise<readonly RunRow[]> {
    const rows = await this.source.manager.getRepository(RunSchema).findBy({ goal_id: goalId })
    return rows.map(toRun).sort((left, right) => left.createTime - right.createTime)
  }

  /** List one run's append-only events. 列一次运行的只追加事件。 */
  async eventsOf(runId: string): Promise<readonly { readonly kind: string; readonly createTime: number }[]> {
    const rows = await this.source.manager.getRepository(RunEventSchema).findBy({ run_id: runId })
    return rows.map(row => ({ kind: row.kind, createTime: Number(row.create_time) }))
  }

  /** Activate one goal and create its first queued run, idempotently. 激活目标并创建首个排队运行（幂等）。 */
  async activateGoal(goalId: string): Promise<RunRow> {
    return await this.inTransaction(async manager => {
      const goals = manager.getRepository(GoalSchema)
      const runs = manager.getRepository(RunSchema)
      const goal = await goals.findOneBy({ id: goalId })
      if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
      if (goal.status === 'stopped' || goal.status === 'failed') {
        throw new KernelError('GAME_GOAL_STOPPED', `goal ${goalId} is ${goal.status}`)
      }
      const key = `goal:${goalId}:rev:${String(goal.revision)}`
      const existing = await runs.findOneBy({ idempotency_key: key })
      if (existing !== undefined) return toRun(existing)
      const now = this.now()
      if (goal.status !== 'active') {
        await goals.save({ ...goal, status: 'active', update_time: now })
      }
      const row: RunEntity = {
        id: this.newId('run'), goal_id: goalId, goal_revision: goal.revision, state: 'queued',
        attempt: 0, lease_until: 0, session_id: '', idempotency_key: key, last_error: '',
        evidence_json: [], create_time: now, update_time: now,
      }
      await runs.save(row)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: row.id, kind: 'run.queued', payload: 'activated', create_time: now,
      })
      return toRun(row)
    })
  }

  /** Stop one goal; no new claims are allowed afterwards. 停止目标；此后不再领取新运行。 */
  async stopGoal(goalId: string, reason: string): Promise<GoalRow> {
    const goal = await this.goal(goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
    const now = this.now()
    const next: GoalEntity = {
      id: goal.id, title: goal.title, description: goal.description, acceptance_json: goal.acceptance,
      budget_vc: goal.budgetVc, budget_tokens: goal.budgetTokens,
      stop_conditions_json: JSON.stringify(goal.stopConditions), status: 'stopped', revision: goal.revision,
      created_by: goal.createdBy, workspace: goal.workspace, metadata_json: JSON.stringify(goal.metadata),
      create_time: goal.createTime, update_time: now,
    }
    await this.source.manager.getRepository(GoalSchema).save(next)
    for (const run of await this.runsOf(goalId)) {
      if (run.state === 'queued' || run.state === 'waiting' || run.state === 'retryable') {
        await this.move(run.id, 'stopped', { last_error: reason })
      }
    }
    return toGoal(next)
  }

  /** Claim one eligible run, incrementing its attempt and granting a lease. 领取一个可运行，递增尝试并授予租约。 */
  async claimNextEligible(): Promise<RunRow | undefined> {
    return await this.inTransaction(async manager => {
      const now = this.now()
      const runs = manager.getRepository(RunSchema)
      const goals = manager.getRepository(GoalSchema)
      const rows = await runs.find()
      const candidates = rows
        .filter(row => this.eligible(row, now))
        .sort((left, right) => Number(left.create_time) - Number(right.create_time))
      for (const row of candidates) {
        const goal = await goals.findOneBy({ id: row.goal_id })
        if (goal === undefined || goal.status !== 'active') continue
        const next: RunEntity = {
          ...row, state: 'leased', attempt: Number(row.attempt) + 1,
          lease_until: now + this.config.leaseMs, update_time: now,
        }
        await runs.save(next)
        await manager.getRepository(RunEventSchema).save({
          id: this.newId('runevent'), run_id: row.id, kind: 'run.leased',
          payload: `attempt ${String(next.attempt)}`, create_time: now,
        })
        return toRun(next)
      }
      return undefined
    })
  }

  /** Whether one row may be claimed now. 某行现在是否可领取。 */
  private eligible(row: RunEntity, now: number): boolean {
    const attempt = Number(row.attempt)
    if (row.state === 'leased') return Number(row.lease_until) <= now && attempt < this.config.maxAttempts
    if (row.state === 'queued' || row.state === 'retryable') return attempt < this.config.maxAttempts
    return false
  }

  /** Claim one run, dispatch it through the worker and confirm it. 领取一个运行，经 worker 投递并确认。 */
  async tick(worker: Worker): Promise<TickResult> {
    const run = await this.claimNextEligible()
    if (run === undefined) return { kind: 'idle' }
    const goal = await this.goal(run.goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${run.goalId}`)
    try {
      const { sessionId } = await worker.dispatch({ run, goal })
      return { kind: 'dispatched', run: await this.markDispatched(run.id, sessionId) }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      if (run.attempt >= this.config.maxAttempts) {
        await this.move(run.id, 'failed', { last_error: message })
      } else {
        await this.move(run.id, 'retryable', { last_error: message })
      }
      return { kind: 'failed', runId: run.id, error: message }
    }
  }

  /** Record that a real session now owns this run. 记录真实会话已接手该运行。 */
  async markDispatched(runId: string, sessionId: string): Promise<RunRow> {
    return await this.move(runId, 'dispatched', { session_id: sessionId })
  }

  /** Record that the session reported work in progress. 记录会话报告工作进行中。 */
  async markObserving(runId: string): Promise<RunRow> {
    return await this.move(runId, 'observing', {})
  }

  /** Record that observation ended and verification began. 记录观察结束、进入验收。 */
  async markVerifying(runId: string): Promise<RunRow> {
    return await this.move(runId, 'verifying', {})
  }

  /** Complete once, carrying the observed evidence; repeating is idempotent. 只完成一次并带上观察证据；重复调用幂等。 */
  async complete(runId: string, evidence: readonly string[]): Promise<RunRow> {
    return await this.inTransaction(async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      if (row.state === 'completed') return toRun(row)
      if (isTerminal(row.state as RunState)) {
        throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${row.state}`)
      }
      assertTransition(row.state as RunState, 'completed')
      const now = this.now()
      const next: RunEntity = { ...row, state: 'completed', evidence_json: evidence, update_time: now }
      await runs.save(next)
      const goals = manager.getRepository(GoalSchema)
      const goal = await goals.findOneBy({ id: row.goal_id })
      if (goal !== undefined && goal.status === 'active') {
        await goals.save({ ...goal, status: 'completed', update_time: now })
      }
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: 'run.completed',
        payload: JSON.stringify({ evidence }), create_time: now,
      })
      return toRun(next)
    })
  }

  /** Fail one run with a recorded reason, stopping the goal when its failure budget is spent. 以记录的原因使运行失败；失败预算耗尽时停止目标。 */
  async fail(runId: string, reason: string): Promise<RunRow> {
    const run = await this.move(runId, 'failed', { last_error: reason })
    await this.stopAfterFailures(run.goalId)
    return run
  }

  /** Stop one active goal after enough consecutive failed runs. 连续失败足够多后停止活动目标。 */
  private async stopAfterFailures(goalId: string): Promise<void> {
    const goal = await this.goal(goalId)
    if (goal === undefined || goal.status !== 'active') return
    const threshold = goal.stopConditions.maxConsecutiveFailures
    if (threshold <= 0) return
    const failed = (await this.runsIn(['failed'])).filter(run => run.goalId === goalId)
    if (failed.length < threshold) return
    const row = await this.source.manager.getRepository(GoalSchema).findOneBy({ id: goalId })
    if (row === undefined) return
    await this.source.manager.getRepository(GoalSchema).save({
      ...row, status: 'failed', update_time: this.now(),
    })
  }

  /** Park one run until input, approval or a dependency arrives. 让运行等待输入、批准或依赖。 */
  async wait(runId: string, reason: string): Promise<RunRow> {
    return await this.move(runId, 'waiting', { last_error: reason })
  }

  /** Stop one run explicitly. 显式停止一次运行。 */
  async stop(runId: string, reason: string): Promise<RunRow> {
    return await this.move(runId, 'stopped', { last_error: reason })
  }

  /** List every run in the given states. 列出处于给定状态的运行。 */
  async runsIn(states: readonly RunState[]): Promise<readonly RunRow[]> {
    const rows = await this.source.manager.getRepository(RunSchema).find()
    return rows.filter(row => states.includes(row.state as RunState)).map(toRun)
  }

  /** Park one run for another attempt after its session disappeared. 会话消失后让运行转入重试。 */
  async retry(runId: string, reason: string): Promise<RunRow> {
    return await this.move(runId, 'retryable', { last_error: reason })
  }

  /** Read the run a host session belongs to, when it is one of ours. 读某个宿主会话所属的运行。 */
  async runBySession(sessionId: string): Promise<RunRow | undefined> {
    if (sessionId === '') return undefined
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ session_id: sessionId })
    return row === undefined ? undefined : toRun(row)
  }

  /** Fail every retryable run that already spent its attempts. 把已耗尽尝试次数的重试运行显式判失败。 */
  async reapExhausted(): Promise<number> {
    const rows = await this.runsIn(['retryable'])
    let failed = 0
    for (const row of rows) {
      if (row.attempt >= this.config.maxAttempts) {
        await this.fail(row.id, `attempts exhausted (${String(row.attempt)}/${String(this.config.maxAttempts)})`)
        failed += 1
      }
    }
    return failed
  }

  /** Verify one observing run through the injected verifier. 经注入的验收器验收一个运行。 */
  async verify(runId: string, verifier: Verifier): Promise<{ readonly passed: boolean; readonly run: RunRow }> {
    const run = await this.run(runId)
    if (run === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
    const goal = await this.goal(run.goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${run.goalId}`)
    const result = await verifier.verify({ run, goal })
    return result.passed
      ? { passed: true, run: await this.complete(runId, result.evidence) }
      : { passed: false, run: await this.fail(runId, 'verification failed') }
  }

  /**
   * Move one run and append its event in the same transaction.
   * @param runId - the run.
   * @param to - the requested state.
   * @param patch - the fields recorded with the transition.
   * @returns the moved run.
   */
  private async move(runId: string, to: RunState, patch: Partial<RunEntity>): Promise<RunRow> {
    return await this.inTransaction(async manager => {
      const runs = manager.getRepository(RunSchema)
      const row = await runs.findOneBy({ id: runId })
      if (row === undefined) throw new KernelError('GAME_NOT_FOUND', `no run ${runId}`)
      const from = row.state as RunState
      if (isTerminal(from)) throw new KernelError('GAME_RUN_TERMINAL', `run ${runId} is ${from}`)
      assertTransition(from, to)
      const now = this.now()
      const next: RunEntity = { ...row, ...patch, state: to, update_time: now }
      await runs.save(next)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: runId, kind: `run.${to}`,
        payload: patch.last_error ?? '', create_time: now,
      })
      return toRun(next)
    })
  }
}
