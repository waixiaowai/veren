/**
 * The runner service: the host-side composition around the kernel.
 *
 * It owns the worker and the verifier, so a goal can be started in one call and a
 * finished session can be verified without any page operation. Everything that
 * touches real execution lives behind the kernel's injected seams.
 *
 * 运行服务：内核周围的宿主侧组合。
 *
 * 它拥有 worker 与 verifier，因此一次调用即可启动目标，已完成会话也无需页面操作即可验收。
 * 一切触及真实执行的部分都在内核注入的接缝之后。
 *
 * @module @veren/game-runner/service
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { GameCharacterService } from '@veren/game-character'
import { readBrowserSecret, verifyBrowserRequest, type HeaderMap } from '@veren/game-auth'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import type { WorkOffer } from '@veren/game-domain'
import type { CreateGoalInput, GoalRow, RunRow, TickResult } from '@veren/game-kernel'
import { HostWorker } from './host-worker.ts'
import { mountRunnerHttp } from './http.ts'
import { FileVerifier } from './verifier.ts'

/** The service name, also the property it occupies on `ctx`. 服务名，也是它在 `ctx` 上占用的属性。 */
export const name = 'gameRunner'

/** The runner configuration schema. 运行器配置 schema。 */
export interface Config {
  /** The preset a work session runs. 工作会话运行的 preset。 */
  readonly preset: string
  /** Base workspace when a goal names none. 目标未指定时的工作区。 */
  readonly cwd: string
  /** Optional provider override for work sessions. 工作会话可选的 provider 覆盖。 */
  readonly provider: string
  /** Optional model override for work sessions. 工作会话可选的 model 覆盖。 */
  readonly model: string
  /** Token required for mutating requests; empty means every write is refused. 写请求所需令牌；为空表示拒绝一切写入。 */
  readonly apiToken: string
  /** Explicit insecure dev mode: allow anonymous writes and say so in the log. 显式不安全开发模式：允许匿名写入并在日志中声明。 */
  readonly allowAnonymous: boolean
  /** Accept the DSH shell's authenticated browser cookie for writes. 接受 DSH 外壳已认证的浏览器 Cookie 写入。 */
  readonly browserSessionAuth: boolean
}

/** The schema the Loader validates. Loader 校验的 schema。 */
export const Config: z<Config> = z.object({
  preset: z.string().min(1).default('standard'),
  cwd: z.string().default(process.cwd()),
  provider: z.string().default(''),
  model: z.string().default(''),
  apiToken: z.string().default(''),
  allowAnonymous: z.boolean().default(false),
  browserSessionAuth: z.boolean().default(false),
})

/** What a caller supplies to start one goal. 启动一个目标时调用方提供的内容。 */
export interface StartGoalInput extends Omit<CreateGoalInput, 'createdBy' | 'workspace'> {
  readonly workspace?: string
  readonly createdBy?: string
}

/** What one start produced. 一次启动的结果。 */
export interface StartGoalResult {
  readonly goal: GoalRow
  readonly run: RunRow
  readonly tick: TickResult
}

/** The runner service. 运行服务。 */
export class GameRunnerService extends Service {
  /** The kernel is the one hard dependency; sessions are how a delivery is confirmed. 内核是唯一硬依赖；会话用于确认投递。 */
  static inject = ['gameKernel', 'sessions'] as const
  /** The plugin configuration schema. 插件配置 schema。 */
  static Config = Config

  private worker: HostWorker | undefined
  private readonly settings: Config
  private readonly verifying = new Set<string>()
  private browserSecret: Buffer | undefined

  /**
   * @param ctx - the owning context.
   * @param config - the plugin configuration, filled with defaults.
   */
  constructor(ctx: Context, config: Partial<Config> = {}) {
    super(ctx, name)
    this.settings = {
      preset: config.preset ?? 'standard', cwd: config.cwd ?? process.cwd(),
      provider: config.provider ?? '', model: config.model ?? '',
      apiToken: config.apiToken ?? '', allowAnonymous: config.allowAnonymous ?? false,
      browserSessionAuth: config.browserSessionAuth ?? false,
    }
  }

