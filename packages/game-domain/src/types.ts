/**
 * The game's pure vocabulary: characters, attributes, work, skills, equipment
 * and recipes. No host, no storage, no model — every rule here is a
 * deterministic function of its inputs, so the same call always produces the
 * same result and a test can pin it.
 *
 * 游戏的纯词汇：角色、属性、工作、技能、装备与配方。不碰宿主、存储或模型——这里的每条规则都是输入的
 * 确定性函数，同一次调用总产生同一个结果，测试可以钉住它。
 *
 * @module @veren/game-domain/types
 */

/** A stable identifier carried across boundaries. 跨边界携带的稳定标识。 */
export type Branded<T extends string> = string & { readonly __brand?: T }

/** One person id from `agent-person`. 来自 `agent-person` 的人 id。 */
export type PersonId = Branded<'PersonId'>

/** One profession id from the roster. 名册里的职业 id。 */
export type ProfessionId = Branded<'ProfessionId'>

/** One equipment slot named by the design. 设计定义的一个装备位。 */
export type EquipmentSlot = 'tool' | 'method' | 'facility' | 'connection'

/** The five public character attributes. 五个公开角色属性。 */
export interface Attributes {
  /** 0..100; labour spends it and rest restores it. 0..100；劳动消耗、休息恢复。 */
  readonly energy: number
  /** 0..1000; the model budget one work may use. 0..1000；一次工作可用的模型预算。 */
  readonly focus: number
  /** 0..1000; earned by delivery, lowered by breach; never bought. 0..1000；履约获得、违约降低、不可购买。 */
  readonly credit: number
  /** 0..100; reflects recent failures and rest, never locks action. 0..100；反映近期失败与休息，不锁行动。 */
  readonly mood: number
}

/** One learned skill with its level. 一项已学技能及其等级。 */
export interface LearnedSkill {
  readonly skillId: string
  /** 1..5. 1..5 级。 */
  readonly level: number
}

/** One owned piece of equipment. 一件已拥有装备。 */
export interface Equipment {
  readonly id: string
  readonly slot: EquipmentSlot
  readonly label: string
  /** The actually installed DSH plugin/config it stands for. 它代表的真实安装插件/配置。 */
  readonly installRef: string
  /** 0..100; at 0 the item cannot be used until maintained. 0..100；为 0 时必须维护才能使用。 */
  readonly durability: number
}

/** One character's complete public state. 一个角色的完整公开状态。 */
export interface CharacterState {
  readonly personId: PersonId
  readonly names: string
  /** The equipped primary profession; only one at a time. 当前主职业；同一时间只有一个。 */
  readonly profession: ProfessionId
  readonly attributes: Attributes
  /** Proficiency per profession id, each 0..100. 每个职业的熟练度，各自 0..100。 */
  readonly proficiency: Readonly<Record<string, number>>
  readonly skills: readonly LearnedSkill[]
  readonly equipment: readonly Equipment[]
  /** Materials and VC-free stock by key; nothing here is currency. 按 key 的材料库存；这里没有货币。 */
  readonly inventory: Readonly<Record<string, number>>
}

/** One work offer a character may take. 角色可接的一份工作。 */
export interface WorkOffer {
  readonly id: string
  readonly profession: ProfessionId
  /** 1..5; drives energy cost and proficiency gain. 1..5；决定精力消耗与熟练度收益。 */
  readonly difficulty: number
  readonly energyCost: number
  /** Minimum credit required by high-value work; 0 for starter work. 高价值工作要求的最低信用；入门工作为 0。 */
  readonly minCredit: number
  readonly rewardVc: number
}

/** One craft recipe with explicit inputs and outputs. 输入输出明确的制作配方。 */
export interface Recipe {
  readonly id: string
  readonly profession: ProfessionId
  readonly inputs: RecipeInputs
  readonly output: RecipeOutput
  /** Skill ids that must be learned first. 必须先学会的技能 id。 */
  readonly requiredSkills: readonly string[]
}

/** What one recipe consumes. 一个配方消耗什么。 */
export interface RecipeInputs {
  readonly materials: Readonly<Record<string, number>>
  readonly vc: number
  readonly energy: number
  /** Wall-clock milliseconds the craft occupies. 制作占用的毫秒时间。 */
  readonly timeMs: number
}

/** What one recipe produces. 一个配方产出什么。 */
export interface RecipeOutput {
  readonly key: string
  readonly amount: number
  /** When true, the output is a tool/skill asset rather than a material. 为真时产出工具/技能资产。 */
  readonly asset: boolean
}
