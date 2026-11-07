/**
 * The starter content: the professions, skill gates, recipes and store rows a
 * deployment needs so the game is playable without a content generator.
 *
 * 初始内容：部署所需的职业、技能前置、配方与商店条目，使游戏无需内容生成器即可玩。
 *
 * @module @veren/game-character/content
 */

import type { Recipe, SkillGate } from '@veren/game-domain'

/** One starter profession. 一个初始职业。 */
export interface StarterProfession {
  readonly id: string
  readonly label: string
  readonly description: string
}

/** One starter store item. 一个初始商店条目。 */
export interface StarterStoreItem {
  readonly key: string
  readonly label: string
  readonly kind: 'material' | 'equipment' | 'service'
  readonly priceVc: number
  /** The equipment slot when the item is equipment. 该物品为装备时的槽位。 */
  readonly slot?: 'tool' | 'method' | 'facility' | 'connection'
}

/** The starter catalog. 初始目录。 */
export interface StarterCatalog {
  readonly professions: readonly StarterProfession[]
  readonly skills: readonly SkillGate[]
  readonly recipes: readonly Recipe[]
  readonly store: readonly StarterStoreItem[]
  readonly quests: readonly StarterQuest[]
}

/** One starter quest. 一个初始委托。 */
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
export const STARTER_CATALOG: StarterCatalog = {
  professions: [
    { id: 'engineer', label: 'Engineer', description: 'Builds tools and automates repeated work.' },
    { id: 'researcher', label: 'Researcher', description: 'Reads sources and writes verifiable notes.' },
    { id: 'artisan', label: 'Artisan', description: 'Makes works and craft goods from materials.' },
    { id: 'operator', label: 'Operator', description: 'Runs repeated operations and keeps them documented.' },
  ],
  skills: [
    { skillId: 'note-taking', profession: 'researcher', minProficiency: 5, materials: { paper: 1 }, maxLevel: 3 },
    { skillId: 'basic-carpentry', profession: 'engineer', minProficiency: 5, materials: { wood: 2 }, maxLevel: 3 },
    { skillId: 'testing', profession: 'engineer', minProficiency: 10, materials: { wood: 1 }, maxLevel: 3, vc: 5 },
    { skillId: 'editing', profession: 'researcher', minProficiency: 10, materials: { paper: 1 }, maxLevel: 3, vc: 5 },
    { skillId: 'woodworking', profession: 'artisan', minProficiency: 5, materials: { wood: 2 }, maxLevel: 3 },
    { skillId: 'operations', profession: 'operator', minProficiency: 5, materials: { paper: 1 }, maxLevel: 3, vc: 5 },
  ],
  recipes: [
    {
      id: 'recipe-summary', profession: 'researcher',
      inputs: { materials: { paper: 1 }, vc: 0, energy: 5, timeMs: 60_000 },
      output: { key: 'summary', amount: 1, asset: false }, requiredSkills: ['note-taking'],
    },
    {
      id: 'recipe-plank', profession: 'engineer',
      inputs: { materials: { wood: 2 }, vc: 0, energy: 10, timeMs: 60_000 },
      output: { key: 'plank', amount: 3, asset: false }, requiredSkills: ['basic-carpentry'],
    },
    {
      id: 'recipe-repair-kit', profession: 'engineer',
      inputs: { materials: { wood: 3, iron: 1 }, vc: 5, energy: 15, timeMs: 120_000 },
      output: { key: 'repair-kit', amount: 1, asset: false }, requiredSkills: ['testing'],
    },
    {
      id: 'recipe-brief', profession: 'researcher',
      inputs: { materials: { paper: 2 }, vc: 3, energy: 10, timeMs: 90_000 },
      output: { key: 'brief', amount: 1, asset: false }, requiredSkills: ['editing'],
    },
    {
      id: 'recipe-carving', profession: 'artisan',
      inputs: { materials: { wood: 2 }, vc: 2, energy: 10, timeMs: 90_000 },
      output: { key: 'carving', amount: 1, asset: false }, requiredSkills: ['woodworking'],
    },
    {
      id: 'recipe-runbook', profession: 'operator',
      inputs: { materials: { paper: 1 }, vc: 2, energy: 5, timeMs: 60_000 },
      output: { key: 'runbook', amount: 1, asset: false }, requiredSkills: ['operations'],
    },
  ],
  store: [
    { key: 'wood', label: 'Wood', kind: 'material', priceVc: 3 },
    { key: 'paper', label: 'Paper', kind: 'material', priceVc: 2 },
    { key: 'iron', label: 'Iron', kind: 'material', priceVc: 4 },
    { key: 'basic-hammer', label: 'Basic hammer', kind: 'equipment', priceVc: 10, slot: 'tool' },
    { key: 'study-desk', label: 'Study desk', kind: 'equipment', priceVc: 20, slot: 'facility' },
    { key: 'shared-shelf', label: 'Shared shelf', kind: 'equipment', priceVc: 15, slot: 'facility' },
  ],
  quests: [
    {
      id: 'quest-first-summary', title: 'Write the first summary',
      description: 'Read the workspace notes and write summary.md that lists them.',
      profession: 'researcher', difficulty: 1, energyCost: 10, minCredit: 0, rewardVc: 20,
      acceptance: ['summary.md'],
    },
    {
      id: 'quest-plank-order', title: 'Deliver three planks',
      description: 'Turn two wood into three planks and leave them in the workspace.',
      profession: 'engineer', difficulty: 2, energyCost: 15, minCredit: 0, rewardVc: 30,
      acceptance: ['planks.md'],
    },
    {
      id: 'quest-trusted-research', title: 'Trusted research brief',
      description: 'Write a brief with sources; requires a reliable record.',
      profession: 'researcher', difficulty: 4, energyCost: 30, minCredit: 300, rewardVc: 120,
      acceptance: ['brief.md'],
    },
    {
      id: 'quest-auto-summary', title: 'Automatic first delivery',
      description: 'Read notes.md and write summary.md; the run is verified automatically.',
      profession: 'researcher', difficulty: 1, energyCost: 10, minCredit: 0, rewardVc: 20,
      acceptance: ['summary.md'],
    },
    {
      id: 'quest-daily-tidy', title: 'Tidy the workshop notes',
      description: 'Sort the notes into tidy.md; a low-risk daily job.',
      profession: 'operator', difficulty: 1, energyCost: 8, minCredit: 0, rewardVc: 15,
      acceptance: ['tidy.md'],
    },
    {
      id: 'quest-artisan-order', title: 'Carve a small figure',
      description: 'Produce carving.md describing the piece and its material use.',
      profession: 'artisan', difficulty: 2, energyCost: 12, minCredit: 0, rewardVc: 25,
      acceptance: ['carving.md'],
    },
    {
      id: 'quest-repair-order', title: 'Repair a broken tool',
      description: 'Write repair.md describing the fix; requires a solid engineer record.',
      profession: 'engineer', difficulty: 3, energyCost: 20, minCredit: 150, rewardVc: 60,
      acceptance: ['repair.md'],
    },
    {
      id: 'quest-trusted-ops', title: 'Trusted operations run',
      description: 'Run the documented maintenance checklist and write runbook.md.',
      profession: 'operator', difficulty: 4, energyCost: 25, minCredit: 300, rewardVc: 100,
      acceptance: ['runbook.md'],
    },
  ],
}
