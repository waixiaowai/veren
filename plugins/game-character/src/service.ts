/**
 * The character service: one `ctx.gameCharacter` over the host's shared data source or over
 * its own SQLite file. It exposes reads, atomic actions and the settlement surface; every
 * write takes an authenticated principal resolved by this service.
 *
 * 角色服务：建在宿主共享数据源或自己的 SQLite 文件上，暴露读取、原子动作与结算面；每个写操作都由本服务解析出的
 * 已认证主体驱动。
 *
 * @module @veren/game-character/service
 */

import { resolve } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@veren/orm/cordis'
import type { HeaderMap } from '@veren/game-auth'
import {
  cancelProjectWithin, cancelQuestWithin, createCharacterWith, personsOf, projectsOf, releaseQuestWithin, sessionViewOf,
  takeQuestWithin, worksOf, type CreateCharacterInput,
} from './account-surface.ts'
import { baseTools, contentProfessions, type CatalogView } from './catalog.ts'
import { Config } from './config.ts'
import type { AuthSettings, Principal } from './principal.ts'
import { resolvePrincipal } from './principal.ts'
import { ProfessionRoster, type PresetRoster } from './roster.ts'
import { IdentityBook } from './identity.ts'
import { mountCharacterHttp } from './http.ts'
import { restWithin } from './rest-actions.ts'
import { fundTreasury } from './state-actions.ts'
import { CharacterReads } from './read-actions.ts'
import { SettlementBook } from './settle.ts'
import { StudioBook } from './studio.ts'
import { RunMetricBook } from './metrics.ts'
import { PluginEconomyBook } from './plugin-economy.ts'
import type { PluginSnapshotBook } from './plugin-snapshot-store.ts'
import { snapshotBookOf } from './plugin-snapshot-wiring.ts'
import type { PluginFactsPort } from './plugin-facts.ts'
import { KernelRunFacts, type KernelFactsSource, type RunFactPort } from './run-facts.ts'
import type { TrialOutcome, TrialRunnerPort } from './plugin-trials.ts'
import type { TestCaseOutcome } from './plugin-testcases.ts'
import { AtomicWriter } from './tx.ts'
import { repairLegacySchema } from './schema-migration.ts'
import { backfillStarterGrants, seedQuests } from './seed.ts'
import { backfillLegacySkills, repairOfferCurrentVersions } from './legacy-cleanup.ts'
import { GameWallet } from './wallet.ts'
import {
  connectionOf, repairMetricOwnersOf, verifyContentProfessionsOf, watchBrowserSecretOf,
} from './startup-support.ts'

export { Config }

/** The service name, also the property it occupies on `ctx`. 服务名，也是它在 `ctx` 上占用的属性。 */
export const name = 'gameCharacter'

/** The character service. 角色服务。 */
export class GameCharacterService extends Service {
  /**
   * The host ORM connection is the hard dependency; agent-person is a required identity
   * provider, so the service waits for it before the first write.
   * 宿主 ORM 连接是硬依赖；agent-person 是必需身份提供者，因此服务等它就绪再写。
   */
  static inject = ['verenOrm', 'agent-person'] as const
  /** The plugin configuration schema. 插件配置 schema。 */
  static Config = Config

  private writerValue: AtomicWriter | undefined
  private readsValue: CharacterReads | undefined
  private studiosValue: StudioBook | undefined
  private metricsValue: RunMetricBook | undefined
  private snapshotsValue: PluginSnapshotBook | undefined
  private browserSecret: Buffer | undefined
  private rosterValue: ProfessionRoster | undefined
  private identitiesValue: IdentityBook | undefined
  /** A one-line description of how the host identity service resolved at start. 启动时宿主身份服务解析结果的一行描述。 */
  identityDiagnosis = ''
  /** The host plugin facts port; the real adapter is wired here when the host provides one. 宿主插件事实端口；宿主提供时把真实适配器接到这里。 */
  pluginFacts: PluginFactsPort | undefined
  /** The real trial runner port; when absent, trials refuse with 503 instead of inventing runs. 真实试用运行器端口；缺失时试用 503 拒绝而不是编造运行。 */
  trialRunner: TrialRunnerPort | undefined
  /** The kernel facts port; when absent, feedback reports refuse with 503 instead of skipping ownership. 内核事实端口；缺失时反馈上报 503 拒绝而不是跳过归属校验。 */
  runFacts: RunFactPort | undefined
  private readonly settings: Config

