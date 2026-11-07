/**
 * The character book's acceptance: one durable row per person, rules applied on
 * write, and every read assembled from committed rows.
 *
 * 角色簿的验收：每人一行持久记录、写入时应用规则、每次读取都由已提交行组装。
 *
 * @module @veren/game-character/tests/character
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CharacterBook } from '../src/character.ts'
import { STARTER_CATALOG } from '../src/content.ts'
import { CHARACTER_ENTITIES } from '../src/entities.ts'
import { LocalInstallRegistry, packageNameOf } from '../src/install.ts'
import { StudioBook, escrowAccount, studioAccount } from '../src/studio.ts'
import { GameMarket } from '../src/market.ts'
import { KeyedLock } from '../src/lock.ts'
import { AssetBook } from '../src/asset.ts'
import { RunMetricBook } from '../src/metrics.ts'
import { renderGameUi } from '../src/ui.ts'
import type { Equipment, ProfessionId, WorkOffer } from '@veren/game-domain'

/** One booted book over a fresh in-memory database. 一个建在全新内存库上的角色簿。 */
async function boot(): Promise<{ readonly book: CharacterBook; readonly source: DataSource; dispose(): Promise<void> }> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  return { book: new CharacterBook(source), source, dispose: async () => { await source.destroy() } }
}

/** The engineer used by the cases. 用例使用的工程职业。 */
const ENGINEER = 'engineer' as ProfessionId

/** One work offer. 一份工作。 */
const OFFER: WorkOffer = {
  id: 'work_1', profession: ENGINEER, difficulty: 2, energyCost: 20, minCredit: 0, rewardVc: 30,
}

/** One installed tool. 一件已安装工具。 */
const TOOL: Equipment = {
  id: 'tool_1', slot: 'tool', label: 'hammer', installRef: 'plugin:hammer', durability: 60,
}

describe('character book', () => {
  it('creates one character with public starting numbers and a proficiency row', async () => {
    const booted = await boot()
    try {
      const created = await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      expect(created.attributes).toEqual({ energy: 80, focus: 500, credit: 100, mood: 60 })
      expect(created.proficiency).toEqual({ engineer: 0 })
      expect(created.skills).toEqual([])
      expect(created.equipment).toEqual([])
    } finally {
      await booted.dispose()
    }
  })

  it('restores energy on rest and clamps at the public bound', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      const rested = await booted.book.rest('person_1', 5)
      expect(rested.attributes.energy).toBe(100)
      expect((await booted.book.read('person_1')).attributes.energy).toBe(100)
    } finally {
      await booted.dispose()
    }
  })

  it('persists the energy, proficiency, credit and mood of a successful job', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      const saved = await booted.book.applyWork('person_1', OFFER, true)
      expect(saved.rewardVc).toBe(30)
      expect(saved.proficiencyGain).toBeGreaterThan(0)
      const stored = await booted.book.read('person_1')
      expect(stored.attributes.energy).toBe(60)
      expect(stored.attributes.credit).toBeGreaterThan(100)
      expect(stored.proficiency['engineer']).toBe(saved.proficiencyGain)
    } finally {
      await booted.dispose()
    }
  })

  it('records a failed job as no reward with a lower mood', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      const saved = await booted.book.applyWork('person_1', OFFER, false)
      expect(saved.rewardVc).toBe(0)
      expect(saved.proficiencyGain).toBe(0)
      expect((await booted.book.read('person_1')).attributes.mood).toBeLessThan(60)
    } finally {
      await booted.dispose()
    }
  })

  it('equips one item per slot and persists maintenance', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      const equipped = await booted.book.equipItem('person_1', TOOL)
      expect(equipped.equipment[0]?.id).toBe('tool_1')
      await expect(booted.book.equipItem('person_1', { ...TOOL, id: 'tool_2' })).rejects.toThrow('slot-occupied')
      const repaired = await booted.book.maintainItem('person_1', 'tool_1', 90)
      expect(repaired.equipment[0]?.durability).toBe(100)
    } finally {
      await booted.dispose()
    }
  })

  it('learns a skill by consuming exactly the granted materials', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.grantItems('person_1', { wood: 3 })
      const learned = await booted.book.learn('person_1', {
        skillId: 's1', profession: ENGINEER, minProficiency: 0, materials: { wood: 2 }, maxLevel: 3,
      })
      expect(learned.skills).toEqual([{ skillId: 's1', level: 1 }])
      expect(learned.inventory['wood']).toBe(1)
      await expect(booted.book.learn('person_1', {
        skillId: 's2', profession: ENGINEER, minProficiency: 0, materials: { wood: 99 }, maxLevel: 3,
      })).rejects.toThrow('missing-materials')
    } finally {
      await booted.dispose()
    }
  })

  it('crafts from persisted materials and consumes them exactly', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.grantItems('person_1', { wood: 4 })
      const crafted = await booted.book.craftRecipe('person_1', {
        id: 'recipe_1', profession: ENGINEER,
        inputs: { materials: { wood: 2 }, vc: 0, energy: 10, timeMs: 1_000 },
        output: { key: 'plank', amount: 3, asset: false }, requiredSkills: [],
      }, true)
      expect(crafted.success).toBe(true)
      expect(crafted.output).toEqual({ key: 'plank', amount: 3 })
      const stored = await booted.book.read('person_1')
      expect(stored.inventory['wood']).toBe(2)
      expect(stored.inventory['plank']).toBe(3)
      expect(stored.attributes.energy).toBe(70)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses equipment whose install reference is not a real installed package', async () => {
    const booted = await boot()
    const root = await mkdtemp(join(tmpdir(), 'game-install-'))
    try {
      await mkdir(join(root, 'installed-tool'), { recursive: true })
      await writeFile(join(root, 'installed-tool', 'package.json'), '{"name":"installed-tool"}')
      const registry = new LocalInstallRegistry(root)
      expect(registry.isInstalled('plugin:installed-tool')).toBe(true)
      expect(registry.isInstalled('missing-tool')).toBe(false)
      const installed = new CharacterBook(booted.source, Date.now, registry)
      await installed.create({ personId: 'person_2', name: 'Bob', profession: 'engineer' })
      await expect(installed.equipItem('person_2', TOOL)).rejects.toThrow('not-installed')
    } finally {
      await rm(root, { recursive: true, force: true })
      await booted.dispose()
    }
  })
})