  /** Whether one write token may proceed; anonymous only in explicit dev mode. 一个写令牌能否通过；只有显式开发模式允许匿名。 */
  /**
   * Whether one write may proceed: a matching operator token, or — when enabled —
   * a live DSH browser-session cookie from the same authority.
   * @param token - the `x-game-token` header value.
   * @param headers - the request headers.
   * @param secure - whether the listener serves TLS.
   * @returns true only for an accepted identity.
   */
  authorize(token: string | undefined, headers: HeaderMap, secure: boolean): boolean {
    if (this.settings.allowAnonymous) return true
    if (this.settings.apiToken !== '' && token === this.settings.apiToken) return true
    if (!this.settings.browserSessionAuth || this.browserSecret === undefined) return false
    return verifyBrowserRequest({ headers, secure }, this.browserSecret)
  }

  /** The kernel this runner drives. 本运行器驱动的内核。 */
  get kernel(): Context['gameKernel']['kernel'] {
    return this.ctx.gameKernel.kernel
  }

  /** Create, activate and dispatch one goal in one call. 一次调用创建、激活并投递目标。 */
  async start(input: StartGoalInput): Promise<StartGoalResult> {
    const goal = await this.kernel.createGoal({
      ...input,
      createdBy: input.createdBy ?? 'game',
      ...input.workspace === undefined ? {} : { workspace: input.workspace },
    })
    const activated = await this.kernel.activateGoal(goal.id)
    const tick = await this.dispatch()
    const current = (await this.kernel.goal(goal.id)) ?? goal
    return { goal: current, run: (await this.kernel.run(activated.id)) ?? activated, tick }
  }

  /** Claim and dispatch one eligible run. 领取并投递一个可运行。 */
  async dispatch(): Promise<TickResult> {
    await this.kernel.reapExhausted()
    this.worker ??= new HostWorker(this.ctx, {
      cwd: this.settings.cwd, preset: this.settings.preset,
      ...this.settings.provider === '' ? {} : { provider: this.settings.provider },
      ...this.settings.model === '' ? {} : { model: this.settings.model },
    })
    const result = await this.kernel.tick(this.worker)
    if (result.kind === 'dispatched') await this.recordAssetUse(result.run)
    return result
  }

  /**
   * Record which asset version the dispatched run uses, when the goal names one.
   * @param run - the dispatched run.
   */
  private async recordAssetUse(run: RunRow): Promise<void> {
    const character = this.ctx.get('gameCharacter')
    if (character === undefined) return
    const goal = await this.kernel.goal(run.goalId)
    const assetId = goal?.metadata['assetId']
    if (assetId === undefined || assetId === '') return
    const studioId = goal?.metadata['studioId']
    try {
      if (studioId !== undefined && studioId !== '' && !(await character.assets.isShared(studioId, assetId))) {
        this.ctx.logger.warn(`game-runner: asset ${assetId} is not shared in studio ${studioId}; usage not recorded`)
        return
      }
      await character.assets.recordUsage(run.id, assetId)
    } catch (error: unknown) {
      this.ctx.logger.warn(`game-runner: asset usage for ${assetId} failed: ${String(error)}`)
    }
  }

  /** Verify one observing run and apply the result to its character. 验收运行并把结果应用到角色。 */
  async verifyRun(runId: string): Promise<{ readonly passed: boolean; readonly run: RunRow }> {
    const current = await this.kernel.run(runId)
    if (current === undefined) throw new Error(`no run ${runId}`)
    if (current.state === 'dispatched') await this.kernel.markObserving(runId)
    if ((await this.kernel.run(runId))?.state === 'observing') await this.kernel.markVerifying(runId)
    const goal = await this.kernel.goal(current.goalId)
    const overBudget = await this.enforceTokenBudget(runId, goal)
    if (overBudget !== undefined) return overBudget
    const verdict = await this.kernel.verify(runId, new FileVerifier(this.settings))
    if (goal !== undefined) {
      await this.applyToCharacter(goal, verdict.run, verdict.passed)
      await this.recordMetrics(goal, verdict.run, verdict.passed)
      if (verdict.passed) await this.recordWork(goal, verdict.run)
    }
    return verdict
  }

