/**
 * The demo tool's public constants and result shape: the tool name, the DSH range
 * this plugin declares, the behavior prefix per shipped version and the canonical
 * answer the model reads. Keeping them here means the tool body, the player-visible
 * metadata and the tests agree on one vocabulary.
 *
 * 示范工具的公开常量与结果形状：工具名、本插件声明的 DSH 范围、每个已发布版本的行为前缀，以及模型读取的
 * 规范答案。集中在此使工具体、玩家可见元数据与测试共享同一套词汇。
 *
 * @module @veren/game-demo-tool/contract
 */

/** The one model-facing tool this plugin contributes. 本插件贡献的唯一面向模型的工具。 */
export const DEMO_TOOL_NAME = 'demo_assemble'

/** The DSH runtime range this build declares, mirrored by package.json engines.dsh. 本构建声明的 DSH 运行时范围，与 package.json engines.dsh 一致。 */
export const DSH_RUNTIME_RANGE = '>=0.2.1-rc.2 <0.3.0'

/** The canonical answer of one demo call. 一次示范调用的规范答案。 */
export type AssembleResult = {
  /** The cleaned topic the caller passed. 调用方传入的已清理主题。 */
  readonly topic: string
  /** The version-tagged assembly, `v1:<topic>` or `v2:<topic>`. 带版本标签的装配结果。 */
  readonly assembled: string
  /** The behavior version that produced this answer. 产生本答案的行为版本。 */
  readonly version: string
}

/** The behavior prefix each published version ships. 每个已发布版本交付的行为前缀。 */
const BEHAVIOR_PREFIXES: Readonly<Record<string, string>> = {
  '0.1.0': 'v1',
  '0.2.0': 'v2',
  '0.3.0': 'v3',
  '0.4.0': 'v4',
}

/**
 * The behavior prefix of one shipped version; an unknown version fails loud instead
 * of silently pretending to be the newest one.
 * @param version - the behavior version this build carries.
 * @returns the declared prefix (`v1` for 0.1.0, `v2` for 0.2.0, `v3` for 0.3.0, `v4` for 0.4.0).
 * @throws when the version has no declared behavior.
 */
export function behaviorPrefixOf(version: string): string {
  const prefix = BEHAVIOR_PREFIXES[version]
  if (prefix === undefined) {
    throw new Error(`game-demo-tool has no demo_assemble behavior for version "${version}"`)
  }
  return prefix
}

/** Every version the version switch script may select. 版本切换脚本可选的全部版本。 */
export const SUPPORTED_VERSIONS: readonly string[] = Object.keys(BEHAVIOR_PREFIXES)