describe('quests', () => {
  it('seeds the starter quests once', async () => {
    const booted = await boot()
    try {
      const first = await booted.book.seedQuests()
      const second = await booted.book.seedQuests()
      expect(first).toHaveLength(STARTER_CATALOG.quests.length)
      expect(second).toHaveLength(STARTER_CATALOG.quests.length)
      expect(first.every(quest => quest.status === 'open')).toBe(true)
    } finally {
      await booted.dispose()
    }
  })

  it('takes one open quest, pays it on success and refuses a repeat', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'researcher' })
      await booted.book.seedQuests()
      const taken = await booted.book.takeQuest('person_1', 'quest-first-summary')
      expect(taken.status).toBe('taken')
      await expect(booted.book.takeQuest('person_1', 'quest-first-summary')).rejects.toThrow('already taken')
      const done = await booted.book.completeQuest('person_1', 'quest-first-summary', true)
      expect(done.success).toBe(true)
      expect(done.rewardVc).toBe(20)
      expect((await booted.book.walletOf('person_1')).available).toBe(20)
      const stored = await booted.book.read('person_1')
      expect(stored.attributes.energy).toBe(70)
      expect(stored.proficiency['researcher']).toBeGreaterThan(0)
      await expect(booted.book.completeQuest('person_1', 'quest-first-summary', true)).rejects.toThrow('not taken')
    } finally {
      await booted.dispose()
    }
  })

  it('keeps one state per character, enforces the profession and lists personal status', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'alice', name: 'Alice', profession: 'researcher' })
      await booted.book.create({ personId: 'bob', name: 'Bob', profession: 'researcher' })
      await booted.book.seedQuests()
      await booted.book.takeQuest('alice', 'quest-first-summary')
      await booted.book.completeQuest('alice', 'quest-first-summary', true)
      const alice = (await booted.book.listQuests('alice')).find(quest => quest.id === 'quest-first-summary')
      const bob = (await booted.book.listQuests('bob')).find(quest => quest.id === 'quest-first-summary')
      expect(alice?.status).toBe('completed')
      expect(bob?.status).toBe('open')
      await booted.book.takeQuest('bob', 'quest-first-summary')
      expect((await booted.book.listQuests('bob')).find(quest => quest.id === 'quest-first-summary')?.status).toBe('taken')
      await expect(booted.book.takeQuest('bob', 'quest-artisan-order')).rejects.toThrow('profession-mismatch')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a quest whose credit floor the character does not meet', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'researcher' })
      await booted.book.seedQuests()
      await expect(booted.book.takeQuest('person_1', 'quest-trusted-research')).rejects.toThrow('credit-too-low')
    } finally {
      await booted.dispose()
    }
  })
})