  /**
   * Persist one delivered work under its owner, so a later session can list it.
   * @param goal - the passed goal.
   * @param run - the verified run whose evidence is the work record.
   */
  private async recordWork(goal: GoalRow, run: RunRow): Promise<void> {
    const character = this.ctx.get('gameCharacter')
    if (character === undefined) return
    try {
      await character.book.recordWork(goal.createdBy, goal.id, goal.title, goal.workspace, run.evidence)
    } catch (error: unknown) {
      this.ctx.logger.warn(`game-runner: work record for ${goal.id} failed: ${String(error)}`)
    }
  }

  /**
   * Stop a run whose real token usage already exceeds the goal's token budget.
   * @param runId - the run being verified.
   * @param goal - the goal, when it still exists.
   * @returns a failed verdict, or undefined when the budget is respected.
   */
  private async enforceTokenBudget(
    runId: string, goal: GoalRow | undefined,
  ): Promise<{ readonly passed: boolean; readonly run: RunRow } | undefined> {
    if (goal === undefined || goal.budgetTokens <= 0) return undefined
    const run = await this.kernel.run(runId)
    if (run === undefined) return undefined
    const buckets = this.tokenBucketsOf(run.sessionId)
    const used = buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
    if (used <= goal.budgetTokens) return undefined
    const failed = await this.kernel.fail(runId, `token budget exhausted: used ${used} > ${goal.budgetTokens}`)
    await this.recordMetrics(goal, failed, false)
    return { passed: false, run: failed }
  }

  /**
   * Record the run's durable cost and outcome for later comparison.
   * @param goal - the verified goal.
   * @param run - the verified run.
   * @param passed - whether verification passed.
   */
  private async recordMetrics(goal: GoalRow, run: RunRow, passed: boolean): Promise<void> {
    const character = this.ctx.get('gameCharacter')
    if (character === undefined) return
    const tokens = this.tokenBucketsOf(run.sessionId)
    try {
      await character.metrics.record({
        runId: run.id, goalId: goal.id, goalTitle: goal.title, owner: goal.createdBy, success: passed,
        durationMs: Math.max(0, run.updateTime - run.createTime), tokens,
        evidenceCount: run.evidence.length,
      })
    } catch (error: unknown) {
      this.ctx.logger.warn(`game-runner: metrics for ${run.id} failed: ${String(error)}`)
    }
  }

