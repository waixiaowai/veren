/**
 * Shared plugin-economy test fixture: a real in-memory (or given) character store, the
 * economy book over structured host facts, plus helpers that walk one package through the
 * whole author flow (refresh -> claim -> verify -> version -> publish). Every case therefore
 * exercises the same public commands the routes call, not test-only shortcuts.
 *
 * 插件经济测试共用夹具：真实角色库（内存或给定）、建在结构化宿主事实上的经济簿，以及把某个包走完作者闭环
 * （刷新 → 声明 → 认证 → 版本 → 发布）的辅助函数。因此每条用例走的都是路由调用的同一批公开命令，不是测试捷径。
 *
 * @module @veren/game-character/tests/plugin-fixture
 */

import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema } from '../src/entities.ts'
import { factsEntryOf, StaticPluginFacts, type PluginFactsEntry } from '../src/plugin-facts.ts'
import { PluginEconomyBook } from '../src/plugin-economy.ts'
import type { PluginSnapshotPort } from '../src/plugin-snapshot-store.ts'
import type { RunFactPort } from '../src/run-facts.ts'
import type { PluginSnapshotPort } from '../src/plugin-snapshot-store.ts'
import { FakeRunFacts } from './fake-run-facts.ts'
import { fakeSnapshotPort } from './fake-snapshot.ts'
import type { VersionInput } from '../src/plugin-publishing.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'

/** One booted plugin-economy fixture. 一个已启动的插件经济夹具。 */
export interface PluginFixture {
  readonly source: DataSource
  readonly wallet: GameWallet
  readonly writer: AtomicWriter
  readonly book: PluginEconomyBook
  /** The fake kernel facts port the book's feedback path validates against. 反馈路径据以校验的 fake 内核事实端口。 */
  readonly runFacts: FakeRunFacts
  /** The snapshot port a trial with an explicit version validates against. 显式版本试用据以校验的快照端口。 */
  readonly snapshots: PluginSnapshotPort
  createCharacter(personId: string, credit?: number): Promise<void>
  fund(personId: string, amount: number): Promise<void>
  dispose(): Promise<void>
}

/** One facts entry with honest defaults that make a version publishable. 一条带诚实默认值、可让版本通过发布校验的事实。 */
export function pluginEntry(packageName: string, over: Partial<PluginFactsEntry> = {}): PluginFactsEntry {
  return factsEntryOf({
    packageName, moduleName: packageName.replaceAll('/', '_'), version: '1.0.0',
    description: `${packageName} renders real documents`, enabled: true, fiberPhase: 'active',
    tools: [{ name: 'render_pdf' }], skills: [],
    permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: true },
    compatibility: { dsh: '>=0.2.1-rc.2 <0.3.0' },
    ...over,
  })
}

/** Build the economy book over one data source and one facts snapshot. 在一个数据源与一份事实快照上构建经济簿。 */
export async function openPluginFixture(
  entries: readonly PluginFactsEntry[], source?: DataSource, options: PluginFixtureOptions = {},
): Promise<PluginFixture> {
  const dataSource = source ?? new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  if (source === undefined) await dataSource.initialize()
  const wallet = new GameWallet(dataSource)
  const writer = new AtomicWriter(dataSource, wallet)
  const runFacts = new FakeRunFacts()
  const snapshots = options.snapshots ?? fakeSnapshotPort()
  return {
    source: dataSource, wallet, writer, runFacts, snapshots,
    book: new PluginEconomyBook(writer, { facts: new StaticPluginFacts(entries), runFacts: options.runFacts ?? runFacts, snapshots }),
    createCharacter: async (personId, credit = 100) => {
      await dataSource.manager.getRepository(CharacterSchema).save({
        person_id: personId, name: personId, profession: 'engineer', energy: 80, focus: 500, credit, mood: 60,
        create_time: Date.now(), update_time: Date.now(),
      })
      await dataSource.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession: 'engineer', value: 0 })
    },
    fund: async (personId, amount) => { await wallet.issue(personId, amount, `issue:${personId}:${String(Date.now())}`) },
    dispose: async () => { await dataSource.destroy() },
  }
}

/** Options one fixture may override. 夹具可覆盖的选项。 */
export interface PluginFixtureOptions {
  readonly runFacts?: RunFactPort
  /** The snapshot port; defaults to the deterministic fake. 快照端口；默认使用确定性假实现。 */
  readonly snapshots?: PluginSnapshotPort
}

/** Boot one fixture with a single publishable package. 启动一个带单个可发布包的夹具。 */
export async function bootPlugin(
  entries: readonly PluginFactsEntry[] = [], options: PluginFixtureOptions = {},
): Promise<PluginFixture> {
  return await openPluginFixture(entries, undefined, options)
}

/** One valid executable assertion for a case that must run: the delivered note must exist with content. 可运行案例的一条合法可执行断言：交付笔记必须存在且有内容。 */
export function validAssertions(): readonly unknown[] {
  return [{ kind: 'file', path: 'testcase-notes.md', expect: { contains: '# ' } }]
}

/** The version declaration the fixture publishes; tools match the host-observed ones. 夹具发布的版本声明；工具与宿主观察一致。 */
export function versionInputOf(packageName: string, version: string, over: Partial<VersionInput> = {}): VersionInput {
  return {
    version, tools: [{ name: 'render_pdf' }], skills: [],
    permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: true },
    compatibilityDsh: '>=0.2.1-rc.2 <0.3.0', knownIssues: [], changes: 'first release', issues: [],
    testEvidence: ['manual smoke'], tokenCost: 1200, upgradeAdvice: 'same major upgrades are free',
    ...over,
  }
}

/** Walk one package through draft -> verified author -> version -> public offer. 把某个包走完草稿 → 认证作者 → 版本 → 公开商品。 */
export async function publishPlugin(
  fixture: PluginFixture, packageName: string, author: string, options: { readonly price?: number; readonly version?: string } = {},
): Promise<void> {
  const price = options.price ?? 20
  const version = options.version ?? '1.0.0'
  await fixture.book.refreshDrafts()
  await fixture.book.declareClaim(author, packageName, `claim:${packageName}`, 'I wrote this package')
  await fixture.book.verifyClaim('operator', packageName, `verify:${packageName}`)
  await fixture.book.publishVersion(author, packageName, `version:${packageName}:${version}`, versionInputOf(packageName, version))
  await fixture.book.publishOffer(author, packageName, version, `publish:${packageName}`, {
    priceVc: price, trialTokens: 5_000, trialMinutes: 10, upgradeNotes: 'same major upgrades free',
  })
}
