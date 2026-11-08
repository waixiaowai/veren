/**
 * The profession roster: the game never keeps its own list. A profession is a dsh
 * agent preset, so the roster comes from the host's `agentPresets` registry, and the
 * game refuses to start a write that names a profession the host does not carry.
 *
 * 职业名单：游戏不再自建。职业就是 dsh agent preset，名单来自宿主的 `agentPresets` 注册表；任何写操作若点名
 * 宿主没有的职业，游戏直接拒绝。
 *
 * @module @veren/game-character/roster
 */

import { refuse } from './errors.ts'

/** The subset of the host preset registry the game reads. 游戏读取的宿主 preset 注册表子集。 */
export interface PresetRoster {
  /** List every registered preset. 列出全部已注册 preset。 */
  list(): Promise<readonly { readonly id: string; readonly name?: string; readonly description?: string; readonly broken?: string }[]>
}

/** One profession as the game reads it. 游戏读取的一个职业。 */
export interface ProfessionRow {
  readonly id: string
  readonly label: string
  readonly description: string
  /** Whether the host reports the preset as broken. 宿主是否报告该 preset 损坏。 */
  readonly broken: boolean
}

/** A roster view over the host registry, cached per read. 建在宿主注册表上的名单视图，每次读取时取最新。 */
export class ProfessionRoster {
  /**
   * @param presets - the host registry, read lazily so a later registration is seen. 宿主注册表，惰性读取以便看到后续注册。
   * @param fallback - the ids the game's own content requires, checked at start. 游戏内容所需 id，启动时校验。
   */
  constructor(private readonly presets: () => PresetRoster | undefined, readonly fallback: readonly string[]) {}

  /** Every profession the host carries, sorted by id. 宿主携带的全部职业，按 id 排序。 */
  async list(): Promise<readonly ProfessionRow[]> {
    const registry = this.presets()
    if (registry === undefined) {
      return this.fallback.map(id => ({ id, label: id, description: '', broken: false }))
    }
    const rows = await registry.list()
    return rows
      .map(row => ({ id: row.id, label: row.name ?? row.id, description: row.description ?? '', broken: row.broken !== undefined }))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  /** Require one profession id to exist on the host; a missing preset is a refusal, not a guess. 要求职业 id 在宿主存在；缺 preset 即拒绝，不猜。 */
  async require(professionId: string): Promise<ProfessionRow> {
    const found = (await this.list()).find(row => row.id === professionId)
    if (found === undefined) {
      throw refuse('GAME_RULE_REFUSED', `profession ${professionId} is not a preset registered on this host`, { profession: professionId })
    }
    if (found.broken) {
      throw refuse('GAME_RULE_REFUSED', `profession ${professionId} is a broken preset`, { profession: professionId })
    }
    return found
  }

  /** Check every id the starter content names; a deployment missing one cannot start. 校验初始内容点名的全部 id；缺一即无法启动。 */
  async verifyContent(required: readonly string[]): Promise<readonly string[]> {
    const available = new Set((await this.list()).map(row => row.id))
    return required.filter(id => !available.has(id))
  }
}
