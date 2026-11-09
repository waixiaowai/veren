/**
 * Publish-time rule inputs: the version's own declaration compared with the host's real
 * observation, parsed back from stored JSON with honest defaults. It lives apart from the
 * publishing commands so the command module stays a pure orchestration surface.
 *
 * 发布期规则输入：版本自己的声明与宿主真实观察的对照，从已存 JSON 按诚实默认解析回来。它与发布命令分开，
 * 使命令模块保持纯编排面。
 *
 * @module @veren/game-character/plugin-publish-rules
 */

import type { EntityManager } from '@veren/orm'
import { PluginObservationSchema } from './entities.ts'
import { factsEntryOf, type PluginPermissionFact, type PluginToolFact } from './plugin-facts.ts'
import { observationProblems, publishProblems, type OfferPolicy } from './plugin-rules.ts'

/** The version columns the publish rules compare. 发布规则要比较的版本列。 */
interface DeclaredVersion {
  readonly tools_json: string
  readonly permissions_json: string
  readonly compatibility_json: string
}

/** All publish-time problems for one offer version, including host tool agreement. 一个商品版本的全部发布期问题，含宿主工具一致性。 */
export async function publishRuleProblems(
  manager: EntityManager, packageName: string, versionRow: DeclaredVersion, policy: OfferPolicy,
): Promise<readonly string[]> {
  const observation = await manager.getRepository(PluginObservationSchema).findOneBy({ package_name: packageName })
  const hostEntry = observation === undefined ? factsEntryOf({ packageName }) : parseEntry(observation.facts_json, packageName)
  const declared = parseVersion(versionRow)
  const problems = publishProblems({
    authorVerified: true, versionExists: true, versionTools: declared.tools, hostTools: hostEntry.tools.map(tool => tool.name),
    permissions: declared.permissions, compatibilityDsh: declared.compatibilityDsh, policy,
  })
  return [...problems, ...observationProblems(hostEntry)]
}

/** Parse the observation facts JSON back into a facts entry, with honest defaults. 把观察事实 JSON 解析回事实条目，缺失即诚实默认。 */
function parseEntry(json: string, packageName: string): ReturnType<typeof factsEntryOf> {
  try {
    return { ...factsEntryOf({ packageName }), ...(JSON.parse(json) as Partial<ReturnType<typeof factsEntryOf>>) }
  } catch {
    return factsEntryOf({ packageName })
  }
}

/** Parse the version columns the publish rules compare. 解析发布规则要比较的版本列。 */
function parseVersion(row: DeclaredVersion): {
  readonly tools: readonly PluginToolFact[]
  readonly permissions: PluginPermissionFact
  readonly compatibilityDsh: string
} {
  const compatibility = parse<{ readonly dsh?: unknown }>(row.compatibility_json, {})
  return {
    tools: parse<readonly PluginToolFact[]>(row.tools_json, []),
    permissions: parse<PluginPermissionFact>(row.permissions_json, {
      writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false,
    }),
    compatibilityDsh: typeof compatibility.dsh === 'string' ? compatibility.dsh : '',
  }
}

/** Parse one stored JSON value, falling back instead of throwing. 解析一个已存 JSON 值，失败时回退而不抛错。 */
function parse<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}
