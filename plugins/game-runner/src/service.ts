/** The runner service: session recovery, dispatch pump, license assembly and the operator HTTP API. 运行器服务：会话恢复、派发泵、license 装配与 operator HTTP API。 */


import { Service, type Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { IdentityBook, SERVER_CATALOG, refuse, resolvePrincipal, type GameCharacterService, type Principal } from '@veren/game-character'
import { readBrowserSecret, type HeaderMap } from '@veren/game-auth'
import { KernelError, type RunRow, type TickResult } from '@veren/game-kernel'
import { Config, type StartGoalInput, type StartGoalResult } from './contracts.ts'
import { EconomyBridge } from './economy-bridge.ts'
import { HostWorker } from './host-worker.ts'
import { mountRunnerHttp } from './http.ts'
import { licenseSeamsOf, onTrialExpired, recordPluginScopeFact } from './license-scope.ts'
import { plannerOf } from './planner.ts'
import { hostPluginFacts, hostPluginSnapshot } from './plugin-snapshot.ts'
import { pluginFactsDiagnosis } from './plugin-facts-diagnosis.ts'
import { PumpRunner, releaseRun, stopGoalWith, type StopResult } from './pump.ts'
import { VerificationRunner, readTokenBuckets, type VerifyOutcome } from './verification.ts'

export type { Config as RunnerConfig, StartGoalInput, StartGoalResult } from './contracts.ts'
export type { VerifyOutcome } from './verification.ts'

export const name = 'gameRunner'

export class GameRunnerService extends Service {
  static inject = ['gameKernel', 'sessions'] as const
  static Config = Config

  private worker: HostWorker | undefined
  private readonly settings: Config
  private economy: EconomyBridge | undefined
  private economyWired = false
  private economyWaitLogged = false
  private readonly pumpRunner: PumpRunner
  private readonly verification: VerificationRunner
  private ticking: Promise<TickResult> | undefined
  private stopped = false
  /** Runs whose licensed surface was assembled in this process, for release reporting. 本进程已装配授权作用面的运行，供释放上报。 */
  private readonly pluginRunIds = new Set<string>()
  private browserSecret: Buffer | undefined
  private identityBook: IdentityBook | undefined

  constructor(ctx: Context, config: Partial<Config> = {}) {
    super(ctx, name)
    this.settings = {
      preset: config.preset ?? 'standard', cwd: config.cwd ?? process.cwd(),
      provider: config.provider ?? '', model: config.model ?? '',
      pumpMs: config.pumpMs ?? 15_000,
      operatorToken: config.operatorToken ?? '',
      browserSessionAuth: config.browserSessionAuth ?? false,
    }
    this.verification = this.verificationOf()
    this.pumpRunner = this.pumpOf()
  }

  private verificationOf(): VerificationRunner {
    return new VerificationRunner({
      kernel: () => this.kernel, character: () => this.ctx.get('gameCharacter'), settings: this.settings,
      logger: () => this.ctx.logger, release: runId => { this.releaseRun(runId) },
      beforeRelease: async outcome => { await this.economy?.reportPreRelease(outcome.run.id, outcome.passed) },
      tokensOf: sessionId => readTokenBuckets(this.ctx, sessionId),
    })
  }

  private pumpOf(): PumpRunner {
    const logger = (): { warn(message: string): void } => this.ctx.logger
    return new PumpRunner({
      kernel: () => this.kernel, worker: () => this.worker, dispatch: () => this.dispatch(),
      verify: async runId => this.economy === undefined
        ? await this.verification.contained(runId)
        : await this.economy.verifyContained(runId),
      replay: () => this.verification.replayOutbox(),
      sessionAlive: sessionId => this.sessionAlive(sessionId), logger,
      stopped: () => this.stopped, maxAttempts: () => this.kernel.config.maxAttempts,
    })
  }


  async principalOfRequest(token: string | undefined, headers: HeaderMap, secure: boolean): Promise<Principal> {
    this.identityBook ??= new IdentityBook(() => IdentityBook.resolve(key => this.ctx.get(key)))
    return await resolvePrincipal({ token, headers, secure }, {
      operatorToken: this.settings.operatorToken,
      browserSessionAuth: this.settings.browserSessionAuth,
      secret: this.browserSecret,
    }, this.identityBook)
  }

  get kernel(): Context['gameKernel']['kernel'] {
    return this.ctx.gameKernel.kernel
  }

  private get planner(): ReturnType<typeof plannerOf> {
    const seams = licenseSeamsOf()
    const logger = (message: string): void => { this.ctx.logger.warn(message) }
    return plannerOf([], seams === undefined
      ? { logger }
      : { licenses: seams.snapshotOf, logger, ...seams.snapshotOfRun === undefined ? {} : { snapshotOfRun: seams.snapshotOfRun } })
  }

  async startQuestWork(owner: string, questId: string, workspace?: string): Promise<StartGoalResult> {
    const character = this.ctx.get('gameCharacter')
    if (character === undefined) throw refuse('GAME_RULE_REFUSED', 'this deployment has no character service')
    const quest = SERVER_CATALOG.quests.find(item => item.id === questId)
    if (quest === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId}`, { questId })
    await character.takeQuest(owner, questId)
    try {
      return await this.start({
        title: quest.title, description: quest.description, acceptance: quest.acceptance,
        createdBy: owner, questId, ...workspace === undefined || workspace === '' ? {} : { workspace },
      })
    } catch (error: unknown) {
      await character.releaseQuest(owner, questId)
      throw error
    }
  }

  async start(input: StartGoalInput, onActivated?: (runId: string) => void): Promise<StartGoalResult> {
    const metadata: Record<string, string> = {}
    if (input.questId !== undefined) metadata['questId'] = input.questId
    if (input.contractId !== undefined) metadata['contractId'] = input.contractId
    if (input.projectId !== undefined) metadata['projectId'] = input.projectId
    if (input.pluginSeat !== undefined) metadata['pluginSeat'] = JSON.stringify(input.pluginSeat)
    const requested = (input.workspace ?? '').trim()
    const workspace = requested === '' ? this.settings.cwd : requested
    const goal = await this.kernel.createGoal({
      title: input.title, description: input.description, acceptance: input.acceptance,
      createdBy: input.createdBy, metadata, workspace,
      ...input.budgetVc === undefined ? {} : { budgetVc: input.budgetVc },
      ...input.maxRuns === undefined ? {} : { stopConditions: { maxRuns: input.maxRuns } },
      ...input.budgetTokens === undefined ? {} : { budgetTokens: input.budgetTokens },
    })
    const activated = await this.kernel.activateGoal(goal.id)
    onActivated?.(activated.id)
    const tick = await this.dispatch()
    const current = (await this.kernel.goal(goal.id)) ?? goal
    return { goal: current, run: (await this.kernel.run(activated.id)) ?? activated, tick }
  }

  async dispatch(): Promise<TickResult> {
    if (this.ticking !== undefined) return await this.ticking
    this.ticking = this.dispatchOnce().finally(() => { this.ticking = undefined })
    return await this.ticking
  }

  private async dispatchOnce(): Promise<TickResult> {
    await this.kernel.reapExhausted()
    this.worker ??= new HostWorker(this.ctx, {
      cwd: this.settings.cwd, preset: this.settings.preset,
      ...this.settings.provider === '' ? {} : { provider: this.settings.provider },
      ...this.settings.model === '' ? {} : { model: this.settings.model },
    }, IdentityBook.resolve(key => this.ctx.get(key)))
    const tick = await this.kernel.tick(this.worker, this.planner)
    if (tick.kind === 'failed') this.releaseRun(tick.runId)
    if (tick.kind === 'dispatched') await this.recordDispatchScope(tick.run)
    return tick
  }

  private async recordDispatchScope(run: RunRow): Promise<void> {
    const plugin = this.worker?.pluginScopeOf(run.id)
    if (plugin === undefined) return
    this.pluginRunIds.add(run.id)
    await recordPluginScopeFact(this.kernel, run.id, plugin, message => { this.ctx.logger.warn(message) })
  }

  async verifyRun(runId: string): Promise<VerifyOutcome> {
    return this.economy === undefined ? await this.verification.run(runId) : await this.economy.verifyJoined(runId)
  }

  async replayOutbox(): Promise<number> {
    return await this.verification.replayOutbox()
  }

  async pump(): Promise<void> {
    await this.pumpRunner.run()
  }

  async recover(): Promise<void> {
    const restored = await this.economy?.restoreSeats() ?? 0
    if (restored > 0) this.ctx.logger.info(`game-runner: restored ${String(restored)} bounded-run seat(s) from run.pluginRun facts`)
    await this.pumpRunner.run()
  }

  async pluginFacts(packageName: string): Promise<unknown> { return await pluginFactsDiagnosis(this.ctx, packageName) }

  private sessionAlive(sessionId: string): boolean {
    return sessionId !== '' && this.ctx.sessions.get(brandString<SessionId>(sessionId)) !== undefined
  }

  private releaseRun(runId: string): void {
    releaseRun(this.worker, runId)
    this.pluginRunIds.delete(runId)
    this.economy?.reportReleased(runId)
  }

  private async shutdown(): Promise<void> {
    this.stopped = true
    await this.pumpRunner.shutdown(5_000)
    for (const runId of [...this.pluginRunIds]) { this.economy?.reportReleased(runId); this.economy?.dropSeat(runId) }
    this.worker = undefined
    this.pluginRunIds.clear()
  }

  protected async [Service.init](): Promise<void> {
    this.ctx.effect(() => async () => { await this.shutdown() }, 'game-runner:release')
    this.ctx.inject(['webServer'], injected => {
      const dispose = mountRunnerHttp(injected, this)
      return () => { dispose() }
    })
    this.ctx.effect(
      () => this.ctx.on('session/event', (session: Session, event: SessionEvent) => { void this.observe(session, event) }, { global: true }),
      'game-runner:observer',
    )
    this.ctx.effect(() => onTrialExpired(runId => {
      void this.economy?.expireTrial(runId).catch(error => { this.ctx.logger.warn(`failing a trial at its deadline failed: ${String(error)}`) })
    }), 'game-runner:trial-expiry')
    this.ctx.effect(() => {
      const timer = setInterval(() => { void this.pump() }, this.settings.pumpMs)
      return () => { clearInterval(timer) }
    }, 'game-runner:pump')
    this.attachEconomy()
    this.ctx.inject(['gameCharacter'], injected => {
      this.attachEconomy(injected.gameCharacter)
      return () => {}
    })
    await this.recover()
    if (this.settings.browserSessionAuth) this.watchBrowserSecret()
  }
  /** Attach the Phase A economy bridge once gameCharacter exists; retried by the init inject effect. 在 gameCharacter 出现后接线 Phase A 经济桥；由 init 的 inject effect 重试。 */
  private attachEconomy(character?: GameCharacterService): void {
    if (this.economyWired) return
    const service = character ?? this.ctx.get('gameCharacter')
    if (service === undefined) {
      if (!this.economyWaitLogged) { this.economyWaitLogged = true; this.ctx.logger.info('game-runner: waiting for gameCharacter to attach the plugin economy') }
      return
    }
    const bridge = new EconomyBridge({
      characterOf: () => this.ctx.get('gameCharacter') ?? service,
      facts: hostPluginFacts(this.ctx), snapshot: hostPluginSnapshot(this.ctx), kernel: this.kernel,
      startGoal: async (input, bindSeat) => {
        /** Spread the whole bridge input: dropping the seat pin here silently disabled the race fix. 展开整个桥输入：这里丢掉席位 pin 会静默使 race 修复失效。 */
        const started = await this.start({ ...input }, bindSeat)
        return { runId: started.run.id, goalId: started.goal.id }
      },
      containedVerify: async runId => await this.verification.contained(runId),
      joinedVerify: async runId => await this.verification.run(runId),
      release: runId => { this.releaseRun(runId) }, replay: () => this.verification.replayOutbox(),
      assertionScope: runId => this.worker?.assertionScope(runId),
      ctx: this.ctx, cwd: this.settings.cwd,
      log: message => { this.ctx.logger.warn(message) },
    })
    const attachment = bridge.attach(); this.economy = bridge
    if (!attachment.wired) return
    this.economyWired = true
    this.ctx.logger.info(`game-runner: plugin economy attached (missing: none; drafts refreshed from the host facts)`)
  }

  private watchBrowserSecret(): void {
    this.ctx.inject(['credentials'], injected => {
      const key = credentialKey('client-connection', 'browser-session')
      const load = async (): Promise<void> => {
        try {
          this.browserSecret = readBrowserSecret(await injected.credentials.readRecord(key))
        } catch (error: unknown) {
          this.ctx.logger.warn(`game-runner: cannot read the browser-session secret: ${String(error)}`)
        }
      }
      void load()
      return this.ctx.on('credentials/record-updated', updated => { if (updated === key) void load() })
    })
  }

  private async observe(session: Session, event: SessionEvent): Promise<void> {
    if (event.type !== 'turn/end') return
    const run = await this.kernel.runBySession(String(session.id))
    if (run === undefined || ['completed', 'stopped', 'failed'].includes(run.state)) return
    await this.economy?.verifyContained(run.id)
  }

  async stopGoal(goalId: string, reason = 'stopped by its owner'): Promise<StopResult> {
    try {
      return await stopGoalWith({
        kernel: () => this.kernel,
        character: () => this.ctx.get('gameCharacter'),
        release: runId => { this.releaseRun(runId) },
        logger: () => this.ctx.logger,
      }, goalId, reason)
    } catch (error: unknown) {
      if (error instanceof KernelError && error.code === 'GAME_GOAL_COMPLETED') {
        throw refuse('GAME_CONFLICT', `goal ${goalId} already delivered; it cannot be stopped`, { goalId })
      }
      throw error
    }
  }
}
