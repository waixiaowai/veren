/**
 * The server-side catalog the UI reads: the surviving starter quests, the plugin-economy
 * storefront, the host's base tool table and the legacy field placeholders a not-yet-migrated
 * UI may still destructure. The equipment/material/recipe/skill catalogs are gone; plugin
 * versions now declare their own tools and skills, and the storefront is the offers table.
 *
 * UI 读取的服务端目录：幸存的起始委托、插件经济商店、宿主基础工具表，以及尚未迁移的 UI 可能仍会解构的
 * 旧字段占位。装备/材料/配方/技能目录已删除；工具与技能现在由插件版本自行声明，商店就是商品表。
 *
 * @module @veren/game-character/catalog
 */

import type { PluginCard } from './plugin-drafts.ts'
import { BASE_TOOL_NAMES } from './plugin-rules.ts'
import { STARTER_CATALOG, type StarterQuest } from './content.ts'
import { refuse } from './errors.ts'

/** The catalog every deployment begins from. 每个部署的起始目录。 */
export interface ServerCatalog {
  readonly quests: readonly StarterQuest[]
  /** VC a new character may start with, once, from family support. 新角色起始家庭支持（一次性）。 */
  readonly starterVc: number
  /**
   * Historical starter materials, never granted or read since Phase C2.
   * 历史起步材料；Phase C2 起既不发放也不读取。
   * @deprecated removed with the equipment economy 已随装备经济移除
   */
  readonly starterMaterials: Readonly<Record<string, number>>
}

/**
 * The storefront view of `/catalog`: the plugin-economy offers plus the host's base tool
 * table. The `deprecated` object only carries empty legacy arrays so a UI that has not
 * migrated yet renders an empty store section instead of crashing; nothing fills them.
 * `/catalog` 的商店视图：插件经济商品加宿主基础工具表。`deprecated` 只携带空的旧数组，让尚未迁移的 UI
 * 渲染空商店区而不是崩溃；没有任何代码填充它们。
 */
export interface CatalogView {
  readonly plugins: readonly PluginCard[]
  readonly baseTools: readonly string[]
  readonly professions: readonly string[]
  readonly deprecated: {
    /** @deprecated equipment was retired with the equipment economy 已随装备经济移除 */
    readonly equipment: readonly never[]
    /** @deprecated materials were retired with the equipment economy 已随装备经济移除 */
    readonly materials: readonly never[]
    /** @deprecated recipes were retired with the equipment economy 已随装备经济移除 */
    readonly recipes: readonly never[]
  }
}

/** The profession ids this content names; every one must be a preset on the host. 本内容点名的职业 id；每个都必须是宿主 preset。 */
export function contentProfessions(): readonly string[] {
  return [...new Set(STARTER_CATALOG.quests.map(quest => String(quest.profession)))].sort()
}

/** The base tool names the host always provides, sorted for stable output. 宿主始终提供的基础工具名，排序以稳定输出。 */
export function baseTools(): readonly string[] {
  return [...BASE_TOOL_NAMES].sort()
}

/** The one catalog instance the service reads. 服务读取的唯一目录实例。 */
export const SERVER_CATALOG: ServerCatalog = {
  quests: STARTER_CATALOG.quests,
  starterVc: 30,
  starterMaterials: STARTER_CATALOG.starterMaterials,
}

/** Read one quest template or refuse. 读取一个委托模板或拒绝。 */
export function questOf(questId: string): StarterQuest {
  const entry = SERVER_CATALOG.quests.find(item => item.id === questId)
  if (entry === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId}`, { questId })
  return entry
}
