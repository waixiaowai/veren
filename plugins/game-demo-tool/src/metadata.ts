/**
 * The player-visible capability declaration of this build: the module identity, the
 * tools and skill method it contributes, the permissions it needs and the DSH range
 * it is compatible with. A product draft, the offer page and the licensed assembly
 * step read this shape; keeping it next to the tool means the shop can never claim a
 * tool the build does not register.
 *
 * 本构建的玩家可见能力声明：模块身份、贡献的工具与技能方法、所需权限、兼容的 DSH 范围。商品草稿、商品页
 * 与授权装配步骤读取这个形状；放在工具旁边使商品页不可能声称一个本构建未注册的工具。
 *
 * @module @veren/game-demo-tool/metadata
 */

import { DEMO_TOOL_NAME, DSH_RUNTIME_RANGE, SUPPORTED_VERSIONS, behaviorPrefixOf } from './contract.js'

/** One skill method the plugin contributes to licensed characters. 插件贡献给授权角色的一个技能方法。 */
export interface DemoSkillSpec {
  /** Stable skill id scoped to this plugin. 本插件作用域内的稳定技能 id。 */
  readonly id: string
  /** The method's player-visible name. 方法的玩家可见名称。 */
  readonly name: string
  /** The profession this method belongs to. 本方法所属职业。 */
  readonly profession: string
  /** Proficiency needed before the method is usable. 可用本方法所需熟练度。 */
  readonly minProficiency: number
  /** Steps the method adds per level, 1..3. 方法每级增加的步骤，1..3。 */
  readonly levelSteps: Readonly<Record<number, readonly string[]>>
  /** Extra token budget in basis points. 额外 token 预算（基点）。 */
  readonly budgetBp: number
  /** Deterministic acceptance checks the method adds. 方法增加的确定性验收检查。 */
  readonly checks: readonly string[]
}

/** The permissions one installed version declares. 一个已安装版本声明的权限。 */
export interface DemoPermissions {
  readonly writesOutsideWorkspace: boolean
  readonly credentials: readonly string[]
  readonly network: readonly string[]
  readonly externalWrites: boolean
}

/** The player-visible capability declaration of one build. 一个构建的玩家可见能力声明。 */
export interface CapabilityMetadata {
  /** The installed module name. 安装模块名。 */
  readonly moduleName: string
  /** The shop title. 商品标题。 */
  readonly title: string
  /** The one-line shop summary. 商品一行简介。 */
  readonly summary: string
  /** The author's display name; identity verification stays a separate claim flow. 作者显示名；身份认证仍是独立的 claim 流程。 */
  readonly author: string
  /** The build's behavior version. 本构建的行为版本。 */
  readonly version: string
  /** The model-facing tool names this build registers. 本构建注册的面向模型的工具名。 */
  readonly tools: readonly string[]
  /** The skill methods this build contributes. 本构建贡献的技能方法。 */
  readonly skills: readonly DemoSkillSpec[]
  /** The declared permissions. 声明的权限。 */
  readonly permissions: DemoPermissions
  /** The DSH compatibility declaration. DSH 兼容声明。 */
  readonly compatibility: { readonly dsh: string }
  /** What changed in this version, for the upgrade page. 本版本变更，供升级页展示。 */
  readonly changes: string
  /** How a licensee should upgrade. 授权者应如何升级。 */
  readonly upgradeAdvice: string
}

/** The module name this build installs as. 本构建安装的模块名。 */
export const DEMO_MODULE_NAME = '@veren/game-demo-tool'

/** The shop title of this build. 本构建的商品标题。 */
const DEMO_TITLE = 'Demo assembler'

/** The method difference between the published behavior lines. 已发布行为版本之间的方法差异。 */
function changesOf(version: string): readonly [string, string, string] {
  if (!SUPPORTED_VERSIONS.includes(version)) {
    return [
      'v1: the first public build; demo_assemble answers v1:<topic>',
      'Install and try it; a later build can be selected from the offer page.',
      'demo-assemble-basic',
    ]
  }
  return [
    `${behaviorPrefixOf(version)}: the demo_assemble answer now starts with ${behaviorPrefixOf(version)} and the method adds a review step`,
    `Re-run the trial or upgrade the license; the next Run assembles ${version}.`,
    'demo-assemble-review',
  ]
}

/**
 * Build the capability declaration of one behavior version.
 * @param version - the behavior version this build carries.
 * @returns the declaration the shop and the assembly step read.
 */
export function capabilityMetadata(version: string): CapabilityMetadata {
  const [changes, upgradeAdvice, skillId] = changesOf(version)
  return {
    moduleName: DEMO_MODULE_NAME,
    title: DEMO_TITLE,
    summary: 'A demonstration author plugin: it contributes one tool and one method, and its answer names the version that really ran.',
    author: 'Game Tester',
    version,
    tools: [DEMO_TOOL_NAME],
    skills: [{
      id: skillId,
      name: behaviorPrefixOf(version) === 'v1' ? 'Assemble a topic' : 'Assemble and review a topic',
      profession: 'engineer',
      minProficiency: 0,
      levelSteps: { 1: ['assemble-demo'], 2: ['assemble-demo', 'verify-demo'] },
      budgetBp: behaviorPrefixOf(version) === 'v1' ? 0 : 500,
      checks: behaviorPrefixOf(version) === 'v1' ? ['assembled starts with v1:'] : [`assembled starts with ${behaviorPrefixOf(version)}:`, 'topic echoed'],
    }],
    permissions: { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false },
    compatibility: { dsh: DSH_RUNTIME_RANGE },
    changes,
    upgradeAdvice,
  }
}
