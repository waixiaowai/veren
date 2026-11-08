/**
 * The surviving starter content: the professions and quests a deployment needs so the game
 * is playable without a content generator, plus the historical starter-material table that is
 * kept only as a record and never read. The equipment/material/recipe/skill-gate catalogs were
 * retired in Phase C2 with the equipment economy; plugin versions now declare tools and skills.
 *
 * 幸存的起始内容：部署所需的职业与委托，使游戏无需内容生成器即可玩，另加只作记录、永不读取的历史起步材料表。
 * 装备/材料/配方/技能前置目录已随 Phase C2 的装备经济退场；工具与技能现在由插件版本声明。
 *
 * @module @veren/game-character/content
 */

/** One starter profession. 一个起始职业。 */
export interface StarterProfession {
  readonly id: string
  readonly label: string
  readonly description: string
}

/** One starter quest. 一份起始委托。 */
export interface StarterQuest {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly profession: string
  readonly difficulty: number
  readonly energyCost: number
  readonly minCredit: number
  readonly rewardVc: number
  readonly acceptance: readonly string[]
}

/** The catalog every deployment starts from. 每个部署的起始目录。 */
export interface StarterCatalog {
  readonly professions: readonly StarterProfession[]
  readonly quests: readonly StarterQuest[]
  /**
   * Historical starter materials. Kept only so an old deployment's shape stays auditable;
   * nothing reads them any more and a new character never receives them.
   * 历史起步材料。仅为旧部署的形状可审计而保留；已无人读取，新角色也绝不会获得。
   * @deprecated removed with the equipment economy in Phase C2 已随 Phase C2 装备经济移除
   */
  readonly starterMaterials: Readonly<Record<string, number>>
}

/** The catalog every deployment starts from. 每个部署的起始目录。 */
export const STARTER_CATALOG: StarterCatalog = {
  professions: [
    { id: 'engineer', label: 'Engineer', description: 'Builds tools and automates repeated work.' },
    { id: 'researcher', label: 'Researcher', description: 'Reads sources and writes verifiable notes.' },
    { id: 'artisan', label: 'Artisan', description: 'Makes works and craft goods from materials.' },
    { id: 'operator', label: 'Operator', description: 'Runs repeated operations and keeps them documented.' },
  ],
  quests: [
    {
      id: 'quest-first-summary', title: 'Write the first summary',
      description: 'Read the workspace notes and write summary.md that lists them.',
      profession: 'researcher', difficulty: 1, energyCost: 10, minCredit: 0, rewardVc: 20,
      acceptance: ['file:summary.md | contains:# '],
    },
    {
      id: 'quest-first-shift', title: 'Work the first shift',
      description: 'Write shift.md describing what you finished today; the entry job for a new worker.',
      profession: 'standard', difficulty: 1, energyCost: 10, minCredit: 0, rewardVc: 20,
      acceptance: ['file:shift.md | contains:#'],
    },
    {
      id: 'quest-plank-order', title: 'Deliver three planks',
      description: 'Turn two wood into three planks and leave them in the workspace.',
      profession: 'engineer', difficulty: 2, energyCost: 15, minCredit: 0, rewardVc: 30,
      acceptance: ['file:planks.md | contains:#'],
    },
    {
      id: 'quest-trusted-research', title: 'Trusted research brief',
      description: 'Write a brief with sources; requires a reliable record.',
      profession: 'researcher', difficulty: 4, energyCost: 30, minCredit: 300, rewardVc: 120,
      acceptance: ['file:brief.md | contains:#'],
    },
    {
      id: 'quest-auto-summary', title: 'Automatic first delivery',
      description: 'Read notes.md and write summary.md; the run is verified automatically.',
      profession: 'researcher', difficulty: 1, energyCost: 10, minCredit: 0, rewardVc: 20,
      acceptance: ['file:summary.md | contains:# '],
    },
    {
      id: 'quest-daily-tidy', title: 'Tidy the workshop notes',
      description: 'Sort the notes into tidy.md; a low-risk daily job.',
      profession: 'operator', difficulty: 1, energyCost: 8, minCredit: 0, rewardVc: 15,
      acceptance: ['file:tidy.md | contains:#'],
    },
    {
      id: 'quest-artisan-order', title: 'Carve a small figure',
      description: 'Produce carving.md describing the piece and its material use.',
      profession: 'artisan', difficulty: 2, energyCost: 12, minCredit: 0, rewardVc: 25,
      acceptance: ['file:carving.md | contains:#'],
    },
    {
      id: 'quest-repair-order', title: 'Repair a broken tool',
      description: 'Write repair.md describing the fix; requires a solid engineer record.',
      profession: 'engineer', difficulty: 3, energyCost: 20, minCredit: 150, rewardVc: 60,
      acceptance: ['file:repair.md | contains:#'],
    },
    {
      id: 'quest-trusted-ops', title: 'Trusted operations run',
      description: 'Run the documented maintenance checklist and write runbook.md.',
      profession: 'operator', difficulty: 4, energyCost: 25, minCredit: 300, rewardVc: 100,
      acceptance: ['file:runbook.md | contains:#'],
    },
  ],
  /** @deprecated see {@link StarterCatalog.starterMaterials}. 见 {@link StarterCatalog.starterMaterials}。 */
  starterMaterials: { paper: 2, wood: 2 },
}