describe('wallet', () => {
  it('issues once per business key and keeps balances non-negative', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.wallet.issue('person_1', 40, 'issue:1', 'test')
      await booted.book.wallet.issue('person_1', 40, 'issue:1', 'test')
      expect((await booted.book.walletOf('person_1')).available).toBe(40)
      await expect(booted.book.wallet.pay('person_2', 'person_1', 10, 'pay:1')).rejects.toThrow('insufficient funds')
      await booted.book.wallet.pay('person_1', 'person_2', 15, 'pay:2')
      expect((await booted.book.walletOf('person_1')).available).toBe(25)
      expect((await booted.book.walletOf('person_2')).available).toBe(15)
      expect((await booted.book.wallet.history('person_1')).length).toBe(2)
    } finally {
      await booted.dispose()
    }
  })

  it('buys store materials once per request and refuses when funds are short', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.wallet.issue('person_1', 50, 'issue:shop')
      const first = await booted.book.buy('person_1', 'wood', 2, 'buy-1')
      expect(first.applied).toBe(true)
      expect(first.available).toBe(44)
      expect(first.state.inventory['wood']).toBe(2)
      const again = await booted.book.buy('person_1', 'wood', 2, 'buy-1')
      expect(again.applied).toBe(false)
      expect(again.available).toBe(44)
      expect(again.state.inventory['wood']).toBe(2)
      await expect(booted.book.buy('person_1', 'wood', 1_000, 'buy-2')).rejects.toThrow(/capacity|insufficient funds/)
    } finally {
      await booted.dispose()
    }
  })

  it('buys equipment from the store, equips it and wears it after one job', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.wallet.issue('person_1', 30, 'issue:equipment')
      const bought = await booted.book.buyEquipment('person_1', 'basic-hammer', '@veren/game-character', 'eq-1')
      expect(bought.applied).toBe(true)
      expect(bought.available).toBe(20)
      const owned = bought.owned
      if (owned === undefined) throw new Error('expected the bought equipment')
      const equipped = await booted.book.equipItem('person_1', owned)
      expect(equipped.equipment[0]?.durability).toBe(100)
      await booted.book.applyWork('person_1', OFFER, true)
      expect((await booted.book.read('person_1')).equipment[0]?.durability).toBe(95)
      const again = await booted.book.buyEquipment('person_1', 'basic-hammer', '@veren/game-character', 'eq-1')
      expect(again.applied).toBe(false)
      expect(again.available).toBe(20)
    } finally {
      await booted.dispose()
    }
  })
  it('buys a facility item into the facility slot', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.wallet.issue('person_1', 30, 'issue:facility')
      const bought = await booted.book.buyEquipment('person_1', 'study-desk', '@veren/game-character', 'facility-1')
      expect(bought.owned?.slot).toBe('facility')
      expect(bought.available).toBe(10)
      const owned = bought.owned
      if (owned === undefined) throw new Error('expected the facility')
      expect((await booted.book.equipItem('person_1', owned)).equipment[0]?.slot).toBe('facility')
    } finally {
      await booted.dispose()
    }
  })
})

describe('vc costs', () => {  it('charges crafting VC to the recycle account', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.grantItems('person_1', { wood: 4 })
      await booted.book.wallet.issue('person_1', 20, 'issue:craft')
      const crafted = await booted.book.craftRecipe('person_1', {
        id: 'recipe_1', profession: ENGINEER,
        inputs: { materials: { wood: 2 }, vc: 5, energy: 10, timeMs: 1_000 },
        output: { key: 'plank', amount: 3, asset: false }, requiredSkills: [],
      }, true, 'craft-req-1')
      expect(crafted.success).toBe(true)
      expect((await booted.book.walletOf('person_1')).available).toBe(15)
      expect((await booted.book.walletOf('system:recycle')).available).toBe(5)
    } finally {
      await booted.dispose()
    }
  })

  it('charges learning VC and maintenance cost', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.wallet.issue('person_1', 20, 'issue:learn')
      await booted.book.learn('person_1', {
        skillId: 's1', profession: ENGINEER, minProficiency: 0, materials: {}, maxLevel: 3, vc: 5,
      }, 'learn-req-1')
      expect((await booted.book.walletOf('person_1')).available).toBe(15)
      await booted.book.equipItem('person_1', TOOL)
      await booted.book.maintainItem('person_1', 'tool_1', 10, 3, 'maintain-req-1')
      expect((await booted.book.walletOf('person_1')).available).toBe(12)
      expect((await booted.book.walletOf('system:recycle')).available).toBe(8)
    } finally {
      await booted.dispose()
    }
  })
})