  /** @param ctx - the owning context. @param config - the plugin configuration, filled with defaults. */
  constructor(ctx: Context, config: Partial<Config> = {}) {
    super(ctx, name)
    this.settings = {
      databaseFile: config.databaseFile ?? 'game-character.sqlite',
      autoSync: config.autoSync ?? true,
      profileDir: config.profileDir ?? resolve(process.env['DSH_HOME'] ?? process.cwd(), 'profiles/web/node_modules'),
      operatorToken: config.operatorToken ?? '',
      browserSessionAuth: config.browserSessionAuth ?? false,
      kernelDatabaseFile: config.kernelDatabaseFile ?? 'game-kernel.sqlite',
      snapshotDir: config.snapshotDir ?? '',
    }
  }
  /**
   * Resolve the principal of one request from the host's own identity, never from the body;
   * the operator token is the separate management plane.
   * 从宿主自身身份解析请求主体，绝不读请求体；operator 令牌是独立管理面。
   * @param token - the `x-game-token` header value. @param headers - the request headers.
   * @param secure - whether the listener serves TLS. @returns the accepted principal.
   */
  async principalOfRequest(token: string | undefined, headers: HeaderMap, secure: boolean): Promise<Principal> {
    return await resolvePrincipal({ token, headers, secure }, this.authSettings(), this.identities)
  }
  /** The write credentials this service authenticates with. 本服务用于认证的写入凭据。 */
  private authSettings(): AuthSettings {
    return {
      operatorToken: this.settings.operatorToken,
      browserSessionAuth: this.settings.browserSessionAuth,
      secret: this.browserSecret,
    }
  }
  /**
   * The storefront view: the plugin-economy offers plus the base tool table. Legacy
   * equipment/material/recipe arrays are explicitly empty so an unmigrated UI renders
   * an empty store section instead of crashing.
   * 商店视图：插件经济商品加基础工具表。旧装备/材料/配方数组显式为空，使尚未迁移的 UI 渲染空商店区而非崩溃。
   */
  async catalog(): Promise<CatalogView> {
    return {
      plugins: await this.plugins.publicOffers(), baseTools: baseTools(), professions: contentProfessions(),
      deprecated: { equipment: [], materials: [], recipes: [] },
    }
  }
  /** The public people roster, delegated to the account surface. 公开人物名册，委托给账户面。 */
  async persons() {
    return await personsOf(this.identities)
  }
  /** The browser tab's session view, delegated to the account surface. 浏览器标签的会话视图，委托给账户面。 */
  async sessionView(principal: Principal) {
    return await sessionViewOf(this.writer, this.reads, principal)
  }
  /** Release one taken quest, delegated to the account surface. 释放一份已接委托，委托给账户面。 */
  async releaseQuest(actor: string, questId: string): Promise<void> {
    await releaseQuestWithin(this.writer, actor, questId)
  }
  /** Cancel one taken quest back to open; a delivered quest refuses. 取消已接委托回 open；已交付委托拒绝。 */
  async cancelQuest(actor: string, questId: string, reason = 'cancelled by its owner') {
    return await cancelQuestWithin(this.writer, actor, questId, reason)
  }
  /** Cancel one open project claim, keeping the project open; a delivered project refuses. 取消开放项目的认领并保持项目开放；已交付项目拒绝。 */
  async cancelProject(actor: string, projectId: string, reason = 'cancelled by its owner') {
    return await cancelProjectWithin(this.writer, actor, projectId, reason)
  }
  /** The host identity reader. 宿主身份读取器。 */
  get identities(): IdentityBook {
    if (this.identitiesValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.identitiesValue
  }
  /** The profession roster, read from the host's `agentPresets` registry. 职业名单，从宿主 `agentPresets` 注册表读取。 */
  get roster(): ProfessionRoster {
    if (this.rosterValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.rosterValue
  }
  /** The atomic writer over the character database. 角色库上的原子写入器。 */
  get writer(): AtomicWriter {
    if (this.writerValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.writerValue
  }
  /** The read side of the character book. 角色簿的只读侧。 */
  get reads(): CharacterReads {
    if (this.readsValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.readsValue
  }
  /** The studio and contract book. 工作室与合同簿。 */
  get studios(): StudioBook {
    if (this.studiosValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.studiosValue
  }
  /** The run-metrics book. 运行指标簿。 */
  get metrics(): RunMetricBook {
    if (this.metricsValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.metricsValue
  }
  /** The settlement surface the runner replays outbox rows against. 运行器重放 outbox 时调用的结算面。 */
  get settlements(): SettlementBook {
    return new SettlementBook(this.writer)
  }
  /** The plugin-economy book: drafts, authors, store, orders, licenses, trials, feedback and workbench. 插件经济簿：草稿、作者、商店、订单、授权、试用、反馈与工作台。 */
  get plugins(): PluginEconomyBook {
    return new PluginEconomyBook(this.writer, {
      ...this.pluginFacts === undefined ? {} : { facts: this.pluginFacts },
      ...this.trialRunner === undefined ? {} : { trialRunner: this.trialRunner },
      ...this.runFacts === undefined ? {} : { runFacts: this.runFacts },
      ...this.snapshotsValue === undefined ? {} : { snapshots: this.snapshotsValue },
    })
  }
  /** The published-version snapshot store; the runner reads it through `plugins`. 已发布版本快照存储；运行器经 `plugins` 读取。 */
  get pluginSnapshots(): PluginSnapshotBook {
    if (this.snapshotsValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.snapshotsValue
  }
  /** Wire the host facts adapter; the frozen seam runner and lifecycle use. 注入宿主事实适配器；运行器与生命周期使用的冻结接缝。 */
  usePluginFacts(port: PluginFactsPort): void {
    this.pluginFacts = port
  }
  /** Wire the real trial runner port; the frozen seam the runner implements. 注入真实试用运行器端口；运行器实现的冻结接缝。 */
  useTrialRunner(port: TrialRunnerPort): void {
    this.trialRunner = port
  }

  /** Wire the kernel facts port; feedback ownership checks fail loud until it exists. 注入内核事实端口；在它存在前反馈归属校验会明确失败。 */
  useRunFacts(port: RunFactPort): void {
    this.runFacts = port
  }
  /** Read the host facts once and project them onto draft offers; the host adapter calls this after wiring. 读一次宿主事实并投影为草稿商品；宿主适配器接线后调用。 */
  async refreshPluginDrafts() {
    return await this.plugins.refreshDrafts()
  }

  /** The frozen runner seam: the effective license grants of one person, empty when none. 冻结接缝：某人的有效授权，没有则为空。 */
  async licensesOf(personId: string) {
    return await this.plugins.licensesOf(personId)
  }

  /** The frozen runner seam: record one terminal trial outcome; safe to repeat. 冻结接缝：记录一次试用终局结果；可重复调用。 */
  async reportTrialOutcome(outcome: TrialOutcome): Promise<void> {
    await this.plugins.reportTrialOutcome(outcome)
  }

  /** The frozen runner seam: record one terminal test-case outcome; safe to repeat. 冻结接缝：记录一次测试案例终局结果；可重复调用。 */
  async reportTestCaseOutcome(outcome: TestCaseOutcome): Promise<void> {
    await this.plugins.reportTestCaseOutcome(outcome)
  }
  /** Create one character plus its one-time starter package. 创建一个角色并发放一次性起步包。 */
  async createCharacter(input: CreateCharacterInput) {
    return await createCharacterWith({
      writer: this.writer, reads: this.reads,
      identities: () => this.identities, roster: () => this.roster,
    }, input)
  }
  /** Rest for whole hours. 按整小时休息。 */
  async rest(actor: string, hours: number) {
    return await restWithin(this.writer, actor, hours)
  }
  /** Take one quest as one character, delegated to the account surface. 以一个角色接取委托，委托给账户面。 */
  async takeQuest(actor: string, questId: string) {
    return await takeQuestWithin(this.writer, this.identities, actor, questId)
  }
  /** List one character's delivered works, delegated to the account surface. 列一个角色的交付作品，委托给账户面。 */
  async works(owner: string) {
    return await worksOf(this.writer, owner)
  }
  /** List one character's projects, delegated to the account surface. 列一个角色的项目，委托给账户面。 */
  async projects(owner: string) {
    return await projectsOf(this.writer, owner)
  }
  /** Wire the optional kernel facts port when the deployment also loads the kernel. 部署同时加载内核时接上可选的内核事实端口。 */
  private wireKernelFacts(): void {
    this.ctx.inject(['gameKernel'], injected => {
      const kernelService = injected.get('gameKernel') as unknown as { readonly kernel?: KernelFactsSource } | undefined
      const kernel = kernelService?.kernel
      if (kernel === undefined) return
      this.runFacts = new KernelRunFacts(kernel)
      return () => { this.runFacts = undefined }
    })
  }

  /** Pick the connection, build the books and mount the JSON surface. 选择连接、构造各簿并挂载 JSON 面。 */
  protected async [Service.init](): Promise<void> {
    const shared = this.ctx.verenOrm.dataSource
    const source = await connectionOf(this.ctx, this.settings, shared)
    this.identitiesValue = new IdentityBook(() => IdentityBook.resolve(key => this.ctx.get(key)))
    this.identityDiagnosis = IdentityBook.diagnose(key => this.ctx.get(key))
    this.ctx.logger.warn(`game-character: identity lookup ${this.identityDiagnosis}`)
    this.writerValue = new AtomicWriter(source, new GameWallet(source, Date.now), Date.now, this.identitiesValue)
    this.snapshotsValue = snapshotBookOf(this.writerValue, this.ctx, this.settings)
    const repaired = await repairLegacySchema(source)
    if (repaired.length > 0) this.ctx.logger.info(`game-character: repaired the legacy schema: ${repaired.join(', ')}`)
    const seeded = await seedQuests(source)
    if (seeded > 0) this.ctx.logger.info(`game-character: seeded ${String(seeded)} starter quest(s)`)
    const backfilled = await backfillStarterGrants(source)
    if (backfilled > 0) this.ctx.logger.info(`game-character: recorded ${String(backfilled)} legacy starter grant(s)`)
    const legacySkills = await backfillLegacySkills(source)
    if (legacySkills.copied.length > 0) this.ctx.logger.info(`game-character: copied ${String(legacySkills.copied.length)} legacy skill(s)`)
    const versionRepairs = await repairOfferCurrentVersions(source)
    if (versionRepairs.length > 0) this.ctx.logger.info(`game-character: advanced ${String(versionRepairs.length)} offer current version(s)`)
    this.readsValue = new CharacterReads(this.writerValue, personId => this.licensesOf(personId))
    this.studiosValue = new StudioBook(source, this.writerValue.wallet, Date.now, undefined, this.identitiesValue)
    this.metricsValue = new RunMetricBook(source)
    this.rosterValue = new ProfessionRoster(() => this.ctx.get('agentPresets') as PresetRoster | undefined, contentProfessions())
    await verifyContentProfessionsOf(this.ctx, this.rosterValue)
    await repairMetricOwnersOf(this.ctx, this.settings, this.metricsValue)
    await fundTreasury(this.writerValue)
    this.wireKernelFacts()
    this.ctx.inject(['webServer'], injected => {
      const dispose = mountCharacterHttp(injected, this)
      return () => { dispose() }
    })
    if (this.settings.browserSessionAuth) watchBrowserSecretOf(this.ctx, secret => { this.browserSecret = secret })
  }
}
