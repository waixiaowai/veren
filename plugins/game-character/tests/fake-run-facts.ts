/**
 * A recording fake of the kernel facts port for character unit tests: it proves run ownership
 * without a kernel by letting a test attach a run, its goal creator and its plugin facts, and
 * lets the forged-fact cases attach facts that deliberately do not match the report.
 *
 * 角色单测用的内核事实端口 fake：不必启动内核即可证明运行归属——测试可挂上一个运行、其目标创建者与插件事实，
 * 伪造事实的用例也可故意挂上不匹配的事实。
 *
 * @module @veren/game-character/tests/fake-run-facts
 */

import type { RunFactPort, RunFactRun } from '../src/run-facts.ts'

/** How one attached run proves the reported offer version. 一个挂上的运行如何证明所报商品版本。 */
export type RunFactMode = 'pluginRun' | 'pluginScope'

/** One in-memory kernel facts port. 一个内存内核事实端口。 */
export class FakeRunFacts implements RunFactPort {
  private readonly runs = new Map<string, RunFactRun>()
  private readonly goals = new Map<string, string>()
  private readonly facts = new Map<string, Map<string, Readonly<Record<string, unknown>>>>()

  /**
   * Attach one owned run: goal creator plus the plugin fact that names this person/offer/version.
   * 挂上一个被拥有的运行：目标创建者加上点名此人/商品/版本的那条插件事实。
   * @param runId - the run id.
   * @param owner - the goal creator and plugin-run person.
   * @param offerName - the reported offer.
   * @param version - the reported version.
   * @param mode - which kernel fact proves the ownership (`pluginRun`, else `pluginScope` installed).
   */
  attach(runId: string, owner: string, offerName: string, version: string, mode: RunFactMode = 'pluginRun'): void {
    const goalId = `goal:${runId}`
    this.runs.set(runId, { goalId, state: 'completed' })
    this.goals.set(goalId, owner)
    if (mode === 'pluginRun') {
      this.setFact(runId, 'run.pluginRun', {
        kind: 'trial', runKey: `run-key:${runId}`, personId: owner, offerName, version, workspace: `ws:${runId}`,
      })
      return
    }
    this.setFact(runId, 'run.pluginScope', {
      runId, personId: owner, installed: [{ packageName: offerName, version, tools: ['render_pdf'] }],
    })
  }

  /** Overwrite one fact on a run, for the forged-fact cases. 覆盖某运行的一条事实，供伪造事实用例使用。 */
  setFact(runId: string, kind: string, payload: Readonly<Record<string, unknown>>): void {
    const facts = this.facts.get(runId) ?? new Map<string, Readonly<Record<string, unknown>>>()
    facts.set(kind, payload)
    this.facts.set(runId, facts)
  }

  /** Remove one run, so a report can name a run that does not exist. 移除一个运行，使反馈可以点名不存在的运行。 */
  removeRun(runId: string): void {
    const run = this.runs.get(runId)
    if (run !== undefined) this.goals.delete(run.goalId)
    this.runs.delete(runId)
    this.facts.delete(runId)
  }

  /** @inheritdoc */
  async run(runId: string): Promise<RunFactRun | undefined> {
    return this.runs.get(runId)
  }

  /** @inheritdoc */
  async goalCreatedBy(goalId: string): Promise<string | undefined> {
    return this.goals.get(goalId)
  }

  /** @inheritdoc */
  async lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined> {
    return this.facts.get(runId)?.get(kind)
  }
}
