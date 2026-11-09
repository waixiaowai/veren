/**
 * Snapshot test fixtures: temp profiles that look like the stable node. One installs a
 * package directly into the profile's node_modules; the other links the package like a
 * workspace install, so its dependencies live outside the profile and the module-root
 * mirror has to link them. Both boot the real snapshot store over a real SQLite file.
 *
 * 快照测试夹具：看起来像稳定节点的临时 profile。一个把包直接装进 profile 的 node_modules；另一个像工作区那样
 * link 安装，依赖在 profile 之外，模块根镜像必须把它们链上。两者都在真实 SQLite 文件上启动真实快照存储。
 *
 * @module @veren/game-character/tests/plugin-snapshot-fixture
 */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES } from '../src/entities.ts'
import { HostSnapshotSource } from '../src/plugin-snapshot-source.ts'
import { PluginSnapshotBook } from '../src/plugin-snapshot-store.ts'
import { AtomicWriter } from '../src/tx.ts'

/** The package every fixture publishes. 每个夹具发布的包。 */
export const PACKAGE = '@acme/pdf-pack'

/** The version every fixture publishes. 每个夹具发布的版本。 */
export const VERSION = '1.0.0'

/** One booted capture fixture. 一个已启动的抓取夹具。 */
export interface CaptureFixture {
  readonly root: string
  readonly profile: string
  readonly packageRoot: string
  readonly snapshotDir: string
  readonly source: DataSource
  readonly writer: AtomicWriter
  readonly snapshots: PluginSnapshotBook
}

/** Temp profiles and data sources a spec owns, cleaned up together. 一个用例拥有的临时 profile 与数据源，一并清理。 */
export class SnapshotHosts {
  private readonly roots: string[] = []
  private readonly sources: DataSource[] = []

  /** A temp directory whose lifetime this spec owns. 一个由本用例管理的临时目录。 */
  async tempRoot(prefix = 'game-snapshot-'): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), prefix))
    this.roots.push(root)
    return root
  }

  /** Track one data source for teardown. 登记一个数据源以便清理。 */
  trackSource(source: DataSource): DataSource {
    this.sources.push(source)
    return source
  }

  /** Boot a fixture whose package is installed directly into the profile. 启动包直接装在 profile 里的夹具。 */
  async capture(): Promise<CaptureFixture> {
    const root = await this.tempRoot()
    const profile = join(root, 'profile')
    await seedPackage(profile)
    return await openAt(root, profile)
  }

  /** Boot a fixture whose package is link-installed, with its dependency outside the profile. 启动 link 安装夹具，其依赖在 profile 之外。 */
  async linkedCapture(): Promise<CaptureFixture> {
    const root = await this.tempRoot('game-snapshot-link-')
    const profile = join(root, 'profile')
    const workspace = join(root, 'workspace')
    const packageRoot = await seedLinkedPackage(workspace)
    await mkdir(join(profile, 'node_modules', '@acme'), { recursive: true })
    await writeFile(join(profile, 'package.json'), JSON.stringify({ name: 'fixture-profile', private: true }))
    await symlink(packageRoot, join(profile, 'node_modules', '@acme', 'pdf-pack'), process.platform === 'win32' ? 'junction' : 'dir')
    return await openAt(root, profile, packageRoot)
  }

  /** Clean every temp root and close every tracked data source. 清理全部临时目录并关闭已登记数据源。 */
  async dispose(): Promise<void> {
    for (const source of this.sources.splice(0)) await source.destroy()
    for (const root of this.roots.splice(0)) await rm(root, { recursive: true, force: true })
  }
}

/** Open the real snapshot store over an already created profile. 在已创建的 profile 上打开真实快照存储。 */
async function openAt(root: string, profile: string, packageRoot?: string): Promise<CaptureFixture> {
  const snapshotDir = join(root, 'plugin-snapshots')
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const writer = new AtomicWriter(source)
  const captureSource = new HostSnapshotSource({ baseUrl: pathToFileURL(join(profile, '')).href, snapshotDir, now: () => 1_700_000_000_000 })
  return {
    root, profile, packageRoot: packageRoot ?? join(profile, 'node_modules', ...PACKAGE.split('/')), snapshotDir, source, writer,
    snapshots: new PluginSnapshotBook({ writer, source: captureSource, now: () => 1_700_000_000_000 }),
  }
}

/** Write the fake packages a profile needs: the imported dependency and the declared peer. 写 profile 需要的假包：被导入的依赖与声明的 peer。 */
async function seedDependency(profile: string): Promise<void> {
  await seedStub(profile, '@test/dep', "export const marker = 'dep-ok'\n")
  await seedStub(profile, '@deepseek-ai/cordis', "export const cordis = 'stub'\n")
}

/** Write one importable ESM stub package under a node_modules root. 在一个 node_modules 根下写一个可导入的 ESM 桩包。 */
async function seedStub(profile: string, name: string, body: string): Promise<void> {
  const stub = join(profile, 'node_modules', ...name.split('/'))
  await mkdir(stub, { recursive: true })
  await writeFile(join(stub, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module', main: 'index.js' }))
  await writeFile(join(stub, 'index.js'), body)
}

/** Write one package into a temp profile's node_modules. 把一个包写进临时 profile 的 node_modules。 */
async function seedPackage(profile: string): Promise<string> {
  const packageRoot = join(profile, 'node_modules', ...PACKAGE.split('/'))
  await mkdir(join(packageRoot, 'dist'), { recursive: true })
  await writeFile(join(profile, 'package.json'), JSON.stringify({ name: 'fixture-profile', private: true }))
  await seedDependency(profile)
  await writeManifest(packageRoot, 1)
  await writeFiles(packageRoot)
  return packageRoot
}

/** Write one link-installed package into a workspace plus its own dependency. 把一个 link 安装包写进工作区，并写它自己的依赖。 */
async function seedLinkedPackage(workspace: string): Promise<string> {
  const packageRoot = join(workspace, ...PACKAGE.split('/'))
  await mkdir(join(packageRoot, 'dist'), { recursive: true })
  await writeFile(join(workspace, 'package.json'), JSON.stringify({ name: 'fixture-workspace', private: true }))
  await seedDependency(workspace)
  await writeManifest(packageRoot, 1)
  await writeFiles(packageRoot)
  return packageRoot
}

/** Write the package manifest with an import entry and one dependency. 写带 import 入口与一个依赖的包清单。 */
async function writeManifest(packageRoot: string, dependencyCount: number): Promise<void> {
  await writeFile(join(packageRoot, 'package.json'), JSON.stringify({
    name: PACKAGE, version: VERSION, main: './dist/index.js',
    exports: { '.': { import: './dist/index.mjs', default: './dist/index.js' } },
    dependencies: dependencyCount === 0 ? {} : { '@test/dep': '1.0.0' },
    peerDependencies: { '@deepseek-ai/cordis': '^4.0.5' },
  }))
}

/** Write the package's build files; the ESM entry imports the fake dependency by name. 写包的构建文件；ESM 入口按名导入假依赖。 */
async function writeFiles(packageRoot: string): Promise<void> {
  await writeFile(join(packageRoot, 'dist', 'index.js'), `export const metadata = { version: ${JSON.stringify(VERSION)} }\n`)
  await writeFile(join(packageRoot, 'dist', 'index.mjs'), `import { marker } from '@test/dep'\nexport const metadata = { version: ${JSON.stringify(VERSION)}, marker }\n`)
  await writeFile(join(packageRoot, 'dist', 'data.json'), '{"tools":["render_pdf"]}\n')
}