describe('studios and contracts', () => {
  it('creates a studio, takes contributions and escrows a contract', async () => {
    const booted = await boot()
    try {
      await booted.book.wallet.issue('organizer', 200, 'issue:org')
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const created = await studios.createStudio('organizer', 'Builders')
      await studios.addMember(created.studio.id, 'organizer', 'worker', 'worker')
      await studios.addMember(created.studio.id, 'organizer', 'reviewer', 'reviewer')
      expect(await studios.contribute(created.studio.id, 'organizer', 10, 'c1')).toBe(10)
      expect(await studios.studioWallet(created.studio.id)).toBe(10)
      const contract = await studios.createContract({
        studioId: created.studio.id, title: 'Build a tool',
        organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 100, workerBps: 5_000, reviewerBps: 2_000,
      })
      expect(contract.status).toBe('draft')
      const funded = await studios.fundContract(contract.id, 'organizer', 'f1')
      expect(funded.status).toBe('funded')
      expect((await booted.book.walletOf(escrowAccount(contract.id))).available).toBe(100)
      const accepted = await studios.acceptContract(contract.id, 'worker')
      expect(accepted.status).toBe('accepted')
      const settled = await studios.settleContract(contract.id, 'reviewer', true, 's1')
      expect(settled.status).toBe('settled')
      expect((await booted.book.walletOf('worker')).available).toBe(50)
      expect((await booted.book.walletOf('reviewer')).available).toBe(20)
      expect((await booted.book.walletOf('organizer')).available).toBe(120)
      expect((await booted.book.walletOf(escrowAccount(contract.id))).available).toBe(0)
    } finally {
      await booted.dispose()
    }
  })

  it('refuses bad splits and non-party actions, and refunds a failed contract', async () => {
    const booted = await boot()
    try {
      await booted.book.wallet.issue('organizer', 100, 'issue:org2')
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const studio = await studios.createStudio('organizer', 'Builders')
      await expect(studios.createContract({
        studioId: studio.studio.id, title: 'bad', organizer: 'organizer', worker: 'worker',
        reviewer: 'reviewer', totalVc: 100, workerBps: 9_000, reviewerBps: 2_000,
      })).rejects.toThrow('splits')
      const contract = await studios.createContract({
        studioId: studio.studio.id, title: 'Build a tool',
        organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 100, workerBps: 5_000, reviewerBps: 2_000,
      })
      await expect(studios.fundContract(contract.id, 'worker', 'f2')).rejects.toThrow('only the organizer')
      await studios.fundContract(contract.id, 'organizer', 'f3')
      await expect(studios.acceptContract(contract.id, 'organizer')).rejects.toThrow('only the named worker')
      await studios.acceptContract(contract.id, 'worker')
      await expect(studios.settleContract(contract.id, 'worker', true, 's2')).rejects.toThrow('only the named reviewer')
      const refunded = await studios.settleContract(contract.id, 'reviewer', false, 's3')
      expect(refunded.status).toBe('refunded')
      expect((await booted.book.walletOf('organizer')).available).toBe(100)
      expect((await booted.book.walletOf(escrowAccount(contract.id))).available).toBe(0)
    } finally {
      await booted.dispose()
    }
  })
})

