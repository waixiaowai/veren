/**
 * The plugin-author economy's acceptance: birth tools stay free, an offer may only
 * go public when it has a verified author, a positive price, declared permissions
 * and compatibility, a trial never gains a forbidden tool, upgrades follow SemVer
 * and a plan really changes with the licensed tools and learned skill levels.
 *
 * 插件作者经济的验收：出生工具保持免费；只有作者已认证、价格为正、权限与兼容已声明时商品才可公开；试用绝不
 * 获得禁止工具；升级遵循 SemVer；计划真的随已授权工具与已学技能等级改变。
 *
 * @module @veren/game-domain/tests/plugin-economy
 */

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as domain from '../src/index.ts'
import {
  BASE_TOOLS_BY_PRESET, HOST_BASE_TOOLS, TRIAL_DENIED_TOOLS, baseTools, baseSteps, isBaseTool, planFor,
  trialLimits, upgradeOptions, validateOffer,
  type LicenseGrant, type OfferPolicy, type OfferVersionSpec, type PermissionSpec, type PluginOffer, type SkillSpec,
} from '../src/index.ts'

/** The trial policy the cases publish with. 用例发布时使用的试用政策。 */
const POLICY: OfferPolicy = { priceVc: 120, trialTokens: 4_000, trialMinutes: 10, upgradeNotes: 'minor updates are free' }

/** The permission spec of a version that needs nothing. 不需要任何权限的版本权限声明。 */
const NO_PERMISSIONS: PermissionSpec = { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false }

/** The permission spec a deploy tool needs, because it writes outside the workspace. 部署工具所需的权限声明，因为它会写到工作区之外。 */
const DEPLOY_PERMISSIONS: PermissionSpec = { ...NO_PERMISSIONS, externalWrites: true }

/** One licensed skill whose levels add different steps. 一项各等级追加不同步骤的授权技能。 */
const REVIEW: SkillSpec = {
  id: 'review', plugin: '@acme/dsh-tool-deploy', name: 'Code review', minProficiency: 10,
  levelSteps: { 1: ['read-diff'], 2: ['note-findings'], 3: ['summarize'] },
  budgetBonusBp: 2_500, checks: ['check:findings'],
}

/** A second licensed skill, so plans have more than one source. 第二项授权技能，使计划有多个来源。 */
const AUDIT: SkillSpec = {
  id: 'audit', plugin: '@acme/dsh-tool-audit', name: 'Audit', minProficiency: 0,
  levelSteps: { 1: ['scan'], 3: ['report'] }, budgetBonusBp: 1_000, checks: ['check:audit'],
}

/** One draft offer owned by a verified author. 一个由已认证作者持有的草稿商品。 */
const OFFER: PluginOffer = {
  name: '@acme/dsh-tool-deploy', title: 'Deploy', summary: 'Ship one build',
  authorPerson: 'person_1', authorVerified: true, status: 'draft', currentVersion: '1.0.0', policy: POLICY,
}

/** One clean version of that offer. 该商品的一个干净版本。 */
const VERSION: OfferVersionSpec = {
  version: '1.0.0', tools: [{ name: 'deploy' }], skills: [REVIEW], permissions: DEPLOY_PERMISSIONS,
  compatibility: { dsh: '>=0.2.1-rc.2 <0.3.0' }, knownIssues: [], changes: 'first release',
  issues: [], testEvidence: ['tests: unit'], tokenCost: 1_200, upgradeAdvice: 'stay on 1.x',
}

/** One version derived from the clean one by patching a few fields. 由干净版本打补丁得到的一个版本。 */
function versionWith(patch: Partial<OfferVersionSpec>): OfferVersionSpec {
  return { ...VERSION, ...patch }
}

/** One licence for one offer version. 某个商品版本的一份授权。 */
function licence(id: string, version: string, offerName = '@acme/dsh-tool-deploy'): LicenseGrant {
  return { id, personId: 'person_1', offerName, version, orderId: `order_${id}`, scope: ['run'], createTime: '2026-01-01T00:00:00Z' }
}

