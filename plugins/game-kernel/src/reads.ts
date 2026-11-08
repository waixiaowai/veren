/**
 * Run reads and the append-only fact log: the queries every other module uses to
 * reconstruct what the queue looks like without touching storage directly.
 *
 * 运行读取与只追加事实日志：其它模块据此重建队列现状，而无需直接接触存储。
 *
 * @module @veren/game-kernel/reads
 */

import type { DataSource } from '@veren/orm'
import { RunEventSchema, RunSchema } from './entities.ts'
import { toRun } from './rows.ts'
import type { RunRow, RunState } from './types.ts'

/** The run reads over one data source. 建在一个数据源上的运行读取面。 */
export class RunReads {
  /**
   * @param source - the data source that carries the run tables.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number,
    readonly newId: (prefix: string) => string,
  ) {}

  /**
   * Read one run.
   * @param runId - the run identity.
   * @returns the run, or undefined.
   */
  async read(runId: string): Promise<RunRow | undefined> {
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ id: runId })
    return row === undefined ? undefined : toRun(row)
  }

  /**
   * List one goal's runs, oldest first.
   * @param goalId - the owning goal.
   * @returns its runs.
   */
  async ofGoal(goalId: string): Promise<readonly RunRow[]> {
    const rows = await this.source.manager.getRepository(RunSchema).findBy({ goal_id: goalId })
    return rows.map(toRun).sort((left, right) => left.createTime - right.createTime)
  }

  /**
   * List every run in the given states.
   * @param states - the states to include.
   * @returns the matching runs.
   */
  async inStates(states: readonly RunState[]): Promise<readonly RunRow[]> {
    const rows = await this.source.manager.getRepository(RunSchema).find()
    return rows.filter(row => states.includes(row.state as RunState)).map(toRun)
  }

  /**
   * Read the run a host session belongs to, when it is one of ours.
   * @param sessionId - the host session identity.
   * @returns the run, or undefined when no run owns the session.
   */
  async bySession(sessionId: string): Promise<RunRow | undefined> {
    if (sessionId === '') return undefined
    const row = await this.source.manager.getRepository(RunSchema).findOneBy({ session_id: sessionId })
    return row === undefined ? undefined : toRun(row)
  }

  /**
   * List one run's append-only events.
   * @param runId - the run whose facts are read.
   * @returns one entry per recorded kind and time.
   */
  async eventsOf(runId: string): Promise<readonly { readonly kind: string; readonly createTime: number }[]> {
    const rows = await this.source.manager.getRepository(RunEventSchema).findBy({ run_id: runId })
    return rows.map(row => ({ kind: row.kind, createTime: Number(row.create_time) }))
  }

  /**
   * Append one fact about a run that must survive a restart.
   * @param runId - the run the fact belongs to.
   * @param kind - a short stable event kind, such as `run.toolScope`.
   * @param payload - the serialized fact.
   */
  async recordFact(runId: string, kind: string, payload: string): Promise<void> {
    await this.source.manager.getRepository(RunEventSchema).save({
      id: this.newId('runevent'), run_id: runId, kind, payload, create_time: this.now(),
    })
  }

  /**
   * Read the last fact of one kind for a run, whether or not the process restarted.
   * @param runId - the run to read.
   * @param kind - the event kind recorded by {@link recordFact}.
   * @returns the parsed payload, or undefined when the run never recorded one.
   */
  async lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined> {
    const rows = await this.source.manager.getRepository(RunEventSchema).findBy({ run_id: runId, kind })
    const latest = rows.sort((left, right) => Number(left.create_time) - Number(right.create_time)).pop()
    if (latest === undefined || latest.payload.trim() === '') return undefined
    try {
      const parsed: unknown = JSON.parse(latest.payload)
      return typeof parsed === 'object' && parsed !== null ? parsed as Readonly<Record<string, unknown>> : undefined
    } catch {
      return undefined
    }
  }
}