describe('player market', () => {
  it('moves goods into a listing, sells them once, and returns a cancelled listing', async () => {
    const booted = await boot()
    try {
      const market = new GameMarket(booted.source, booted.book.wallet)
      await booted.book.create({ personId: 'seller', name: 'Seller', profession: 'engineer' })
      await booted.book.create({ personId: 'buyer', name: 'Buyer', profession: 'engineer' })
      await booted.book.wallet.issue('buyer', 20, 'issue:buyer')
      await booted.book.grantItems('seller', { wood: 4 })
      const listed = await market.list('seller', 'wood', 2, 5)
      expect(listed.status).toBe('open')
      expect((await booted.book.read('seller')).inventory['wood']).toBe(2)
      const sold = await market.buy('buyer', listed.id, 'buy-1')
      expect(sold.status).toBe('sold')
      expect((await booted.book.walletOf('buyer')).available).toBe(15)
      expect((await booted.book.walletOf('seller')).available).toBe(5)
      expect((await booted.book.read('buyer')).inventory['wood']).toBe(2)
      const repeat = await market.buy('buyer', listed.id, 'buy-1')
      expect(repeat.status).toBe('sold')
      expect((await booted.book.walletOf('buyer')).available).toBe(15)
      const second = await market.list('seller', 'wood', 1, 3)
      const cancelled = await market.cancel('seller', second.id)
      expect(cancelled.status).toBe('cancelled')
      expect((await booted.book.read('seller')).inventory['wood']).toBe(2)
    } finally {
      await booted.dispose()
    }
  })

  it('leaves both sides untouched when the buyer cannot cover the full fee-inclusive price', async () => {
    const booted = await boot()
    try {
      const market = new GameMarket(booted.source, booted.book.wallet)
      await booted.book.create({ personId: 'short-seller', name: 'Seller', profession: 'engineer' })
      await booted.book.create({ personId: 'short-buyer', name: 'Buyer', profession: 'engineer' })
      await booted.book.wallet.issue('short-buyer', 95, 'issue:short')
      await booted.book.grantItems('short-seller', { wood: 1 })
      const listed = await market.list('short-seller', 'wood', 1, 100)
      await expect(market.buy('short-buyer', listed.id, 'short-buy')).rejects.toThrow('insufficient funds')
      expect((await booted.book.walletOf('short-buyer')).available).toBe(95)
      expect((await booted.book.walletOf('short-seller')).available).toBe(0)
      expect((await market.listAll()).find(item => item.id === listed.id)?.status).toBe('open')
    } finally {
      await booted.dispose()
    }
  })

  it('charges the seller a platform fee on a sale', async () => {    const booted = await boot()
    try {
      const market = new GameMarket(booted.source, booted.book.wallet)
      await booted.book.create({ personId: 'fee-seller', name: 'Seller', profession: 'engineer' })
      await booted.book.create({ personId: 'fee-buyer', name: 'Buyer', profession: 'engineer' })
      await booted.book.wallet.issue('fee-buyer', 200, 'issue:fee-buyer')
      await booted.book.grantItems('fee-seller', { wood: 1 })
      const listed = await market.list('fee-seller', 'wood', 1, 100)
      expect(listed.feeVc).toBe(5)
      await market.buy('fee-buyer', listed.id, 'fee-buy')
      expect((await booted.book.walletOf('fee-buyer')).available).toBe(100)
      expect((await booted.book.walletOf('fee-seller')).available).toBe(95)
    } finally {
      await booted.dispose()
    }
  })
})