/** The two licensed plugins every plan case uses. 所有计划用例使用的两个已授权插件。 */
const LICENSES = [
  { version: '1.0.0', tools: [{ name: 'deploy' }, { name: 'rollback' }], skills: [REVIEW] },
  { version: '2.1.0', tools: [{ name: 'audit' }], skills: [AUDIT] },
]

/** The plan input of a licensed engineer with both skills learned. 同时学会两项技能的已授权工程师的计划输入。 */
const PLAN_INPUT = {
  profession: 'engineer', preset: 'engineer', licenses: LICENSES,
  skills: [{ skillId: 'review', level: 3 }, { skillId: 'audit', level: 2 }],
  acceptance: ['file:summary.md'], focus: 10,
}

describe('birth tools', () => {
  it('publishes one table per preset and keeps read/write/edit/pwsh as birth tools', () => {
    expect(Object.keys(BASE_TOOLS_BY_PRESET).sort()).toEqual(['artisan', 'engineer', 'operator', 'researcher', 'standard'])
    for (const name of ['read', 'write', 'edit', 'pwsh', 'web_search', 'todo_write']) expect(HOST_BASE_TOOLS).toContain(name)
    expect(baseTools('engineer')).toEqual(BASE_TOOLS_BY_PRESET['engineer'])
    expect(isBaseTool('read')).toBe(true)
    expect(isBaseTool('deploy')).toBe(false)
  })

  it('gives an unknown preset no ability beyond the narrowest standard set', () => {
    expect(baseTools('no-such-preset')).toEqual(BASE_TOOLS_BY_PRESET['standard'])
    expect(baseTools('')).toEqual(BASE_TOOLS_BY_PRESET['standard'])
  })
})

describe('offer validation', () => {
  it('publishes a clean offer with no issue at all', () => {
    expect(validateOffer(OFFER, VERSION)).toEqual([])
    expect(validateOffer(OFFER, VERSION, ['deploy'])).toEqual([])
  })

  it('refuses to sell a birth tool name', () => {
    const issues = validateOffer(OFFER, versionWith({ tools: [{ name: 'read' }, { name: 'deploy' }] }))
    expect(issues).toContain('base-tool-sold:read')
  })

  it('refuses an offer without a verified author', () => {
    const unclaimed: PluginOffer = {
      name: OFFER.name, title: OFFER.title, summary: OFFER.summary, authorPerson: OFFER.authorPerson,
      status: OFFER.status, policy: OFFER.policy,
    }
    expect(validateOffer({ ...OFFER, authorPerson: ' ' }, VERSION)).toContain('author-missing')
    expect(validateOffer({ ...OFFER, authorVerified: false }, VERSION)).toContain('author-not-verified')
    expect(validateOffer(unclaimed, VERSION)).toContain('author-not-verified')
  })

  it('refuses an offer whose price is not positive', () => {
    expect(validateOffer({ ...OFFER, policy: undefined }, VERSION)).toContain('price-not-positive')
    expect(validateOffer({ ...OFFER, policy: { ...POLICY, priceVc: 0 } }, VERSION)).toContain('price-not-positive')
  })

  it('refuses a version that leaves a tool permission undeclared', () => {
    const tools = [{ name: 'deploy' }, { name: 'http_request' }, { name: 'read_credentials' }]
    const undeclared = versionWith({ tools, permissions: NO_PERMISSIONS })
    expect(validateOffer(OFFER, undeclared)).toEqual([
      'permission-undeclared:deploy', 'permission-undeclared:http_request', 'permission-undeclared:read_credentials',
    ])
    const declared = versionWith({
      tools, permissions: { ...NO_PERMISSIONS, externalWrites: true, network: ['https'], credentials: ['git-token'] },
    })
    expect(validateOffer(OFFER, declared)).toEqual([])
  })

  it('refuses a version without a compatibility declaration or with an unregistered tool', () => {
    expect(validateOffer(OFFER, versionWith({ compatibility: { dsh: ' ' } }))).toContain('compatibility-missing')
    expect(validateOffer(OFFER, VERSION, ['deploy', 'other'])).toEqual([])
    expect(validateOffer(OFFER, VERSION, ['other'])).toEqual(['tool-not-registered:deploy'])
  })
})

