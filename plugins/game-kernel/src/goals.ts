/**
 * Goal persistence: draft creation, idempotent activation, stopping and the two
 * ways a goal closes. Nothing here schedules work; a goal is only the budget,
 * acceptance and stop conditions a run must honour.
 *
 * 目标持久化：草稿创建、幂等激活、停止，以及目标关闭的两种方式。这里不调度任何工作；目标只是运行必须遵守的
 * 预算、验收项与停止条件。
 *
 * @module @veren/game-kernel/goals
 */

import type { DataSource, EntityManager } from '@veren/orm'
import { GoalSchema, RunEventSchema, RunSchema, type GoalEntity, type RunEntity } from './entities.ts'
import { toGoal, toRun } from './rows.ts'
import { KernelError } from './states.ts'
import { transactionWithin } from './kernel-transactions.ts'
import type { CreateGoalInput } from './types.ts'
import type { GoalRow, RunRow } from './types.ts'

/** The goal book over one data source. 建在一个数据源上的目标簿。 */
export class GoalBook {
  /**
   * @param source - the data source that carries the goal and run tables.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number,
    readonly newId: (prefix: string) => string,
  ) {}

  /**
   * Create one draft goal.
   * @param input - the requested goal.
   * @returns the stored goal.
   */
  async create(input: CreateGoalInput): Promise<GoalRow> {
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

  /**
   * Read one goal.
   * @param goalId - the goal identity.
   * @returns the goal, or undefined.
   */
  async read(goalId: string): Promise<GoalRow | undefined> {
    const row = await this.source.manager.getRepository(GoalSchema).findOneBy({ id: goalId })
    return row === undefined ? undefined : toGoal(row)
  }

  /**
   * Activate one goal and create one queued run, idempotently: an existing queued
   * run is returned as-is, and every activation re-opens a goal a failed run closed.
   * 激活目标并创建一个排队运行（幂等）：已存在的排队运行原样返回；每次激活都会重新打开因失败运行而关闭的目标。
   * @param goalId - the goal to activate.
   * @returns its queued run.
   */
  async activate(goalId: string): Promise<RunRow> {
    return await transactionWithin(this.source, async manager => {
      const goals = manager.getRepository(GoalSchema)
      const runs = manager.getRepository(RunSchema)
      const goal = await goals.findOneBy({ id: goalId })
      if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
      if (goal.status === 'stopped') throw new KernelError('GAME_GOAL_STOPPED', `goal ${goalId} is stopped`)
      const now = this.now()
      const openGoal: GoalEntity = goal.status === 'active' ? goal : { ...goal, status: 'active', update_time: now }
      const existing = await runs.findOneBy({ goal_id: goalId, state: 'queued' })
      if (existing !== undefined) {
        if (goal.status !== 'active') await goals.save(openGoal)
        return toRun(existing)
      }
      const row: RunEntity = {
        id: this.newId('run'), goal_id: goalId, goal_revision: goal.revision, state: 'queued',
        attempt: 0, lease_until: 0, session_id: '', idempotency_key: `${goalId}:${this.newId('run')}`,
        last_error: '', evidence_json: [], next_attempt_at: 0, snapshot_json: '', plan_json: '',
        create_time: now, update_time: now,
      }
      await goals.save(openGoal)
      await runs.save(row)
      await manager.getRepository(RunEventSchema).save({
        id: this.newId('runevent'), run_id: row.id, kind: 'run.queued', payload: 'activated', create_time: now,
      })
      return toRun(row)
    })
  }

  /**
   * Mark one goal stopped; no new claims are allowed afterwards. A repeated stop is
   * idempotent. Whether a completed goal may be stopped is decided by the kernel, which
   * refuses it unless a delivery is still pending and can be cancelled.
   * 标记目标为已停止；此后不再领取新运行。重复停止幂等。已完成目标能否停止由内核决定：
   * 除非仍有可取消的待投递行，否则内核拒绝。
   * @param goalId - the goal to stop.
   * @returns the stopped goal.
   */
  async setStopped(goalId: string): Promise<GoalRow> {
    const goal = await this.read(goalId)
    if (goal === undefined) throw new KernelError('GAME_NOT_FOUND', `no goal ${goalId}`)
    if (goal.status === 'stopped') return goal
    const next: GoalEntity = {
      id: goal.id, title: goal.title, description: goal.description, acceptance_json: goal.acceptance,
      budget_vc: goal.budgetVc, budget_tokens: goal.budgetTokens,
      stop_conditions_json: JSON.stringify(goal.stopConditions), status: 'stopped', revision: goal.revision,
      created_by: goal.createdBy, workspace: goal.workspace, metadata_json: JSON.stringify(goal.metadata),
      create_time: goal.createTime, update_time: this.now(),
    }
    await this.source.manager.getRepository(GoalSchema).save(next)
    return toGoal(next)
  }

  /**
   * Record the acceptance items a run must prove, inside the caller's transaction.
   * @param manager - the transaction that also writes the run.
   * @param goalId - the goal whose acceptance is replaced.
   * @param acceptance - the acceptance items resolved by the planner.
   */
  async saveAcceptance(manager: EntityManager, goalId: string, acceptance: readonly string[]): Promise<void> {
    const goals = manager.getRepository(GoalSchema)
    const goal = await goals.findOneBy({ id: goalId })
    if (goal !== undefined) await goals.save({ ...goal, acceptance_json: acceptance, update_time: this.now() })
  }

  /**
   * Close one active goal once its trailing run of failures reaches the threshold,
   * or once every run it may start has already been leased.
   * 连续失败达到阈值或可启动的运行已全部领取后关闭活动目标。
   * @param goalId - the goal that just failed a run.
   * @param runs - the goal's runs, oldest first.
   * @param maxAttempts - the attempt cap the kernel enforces.
   */
  async closeIfFailed(goalId: string, runs: readonly RunRow[], maxAttempts: number): Promise<void> {
    const goal = await this.read(goalId)
    if (goal === undefined || goal.status !== 'active') return
    const threshold = goal.stopConditions.maxConsecutiveFailures
    if (threshold > 0) {
      const trailing = runs.filter(run => !['queued', 'leased'].includes(run.state)).reverse()
      let consecutive = 0
      for (const run of trailing) {
        if (run.state !== 'failed') break
        consecutive += 1
      }
      if (consecutive >= threshold) { await this.close(goalId); return }
    }
    if (goal.stopConditions.maxRuns > 0 && runs.filter(run => run.attempt >= maxAttempts).length >= goal.stopConditions.maxRuns) {
      await this.close(goalId)
    }
  }

  /**
   * Mark one goal failed, which is also how `maxRuns` exhaustion is recorded.
   * @param goalId - the goal to close.
   */
  async close(goalId: string): Promise<void> {
    const row = await this.source.manager.getRepository(GoalSchema).findOneBy({ id: goalId })
    if (row === undefined) return
    await this.source.manager.getRepository(GoalSchema).save({ ...row, status: 'failed', update_time: this.now() })
  }
}