describe('concurrency', () => {
  it('serializes actions that share one key', async () => {
    const lock = new KeyedLock()
    const order: string[] = []
    const first = lock.run('k', async () => { order.push('a-start'); await new Promise(resolve => setTimeout(resolve, 20)); order.push('a-end') })
    const second = lock.run('k', async () => { order.push('b-start'); order.push('b-end') })
    await Promise.all([first, second])
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end'])
  })

  it('sells one listing to exactly one of two concurrent buyers', async () => {
    const booted = await boot()
    try {
      const market = new GameMarket(booted.source, booted.book.wallet)
      for (const id of ['seller', 'buyer-a', 'buyer-b']) {
        await booted.book.create({ personId: id, name: id, profession: 'engineer' })
        await booted.book.wallet.issue(id, 100, `issue:${id}`)
      }
      await booted.book.grantItems('seller', { wood: 1 })
      const listed = await market.list('seller', 'wood', 1, 50)
      const results = await Promise.allSettled([
        market.buy('buyer-a', listed.id, 'race-a'),
        market.buy('buyer-b', listed.id, 'race-b'),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
      expect((await booted.book.walletOf('seller')).available).toBe(148)
      const stockA = await booted.book.read('buyer-a')
      const stockB = await booted.book.read('buyer-b')
      expect((stockA.inventory['wood'] ?? 0) + (stockB.inventory['wood'] ?? 0)).toBe(1)
      expect((await booted.book.walletOf('buyer-a')).available + (await booted.book.walletOf('buyer-b')).available).toBe(150)
    } finally {
      await booted.dispose()
    }
  })

  it('keeps stock within capacity when two purchases race', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'cap-racer', name: 'Cap', profession: 'engineer' })
      await booted.book.wallet.issue('cap-racer', 100, 'issue:cap')
      const results = await Promise.allSettled([
        booted.book.buy('cap-racer', 'wood', 15, 'cap-a'),
        booted.book.buy('cap-racer', 'wood', 15, 'cap-b'),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect((await booted.book.read('cap-racer')).inventory['wood']).toBe(15)
      expect((await booted.book.walletOf('cap-racer')).available).toBe(55)
    } finally {
      await booted.dispose()
    }
  })

  it('lists stock only once when two listings race', async () => {    const booted = await boot()
    try {
      const market = new GameMarket(booted.source, booted.book.wallet)
      await booted.book.create({ personId: 'list-racer', name: 'Lister', profession: 'engineer' })
      await booted.book.grantItems('list-racer', { wood: 1 })
      const results = await Promise.allSettled([
        market.list('list-racer', 'wood', 1, 5),
        market.list('list-racer', 'wood', 1, 6),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect((await market.listAll()).filter(row => row.seller === 'list-racer')).toHaveLength(1)
      expect((await booted.book.read('list-racer')).inventory['wood']).toBe(0)
    } finally {
      await booted.dispose()
    }
  })

  it('approves and pays one studio decision when two approvals race', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'dec-owner', name: 'Owner', profession: 'engineer' })
      await booted.book.create({ personId: 'dec-member', name: 'Member', profession: 'engineer' })
      await booted.book.wallet.issue('dec-owner', 50, 'issue:dec')
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const created = await studios.createStudio('dec-owner', 'Deciders')
      await studios.addMember(created.studio.id, 'dec-owner', 'dec-member', 'member')
      await studios.contribute(created.studio.id, 'dec-owner', 20, 'dec-fund')
      const decision = await studios.proposeDecision(created.studio.id, 'dec-member', 'pay member', 10, 'dec-member')
      const results = await Promise.allSettled([
        studios.approveDecision(created.studio.id, 'dec-owner', decision.id),
        studios.approveDecision(created.studio.id, 'dec-owner', decision.id),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect((await booted.book.walletOf('dec-member')).available).toBe(10)
      expect(await studios.studioWallet(created.studio.id)).toBe(10)
    } finally {
      await booted.dispose()
    }
  })

  it('applies one quest completion even when two run finishes race', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'racer', name: 'Racer', profession: 'researcher' })
      await booted.book.seedQuests()
      await booted.book.takeQuest('racer', 'quest-first-summary')
      const results = await Promise.allSettled([
        booted.book.completeQuest('racer', 'quest-first-summary', true),
        booted.book.completeQuest('racer', 'quest-first-summary', true),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect((await booted.book.read('racer')).attributes.energy).toBe(70)
      expect((await booted.book.walletOf('racer')).available).toBe(20)
    } finally {
      await booted.dispose()
    }
  })

  it('pays one contract settlement when two reviewer calls race', async () => {
    const booted = await boot()
    try {
      await booted.book.wallet.issue('organizer', 200, 'issue:race-org')
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const created = await studios.createStudio('organizer', 'Racers')
      await studios.addMember(created.studio.id, 'organizer', 'worker', 'worker')
      await studios.addMember(created.studio.id, 'organizer', 'reviewer', 'reviewer')
      const contract = await studios.createContract({
        studioId: created.studio.id, title: 'race', organizer: 'organizer', worker: 'worker', reviewer: 'reviewer',
        totalVc: 100, workerBps: 5_000, reviewerBps: 2_000,
      })
      await studios.fundContract(contract.id, 'organizer', 'fund-race')
      await studios.acceptContract(contract.id, 'worker')
      const results = await Promise.allSettled([
        studios.settleContract(contract.id, 'reviewer', true, 'settle-a'),
        studios.settleContract(contract.id, 'reviewer', true, 'settle-b'),
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect((await booted.book.walletOf('worker')).available).toBe(50)
      expect((await booted.book.walletOf('reviewer')).available).toBe(20)
    } finally {
      await booted.dispose()
    }
  })
})