describe('trials', () => {
  it('caps tokens and minutes, restricts the workspace and never grants a forbidden tool', () => {
    const version = versionWith({
      tools: [{ name: 'run-tests' }, { name: 'format' }, { name: 'pwsh' }, { name: 'publish' }, { name: 'read_credentials' }],
    })
    const limits = trialLimits({ ...POLICY, trialTokens: 3_000.4, trialMinutes: 9.6 }, version)
    expect(limits.trialTokens).toBe(3_000)
    expect(limits.trialMinutes).toBe(10)
    expect(limits.workspace).toBe('trial-restricted')
    expect(limits.tools).toEqual(['format', 'run-tests'])
    for (const denied of ['pwsh', 'publish', 'read_credentials']) expect(TRIAL_DENIED_TOOLS).toContain(denied)
  })

  it('keeps workspace writes inside a trial, because only the restricted workspace changes', () => {
    const limits = trialLimits(POLICY, versionWith({ tools: [{ name: 'write' }, { name: 'edit' }, { name: 'read' }] }))
    expect(limits.tools).toEqual(['edit', 'read', 'write'])
  })
})

describe('upgrades', () => {
  it('offers newer versions with a SemVer decision basis and never revokes an existing licence', () => {
    const options = upgradeOptions([licence('lic_1', '1.0.0'), licence('lic_2', '2.0.0')], [
      { ...VERSION, version: '1.0.0' }, { ...VERSION, version: '1.1.0' }, { ...VERSION, version: '2.0.0' },
      { ...VERSION, version: '9.0.0', offer: '@other/dsh-tool' },
    ])
    expect(options.map(option => [option.fromVersion, option.toVersion, option.reason, option.free])).toEqual([
      ['1.0.0', '1.1.0', 'same-major', true],
      ['1.0.0', '2.0.0', 'already-owned', false],
    ])
    expect(options.every(option => option.delistedKeepsLicense)).toBe(true)
  })

  it('offers nothing when no version is newer than the licence', () => {
    expect(upgradeOptions([licence('lic_1', '1.0.0')], [{ ...VERSION, version: '1.0.0' }])).toEqual([])
  })
})

