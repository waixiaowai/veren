/**
 * Discover the deployment's DSH presets as IM agents.
 *
 * A DSH preset *is* an agent (`agent:<presetId>`), so the roster should list
 * every preset the workspace declares, not only the ones a config repeated by
 * hand. The registry arrives through the loader and may mount after this
 * plugin, so discovery runs through `ctx.inject` and keeps a live cache the
 * roster reads on every lookup.
 *
 * 把部署里的 DSH preset 发现为 IM 智能体。
 *
 * 一个 DSH preset 就是一个智能体（`agent:<presetId>`），名册应当列出工作区声明的全部
 * preset，而不只是配置里手抄的那几个。注册表经 loader 到达，可能比本插件更晚挂载，
 * 因此发现走 `ctx.inject`，并维护一份名册每次查询都会读的活缓存。
 *
 * @module @veren/im/preset-roster
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ImRosterEntry } from './participants.ts'

/** A live list of discovered presets, plus the reload that refreshes it. */
export interface PresetDiscovery {  /** Current rows; read synchronously by the roster. */
  readonly rows: () => readonly ImRosterEntry[]
  /** Ask the registry again (new presets appear without a restart). */
  readonly reload: () => Promise<void>
}

/**
 * Wire preset discovery once the registry exists.
 * @param ctx - host context.
 * @returns the live discovery handle.
 */
export function discoverPresets(ctx: Context): PresetDiscovery {
  let rows: ImRosterEntry[] = []
  const load = async (registry: { list(): Promise<readonly PresetRow[]> }): Promise<void> => {
    try {
      rows = (await registry.list()).map(row => ({
        presetId: row.id,
        ...(row.name === undefined ? {} : { name: row.name }),
        ...(row.description === undefined ? {} : { description: row.description }),
      }))
    } catch {
      rows = []
    }
  }
  ctx.inject(['agentPresets'], child => {
    const registry = child.agentPresets
    void load(registry)
  })
  return {
    rows: () => rows,
    reload: async () => {
      const registry = ctx.get('agentPresets')
      if (registry !== undefined) await load(registry)
    },
  }
}

/** The subset of a preset row the roster needs. */
interface PresetRow {
  readonly id: string
  readonly name?: string
  readonly description?: string
}

/** A live list of discovered agent persons, plus the reload that refreshes it. */
/** 发现到的 agent person 活列表，外加刷新它的 reload。 */
export interface PersonDiscovery {
  /** Current rows; read synchronously by the roster. */
  /** 当前行；由名册同步读取。 */
  readonly rows: () => readonly ImRosterEntry[]
  /** Ask the agent-person service again. 再问一次 agent-person 服务。 */
  readonly reload: () => Promise<void>
}

/** The subset of an agent-person row the roster needs. */
/** 名册需要的 agent person 行子集。 */
interface PersonRowLike {
  readonly id: string
  readonly name: string
  readonly nickname?: string
  readonly story?: string
  readonly primaryProfession: string
  readonly departedAt?: number
}

/** The optional face of the agent-person service this discovery reads. */
/** 本发现读取的 agent-person 服务可选面。 */
type PersonListFace = { list: () => Promise<readonly PersonRowLike[]> }

/**
 * Wire agent-person discovery once the service exists. Each person joins the
 * roster as `agent:<personId>` under its primary profession; a deployment
 * without agent-person simply has no person rows.
 * 接线 agent-person 发现：服务存在后，每人以 `agent:<personId>`、按其主职业进名册；
 * 没有 agent-person 的部署自然没有人行。
 * @param ctx - host context.
 * @returns the live person-discovery handle.
 */
export function discoverAgentPersons(ctx: Context): PersonDiscovery {
  let rows: ImRosterEntry[] = []
  const load = async (persons: PersonListFace): Promise<void> => {
    try {
      const listed = await persons.list()
      rows = (listed ?? [])
        .filter(row => row.departedAt === undefined)
        .map(row => ({
          presetId: row.primaryProfession,
          personId: row.id,
          name: row.nickname ?? row.name,
          ...(row.story === undefined ? {} : { description: row.story.split('\n')[0]?.slice(0, 80) }),
        }))
    } catch {
      rows = []
    }
  }
  ctx.inject(['agent-person'], child => {
    const persons = child.get('agent-person') as PersonListFace | undefined
    if (persons !== undefined) void load(persons)
  })
  return {
    rows: () => rows,
    reload: async () => {
      const persons = ctx.get('agent-person') as PersonListFace | undefined
      if (persons !== undefined) await load(persons)
    },
  }
}