describe('capability assets', () => {
  it('publishes, revises and records which version each run used', async () => {
    const booted = await boot()
    try {
      const assets = new AssetBook(booted.source)
      const first = await assets.publish({ kind: 'skill', name: 'code review', profession: 'engineer', owner: 'author', note: 'v1' })
      expect(first.version).toBe(1)
      await assets.recordUsage('run-a', first.id)
      const revised = await assets.revise(first.id, 'author', 'cover more cases')
      expect(revised.version).toBe(2)
      await assets.recordUsage('run-b', first.id)
      expect(await assets.usages(first.id)).toEqual([{ runId: 'run-a', version: 1 }, { runId: 'run-b', version: 2 }])
      expect((await assets.asset(first.id))?.version).toBe(2)
    } finally {
      await booted.dispose()
    }
  })
  it('contributes materials to shared stock and funds public decisions', async () => {
    const booted = await boot()
    try {
      await booted.book.wallet.issue('owner', 50, 'issue:decision')
      await booted.book.create({ personId: 'owner', name: 'Owner', profession: 'engineer' })
      await booted.book.create({ personId: 'member', name: 'Member', profession: 'engineer' })
      await booted.book.grantItems('member', { wood: 3 })
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const studio = await studios.createStudio('owner', 'Deciders')
      await studios.addMember(studio.studio.id, 'owner', 'member', 'member')
      expect(await studios.contributeStock(studio.studio.id, 'member', 'wood', 2)).toBe(2)
      expect((await booted.book.read('member')).inventory['wood']).toBe(1)
      expect(await studios.studioStock(studio.studio.id)).toEqual({ wood: 2 })
      await studios.contribute(studio.studio.id, 'owner', 20, 'fund-1')
      const decision = await studios.proposeDecision(studio.studio.id, 'member', 'buy supplies', 5, 'member')
      expect(decision.status).toBe('proposed')
      await expect(studios.approveDecision(studio.studio.id, 'member', decision.id)).rejects.toThrow('owner')
      const executed = await studios.approveDecision(studio.studio.id, 'owner', decision.id)
      expect(executed.status).toBe('executed')
      expect((await booted.book.walletOf('member')).available).toBe(5)
      expect((await studios.studioWallet(studio.studio.id))).toBe(15)
    } finally {
      await booted.dispose()
    }
  })
})

describe('autonomous projects', () => {
  it('creates, completes and re-reads a project without an employer', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      const project = await booted.book.createProject({
        owner: 'person_1', title: 'tidy the notes', kind: 'tidy',
        workspace: '/tmp/work', acceptance: ['notes.md'],
      })
      expect(project.status).toBe('open')
      expect(await booted.book.projectsOf('person_1')).toHaveLength(1)
      const done = await booted.book.completeProject(project.id, true)
      expect(done.status).toBe('completed')
      expect((await booted.book.completeProject(project.id, true)).status).toBe('completed')
      await expect(booted.book.completeProject(project.id, false)).rejects.toThrow('completed')
      await expect(booted.book.createProject({
        owner: 'person_1', title: 'bad', kind: 'tidy', workspace: '', acceptance: [],
      })).rejects.toThrow('acceptance')
    } finally {
      await booted.dispose()
    }
  })
})

