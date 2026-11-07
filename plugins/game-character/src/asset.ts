/**
 * Capability assets: a tool or a skill an author publishes and later revises.
 *
 * A revision creates a new version; runs keep the version they used, so an old
 * run stays reproducible after the asset improves. Usage rows are the reuse
 * evidence the runtime acceptance asks for: which run used which asset version.
 *
 * 能力资产：作者发布、之后修订的工具或技能。
 *
 * 修订产生新版本；运行保留它用过的版本，因此资产升级后旧运行仍可复现。使用记录就是运行验收要求的复用证据：
 * 哪次运行用了哪个资产版本。
 *
 * @module @veren/game-character/asset
 */

import { randomUUID } from 'node:crypto'
import type { DataSource } from '@veren/orm'
import {
  AssetRevisionSchema, AssetSchema, AssetUsageSchema, StudioCapabilitySchema, StudioMemberSchema, StudioSchema,
  type AssetEntity,
} from './entities.ts'

/** One asset's public shape. 一项资产的公开形状。 */
export interface AssetRow {
  readonly id: string
  readonly kind: 'tool' | 'skill'
  readonly name: string
  readonly profession: string
  readonly owner: string
  readonly version: number
  readonly status: 'published' | 'retired'
}

/** What a caller supplies to publish one asset. 发布一项资产时调用方提供的内容。 */
export interface AssetInput {
  readonly kind: 'tool' | 'skill'
  readonly name: string
  readonly profession: string
  readonly owner: string
  readonly note: string
}

/** The asset book over one data source. 建在一个数据源上的资产簿。 */
export class AssetBook {
  /**
   * @param source - the data source carrying the asset tables.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** Publish one asset at version 1. 发布一项版本 1 的资产。 */
  async publish(input: AssetInput): Promise<AssetRow> {
    if (input.name.trim() === '') throw new Error('an asset needs a name')
    const now = this.now()
    const row: AssetEntity = {
      id: this.newId('asset'), kind: input.kind, name: input.name, profession: input.profession,
      owner: input.owner, version: 1, status: 'published', create_time: now, update_time: now,
    }
    await this.source.manager.getRepository(AssetSchema).save(row)
    await this.revision(row.id, 1, input.note, input.owner)
    return toAsset(row)
  }

  /** Revise one asset into its next version; old runs keep the version they used. 把资产修订到下一版本；旧运行保留用过的版本。 */
  async revise(assetId: string, author: string, note: string): Promise<AssetRow> {
    const row = await this.required(assetId)
    if (note.trim() === '') throw new Error('a revision needs a note')
    const next: AssetEntity = { ...row, version: Number(row.version) + 1, update_time: this.now() }
    await this.source.manager.getRepository(AssetSchema).save(next)
    await this.revision(assetId, Number(next.version), note, author)
    return toAsset(next)
  }

  /** Share one owned asset into a studio; the publisher must be a member. 把自有资产共享到工作室；发布者必须是成员。 */
  async share(studioId: string, assetId: string, actor: string): Promise<void> {
    const asset = await this.required(assetId)
    if (asset.owner !== actor) throw new Error('only the asset owner shares it')
    const member = await this.source.manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: actor })
    if (member === undefined) throw new Error(`${actor} is not a member of ${studioId}`)
    await this.source.manager.getRepository(StudioCapabilitySchema).save({
      studio_id: studioId, asset_id: assetId, curator: actor, create_time: this.now(),
    })
  }

  /** Withdraw one shared asset; the curator or the studio owner may withdraw. 撤回共享资产；策展人或工作室所有者可撤回。 */
  async unshare(studioId: string, assetId: string, actor: string): Promise<void> {
    const studio = await this.source.manager.getRepository(StudioSchema).findOneBy({ id: studioId })
    if (studio === undefined) throw new Error(`no studio ${studioId}`)
    if (studio.owner_person !== actor) throw new Error('only the studio owner removes shared assets')
    const repo = this.source.manager.getRepository(StudioCapabilitySchema)
    const row = await repo.findOneBy({ studio_id: studioId, asset_id: assetId })
    if (row === undefined) throw new Error(`asset ${assetId} is not shared in ${studioId}`)
    await repo.remove(row)
  }

  /** List the capability assets shared into one studio. 列出一个工作室共享的能力资产。 */
  async sharedIn(studioId: string): Promise<readonly AssetRow[]> {
    const rows = await this.source.manager.getRepository(StudioCapabilitySchema).findBy({ studio_id: studioId })
    const assets: AssetRow[] = []
    for (const row of rows) {
      const asset = await this.asset(row.asset_id)
      if (asset !== undefined) assets.push(asset)
    }
    return assets
  }

  /** Whether one asset is shared into one studio. 一项资产是否已共享到某个工作室。 */
  async isShared(studioId: string, assetId: string): Promise<boolean> {
    const row = await this.source.manager.getRepository(StudioCapabilitySchema)
      .findOneBy({ studio_id: studioId, asset_id: assetId })
    return row !== undefined
  }

  /** Read one asset. 读一项资产。 */
  async asset(assetId: string): Promise<AssetRow | undefined> {
    const row = await this.source.manager.getRepository(AssetSchema).findOneBy({ id: assetId })
    return row === undefined ? undefined : toAsset(row)
  }

  /** List every asset. 列出全部资产。 */
  async list(): Promise<readonly AssetRow[]> {
    const rows = await this.source.manager.getRepository(AssetSchema).find()
    return rows.map(toAsset).sort((left, right) => left.id.localeCompare(right.id))
  }

  /** Record that one run used one asset version. 记录一次运行使用了某个资产版本。 */
  async recordUsage(runId: string, assetId: string): Promise<void> {
    const row = await this.required(assetId)
    await this.source.manager.getRepository(AssetUsageSchema).save({
      run_id: runId, asset_id: assetId, version: Number(row.version), create_time: this.now(),
    })
  }

  /** List one asset's usage rows, oldest first. 列出一项资产的使用记录，最早在前。 */
  async usages(assetId: string): Promise<readonly { readonly runId: string; readonly version: number }[]> {
    const rows = await this.source.manager.getRepository(AssetUsageSchema).findBy({ asset_id: assetId })
    return rows.map(row => ({ runId: row.run_id, version: Number(row.version) }))
      .sort((left, right) => left.runId.localeCompare(right.runId))
  }

  /** Append one revision row. 追加一条修订记录。 */
  private async revision(assetId: string, version: number, note: string, author: string): Promise<void> {
    await this.source.manager.getRepository(AssetRevisionSchema).save({
      id: this.newId('arev'), asset_id: assetId, version, note, author, create_time: this.now(),
    })
  }

  /** Require one asset row. 要求一项资产存在。 */
  private async required(assetId: string): Promise<AssetEntity> {
    const row = await this.source.manager.getRepository(AssetSchema).findOneBy({ id: assetId })
    if (row === undefined) throw new Error(`no asset ${assetId}`)
    return row
  }
}

/** Map one asset row onto the public shape. 把资产行映射为公开形状。 */
function toAsset(row: AssetEntity): AssetRow {
  return {
    id: row.id, kind: row.kind as AssetRow['kind'], name: row.name, profession: row.profession,
    owner: row.owner, version: Number(row.version), status: row.status as AssetRow['status'],
  }
}
