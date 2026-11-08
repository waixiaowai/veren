/**
 * The port through which the character side reads kernel facts. Feedback may only be filed
 * against a run the reporter really owns, so the report path asks this port for the run, its
 * goal owner and the run's plugin facts instead of trusting the request body. The deployment
 * implements it over the optional `ctx.gameKernel`; unit tests use a fake. Without a wired
 * port a report fails loud with 503, never silently skipping the ownership proof.
 *
 * 角色侧读取内核事实的端口。反馈只能针对报告者真实拥有的运行提交，因此上报路径通过本端口查询运行、目标属主与
 * 运行的插件事实，而不是相信请求体。部署用可选的 `ctx.gameKernel` 实现；单测用 fake。未接线时上报以 503
 * 明确失败，绝不静默跳过归属证明。
 *
 * @module @veren/game-character/run-facts
 */

/** The kernel's run shape this port needs. 本端口需要的内核运行形状。 */
export interface RunFactRun {
  readonly goalId: string
  readonly state: string
}

/** The kernel's goal shape this port needs. 本端口需要的内核目标形状。 */
export interface RunFactGoal {
  readonly createdBy: string
}

/** The facts port the feedback ownership check reads. 反馈归属校验读取的事实端口。 */
export interface RunFactPort {
  /** Read one run, or undefined when it does not exist. 读一个运行；不存在则为 undefined。 */
  run(runId: string): Promise<RunFactRun | undefined>
  /** Read the creator of one goal, or undefined when it does not exist. 读一个目标的创建者；不存在则为 undefined。 */
  goalCreatedBy(goalId: string): Promise<string | undefined>
  /** Read the last fact of one kind the kernel recorded for a run, if any. 读内核为某运行记录的某类最后一条事实（若有）。 */
  lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined>
}

/** The structural kernel surface this adapter reads, so character never imports kernel code. 本适配器读取的结构化内核面，使 character 不依赖内核代码。 */
export interface KernelFactsSource {
  run(runId: string): Promise<RunFactRun | undefined>
  goal(goalId: string): Promise<RunFactGoal | undefined>
  lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined>
}

/** The deployment adapter over `ctx.gameKernel`: the kernel is the only authority on run ownership. 建在 `ctx.gameKernel` 上的部署适配器：内核是运行归属的唯一权威。 */
export class KernelRunFacts implements RunFactPort {
  /** @param kernel - the kernel face, read through its public `run`/`goal`/`lastFact` methods. */
  constructor(private readonly kernel: KernelFactsSource) {}

  /** @inheritdoc */
  async run(runId: string): Promise<RunFactRun | undefined> {
    const row = await this.kernel.run(runId)
    return row === undefined ? undefined : { goalId: row.goalId, state: row.state }
  }

  /** @inheritdoc */
  async goalCreatedBy(goalId: string): Promise<string | undefined> {
    return (await this.kernel.goal(goalId))?.createdBy
  }

  /** @inheritdoc */
  async lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined> {
    return await this.kernel.lastFact(runId, kind)
  }
}