describe('run metrics', () => {
  it('records one fact per run and summarises by goal title', async () => {
    const booted = await boot()
    try {
      const metrics = new RunMetricBook(booted.source)
      const fact = {
        runId: 'run-1', goalId: 'goal-1', goalTitle: 'write summary', success: true, durationMs: 1_000,
        tokens: { uncachedInputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 0 },
        evidenceCount: 1,
      }
      await metrics.record(fact)
      await metrics.record({ ...fact, success: false, durationMs: 9_999 })
      const rows = await metrics.list()
      expect(rows).toHaveLength(1)
      expect(rows[0]?.success).toBe(true)
      expect(rows[0]?.durationMs).toBe(1_000)
      expect(rows[0]?.tokens).toBe(17)
      const summary = await metrics.summary()
      expect(summary).toEqual([{ goalTitle: 'write summary', runs: 1, successes: 1, averageDurationMs: 1_000, averageTokens: 17 }])
    } finally {
      await booted.dispose()
    }
  })

  it('attributes legacy ownerless rows through goal owners', async () => {
    const booted = await boot()
    try {
      const metrics = new RunMetricBook(booted.source)
      const base = {
        goalId: 'goal-legacy', goalTitle: 'old run', success: true, durationMs: 10,
        tokens: { uncachedInputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, evidenceCount: 1,
      }
      await metrics.record({ runId: 'run-legacy', ...base })
      await metrics.record({ runId: 'run-other', ...base, goalId: 'goal-other' })
      expect(await metrics.list('alice')).toHaveLength(0)
      expect(await metrics.backfillOwners(new Map([['goal-legacy', 'alice']]))).toBe(1)
      expect(await metrics.backfillOwners(new Map([['goal-legacy', 'alice']]))).toBe(0)
      expect((await metrics.list('alice')).map(row => row.runId)).toEqual(['run-legacy'])
    } finally {
      await booted.dispose()
    }
  })
})

describe('web ui', () => {
  it('renders the playable page with every tab and the token field', () => {
    const html = renderGameUi()
    expect(html).toContain('智能体经营游戏')
    for (const tab of ['角色', '委托', '商店', '市场', '工作室', '指标']) expect(html).toContain(tab)
    expect(html).toContain('x-game-token')
    expect(html).toContain('/game/api/goals')
  })
})

describe('inventory capacity', () => {
  it('adds capacity from an equipped facility and refuses overflow', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      expect(await booted.book.capacityOf('person_1')).toBe(20)
      await booted.book.grantItems('person_1', { wood: 20 })
      await expect(booted.book.grantItems('person_1', { paper: 1 })).rejects.toThrow('capacity')
      await booted.book.wallet.issue('person_1', 20, 'issue:desk')
      const bought = await booted.book.buyEquipment('person_1', 'study-desk', '@veren/game-character', 'desk-1')
      if (bought.owned === undefined) throw new Error('expected the desk')
      await booted.book.equipItem('person_1', bought.owned)
      expect(await booted.book.capacityOf('person_1')).toBe(30)
      await booted.book.grantItems('person_1', { paper: 10 })
      expect((await booted.book.read('person_1')).inventory['paper']).toBe(10)
    } finally {
      await booted.dispose()
    }
  })
})

describe('delivered works', () => {
  it('records one work per goal under its owner and lists it', async () => {
    const booted = await boot()
    try {
      await booted.book.create({ personId: 'person_1', name: 'Ada', profession: 'engineer' })
      await booted.book.recordWork('person_1', 'goal-1', 'write summary', '/tmp/w', ['summary.md'])
      await booted.book.recordWork('person_1', 'goal-1', 'write summary', '/tmp/w', ['summary.md'])
      const works = await booted.book.worksOf('person_1')
      expect(works).toHaveLength(1)
      expect(works[0]?.goalId).toBe('goal-1')
      expect(works[0]?.evidence).toEqual(['summary.md'])
    } finally {
      await booted.dispose()
    }
  })
})

describe('shared capability assets', () => {
  it('shares an owned asset into a studio and only the owner removes it', async () => {
    const booted = await boot()
    try {
      const assets = new AssetBook(booted.source)
      const studios = new StudioBook(booted.source, booted.book.wallet)
      const studio = await studios.createStudio('owner', 'Sharers')
      await studios.addMember(studio.studio.id, 'owner', 'author', 'member')
      const asset = await assets.publish({ kind: 'tool', name: 'lint', profession: 'engineer', owner: 'author', note: 'v1' })
      await expect(assets.share(studio.studio.id, asset.id, 'author')).resolves.toBeUndefined()
      expect(await assets.isShared(studio.studio.id, asset.id)).toBe(true)
      expect((await assets.sharedIn(studio.studio.id)).map(item => item.id)).toEqual([asset.id])
      await expect(assets.unshare(studio.studio.id, asset.id, 'author')).rejects.toThrow('owner')
      await assets.unshare(studio.studio.id, asset.id, 'owner')
      expect(await assets.isShared(studio.studio.id, asset.id)).toBe(false)
    } finally {
      await booted.dispose()
    }
  })
})

describe('starter content', () => {
  it('publishes professions, skill gates, recipes, store rows and quests', () => {
    expect(STARTER_CATALOG.professions.length).toBeGreaterThan(0)
    expect(STARTER_CATALOG.recipes.every(recipe => recipe.output.amount > 0)).toBe(true)
    expect(STARTER_CATALOG.store.every(item => item.priceVc >= 0)).toBe(true)
    expect(STARTER_CATALOG.quests.length).toBeGreaterThan(0)
    expect(packageNameOf('package:@veren/x')).toBe('@veren/x')
  })
})