describe('plans', () => {
  it('keeps only birth tools and profession steps when nothing is licensed', () => {
    const plan = planFor({ profession: 'engineer', preset: 'engineer', licenses: [], skills: [], acceptance: ['file:a.md'], focus: 10 })
    expect(plan.tools).toEqual([...baseTools('engineer')].sort())
    expect(plan.steps).toEqual(baseSteps('engineer'))
    expect(plan.skills).toEqual([])
    expect(plan.checks).toEqual(['file:a.md'])
    expect(plan.tokenBudget).toBe(10 * 2_000)
    expect(plan.risksRemoved).toEqual([])
  })

  it('adds the licensed tools to the birth tools without duplicates', () => {
    const plan = planFor(PLAN_INPUT)
    for (const name of ['audit', 'deploy', 'rollback', 'read', 'pwsh']) expect(plan.tools).toContain(name)
    expect(new Set(plan.tools).size).toBe(plan.tools.length)
    expect(plan.tools).toEqual([...plan.tools].sort())
  })

  it('lets a licensed skill change steps, budget and checks', () => {
    const bare = planFor({ ...PLAN_INPUT, licenses: [], skills: [] })
    const licensed = planFor({ ...PLAN_INPUT, skills: [{ skillId: 'review', level: 1 }] })
    expect(licensed.steps).toEqual(expect.arrayContaining(['read-diff']))
    expect(licensed.steps.length).toBeGreaterThan(bare.steps.length)
    expect(licensed.tokenBudget).toBeGreaterThan(bare.tokenBudget)
    expect(licensed.checks).toEqual(expect.arrayContaining(['check:findings']))
    expect(licensed.risksRemoved).toEqual(['risk:review'])
  })

  it('applies every level step up to the learned level, and reports the source plugin', () => {
    const first = planFor({ ...PLAN_INPUT, skills: [{ skillId: 'review', level: 1 }] })
    const third = planFor({ ...PLAN_INPUT, skills: [{ skillId: 'review', level: 3 }] })
    expect(first.steps).toContain('read-diff')
    expect(first.steps).not.toContain('summarize')
    expect(third.steps).toEqual(expect.arrayContaining(['read-diff', 'note-findings', 'summarize']))
    expect(third.skills).toEqual([{
      skillId: 'review', level: 3, plugin: '@acme/dsh-tool-deploy', name: 'Code review',
      addedSteps: ['read-diff', 'note-findings', 'summarize'],
    }])
  })

  it('sums every effective skill budget bonus on top of the focus-derived budget', () => {
    const plan = planFor(PLAN_INPUT)
    expect(plan.tokenBudget).toBe(Math.floor(10 * 2_000 * (10_000 + 2_500 + 1_000) / 10_000))
    expect(plan.skills.map(skill => skill.skillId)).toEqual(['audit', 'review'])
  })

  it('hashes the same facts to the same fingerprint whatever the input order', () => {
    const forward = planFor(PLAN_INPUT)
    const reversed = planFor({
      ...PLAN_INPUT, licenses: [...LICENSES].reverse(), skills: [...PLAN_INPUT.skills].reverse(),
      acceptance: ['file:summary.md'],
    })
    expect(reversed.fingerprint).toBe(forward.fingerprint)
    expect(reversed).toEqual(forward)
    const stronger = planFor({ ...PLAN_INPUT, skills: [{ skillId: 'review', level: 3 }, { skillId: 'audit', level: 3 }] })
    expect(stronger.fingerprint).not.toBe(forward.fingerprint)
  })
})

describe('the new surface keeps the old vocabulary out', () => {
  /** Every source module of the package. 包内全部源码模块。 */
  const SOURCES = readdirSync(fileURLToPath(new URL('../src', import.meta.url)))
    .filter(name => name.endsWith('.ts'))
    .map(name => readFileSync(fileURLToPath(new URL(`../src/${name}`, import.meta.url)), 'utf8'))

  it('declares no equipment, slot, durability, material, inventory or recipe concept', () => {
    const retired = /\b(equipment|equip|unequip|slot|durability|maintain|wear|materials?|inventory|capacity|recipes?|craft)\b/i
    expect(SOURCES.length).toBeGreaterThan(5)
    for (const source of SOURCES) expect(retired.test(source)).toBe(false)
  })

  it('no longer exports the retired execution plan or the equipment economy names', () => {
    const retired = [
      'executionPlan', 'canCraft', 'craft', 'canEquip', 'equip', 'unequip', 'maintain', 'canUse',
      'efficiencyBps', 'canPay', 'canLearn', 'learnSkill', 'rulesOf', 'skillEffects', 'skillAcceptanceOf',
      'toolPluginOf', 'TOOL_PLUGINS', 'BASE_TOOLS', 'SKILL_RULES', 'EQUIPMENT_SLOTS', 'USE_FLOOR',
    ]
    for (const name of retired) expect(Object.hasOwn(domain, name)).toBe(false)
    expect(typeof domain.planFor).toBe('function')
    expect(typeof domain.baseSteps).toBe('function')
  })

  it('returns a plan without the old asset fields', () => {
    const plan = planFor(PLAN_INPUT)
    expect(Object.hasOwn(plan, 'assets')).toBe(false)
    expect(Object.hasOwn(plan, 'refused')).toBe(false)
  })
})