  /**
   * Read the host token buckets for one session; unknown stays zero.
   * @param sessionId - the host session id.
   * @returns the four buckets.
   */
  private tokenBucketsOf(sessionId: string): {
    readonly uncachedInputTokens: number; readonly outputTokens: number
    readonly cacheReadTokens: number; readonly cacheWriteTokens: number
  } {
    const empty = { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
    if (sessionId === '') return empty
    const session = this.ctx.sessions.get(brandString<SessionId>(sessionId))
    if (session === undefined) return empty
    const values = this.ctx.get('sessionProjections')?.snapshot(session).values as Readonly<Record<string, unknown>> | undefined
    const value = values?.['tokenUsage']
    if (typeof value !== 'object' || value === null) return empty
    const record = value as Readonly<Record<string, unknown>>
    const read = (key: string): number => typeof record[key] === 'number' && Number.isSafeInteger(record[key])
      ? record[key] as number : 0
    return {
      uncachedInputTokens: read('uncachedInputTokens'), outputTokens: read('outputTokens'),
      cacheReadTokens: read('cacheReadTokens'), cacheWriteTokens: read('cacheWriteTokens'),
    }
  }

  /**
   * Apply one verified run to the goal creator's character when that character exists.
   * @param goal - the goal whose creator works.
   * @param run - the verified run.
   * @param passed - whether verification passed.
   */
  private async applyToCharacter(goal: GoalRow, run: RunRow, passed: boolean): Promise<void> {
    const character = this.ctx.get('gameCharacter')
    if (character === undefined) return
    try {
      const contractId = goal.metadata['contractId']
      const reviewer = goal.metadata['reviewer']
      if (contractId !== undefined && contractId !== '' && reviewer !== undefined && reviewer !== '') {
        await character.studios.settleContract(contractId, reviewer, passed, run.id)
        await this.applyWork(character, goal, run, passed)
        return
      }
      const questId = goal.metadata['questId']
      if (questId !== undefined && questId !== '') {
        await character.book.completeQuest(goal.createdBy, questId, passed)
        return
      }
      const projectId = goal.metadata['projectId']
      if (projectId !== undefined && projectId !== '') {
        await this.applyWork(character, goal, run, passed)
        await character.book.completeProject(projectId, passed)
        return
      }
      await this.applyWork(character, goal, run, passed)
    } catch (error: unknown) {
      this.ctx.logger.warn(`game-runner: character update for ${goal.createdBy} failed: ${String(error)}`)
    }
  }

  /**
   * Apply the run's own work outcome to the creating character.
   * @param character - the character service.
   * @param goal - the goal.
   * @param run - the verified run.
   * @param passed - whether verification passed.
   */
  private async applyWork(
    character: GameCharacterService, goal: GoalRow, run: RunRow, passed: boolean,
  ): Promise<void> {
    const state = await character.book.read(goal.createdBy)
    const offer: WorkOffer = {
      id: `run:${run.id}`, profession: state.profession, difficulty: 2,
      energyCost: 20, minCredit: 0, rewardVc: goal.budgetVc,
    }
    await character.book.applyWork(goal.createdBy, offer, passed)
  }

  /** Mount the surface, observe session ends and recover interrupted runs on activation. 激活时挂载接口、观察会话结束并恢复中断运行。 */
  protected async [Service.init](): Promise<void> {
    this.ctx.inject(['webServer'], injected => {
      const dispose = mountRunnerHttp(injected, this)
      return () => { dispose() }
    })
    this.ctx.effect(
      () => this.ctx.on('session/event', (session: Session, event: SessionEvent) => {
        void this.observe(session, event)
      }, { global: true }),
      'game-runner:observer',
    )
    await this.recover()
    if (this.settings.allowAnonymous) {
      this.ctx.logger.warn('game-runner: anonymous writes are enabled (explicit insecure dev mode)')
    }
    if (this.settings.browserSessionAuth) this.watchBrowserSecret()
  }

  /** Load the host browser-session signing secret and refresh it on record changes. 读取宿主浏览器会话签名密钥，并在记录变更时刷新。 */
  private watchBrowserSecret(): void {
    this.ctx.inject(['credentials'], injected => {
      const key = credentialKey('client-connection', 'browser-session')
      const load = async (): Promise<void> => {
        try {
          this.browserSecret = readBrowserSecret(await injected.credentials.readRecord(key))
          if (this.browserSecret === undefined) this.ctx.logger.warn('game-runner: browser-session record is missing; browser cookie auth stays off')
        } catch (error: unknown) {
          this.ctx.logger.warn(`game-runner: cannot read the browser-session secret: ${String(error)}`)
        }
      }
      void load()
      return this.ctx.on('credentials/record-updated', updated => {
        if (updated === key) void load()
      })
    })
  }

  /**
   * Verify the run of a session that just finished a turn.
   * @param session - the host session.
   * @param event - the event the session emitted.
   */
  private async observe(session: Session, event: SessionEvent): Promise<void> {
    if (event.type !== 'turn/end') return
    const run = await this.kernel.runBySession(String(session.id))
    if (run === undefined || ['completed', 'stopped', 'failed'].includes(run.state)) return
    if (this.verifying.has(run.id)) return
    this.verifying.add(run.id)
    try {
      await this.verifyRun(run.id)
    } catch (error: unknown) {
      this.ctx.logger.warn(`game-runner: verification of ${run.id} failed: ${String(error)}`)
    } finally {
      this.verifying.delete(run.id)
    }
  }

  /** Requeue runs whose session is gone, then continue with one dispatch. 会话已消失的运行转入重试，然后继续投递一次。 */
  async recover(): Promise<void> {
    const interrupted = await this.kernel.runsIn(['dispatched', 'observing', 'verifying'])
    for (const run of interrupted) {
      const alive = this.ctx.sessions.get(brandString<SessionId>(run.sessionId)) !== undefined
      if (!alive) await this.kernel.retry(run.id, 'session disappeared during restart')
    }
    await this.dispatch()
  }
}
