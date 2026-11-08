/**
 * Phase C2 retirement checks: the archived equipment tables are no longer entities but stay
 * readable in an old database; the public character state no longer carries equipment or
 * inventory; `/catalog` is the plugin-economy storefront and no longer carries materials or
 * recipes; and the settlement rule version is 2.
 *
 * Phase C2 退役检查：归档装备表不再是实体，但在旧库中仍可读；公开角色状态不再含装备或库存；`/catalog` 是
 * 插件经济商店，不再含材料或配方；结算规则版本为 2。
 *
 * @module @veren/game-character/tests/character-retirement
 */

import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema,
} from '../src/entities.ts'
import { CharacterReads } from '../src/read-actions.ts'
import type { LicenseGrant } from '../src/plugin-orders.ts'
import { backfillLegacySkills, closeLegacyMarket } from '../src/legacy-cleanup.ts'
import { SETTLE_RULE_VERSION } from '../src/settlement.ts'
import { GameCharacterService } from '../src/service.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'
import { createLegacyTables, legacyRowsOf, seedLegacyEquipment, seedLegacyListing } from './legacy-schema.ts'

/** One open source with the live entities plus the archived tables an old database still has. 带在线实体与旧库仍有的归档表的开源。 */
async function boot(): Promise<{ source: DataSource; writer: AtomicWriter; dispose(): Promise<void> }> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  await createLegacyTables(source)
  const writer = new AtomicWriter(source, new GameWallet(source))
  return { source, writer, dispose: async () => { await source.destroy() } }
}

/** Create one character row with its proficiency row. 写入一行角色及其熟练度行。 */
async function createCharacter(source: DataSource, personId: string): Promise<void> {
  const now = Date.now()
  await source.manager.getRepository(CharacterSchema).save({
    person_id: personId, name: personId, profession: 'researcher', energy: 80, focus: 500, credit: 100,
    mood: 60, create_time: now, update_time: now,
  })
  await source.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession: 'researcher', value: 0 })
}

/** Build just enough service to read the storefront view. 搭出刚好够读商店视图的服务。 */
function serviceFor(writer: AtomicWriter): GameCharacterService {
  const service = Object.create(GameCharacterService.prototype) as GameCharacterService
  Object.assign(service, { writerValue: writer })
  return service
}

describe('equipment-economy retirement', () => {
  it('keeps the archived tables out of the entity list while an old database stays readable', async () => {
    const booted = await boot()
    try {
      await seedLegacyEquipment(booted.source, 'eq-1', 'bob', '@deepseek-ai/dsh-tool-fs')
      await seedLegacyListing(booted.source, 'listing-1', 'bob', 'cancelled', 2, 'wood')
      const tableNames = CHARACTER_ENTITIES.map(schema => schema.options.tableName)
      expect(tableNames).not.toContain('game_equipment')
      expect(tableNames).not.toContain('game_inventory')
      expect(tableNames).not.toContain('game_listings')
      expect(tableNames).not.toContain('game_skills')
      expect(await legacyRowsOf(booted.source, 'game_equipment')).toHaveLength(1)
      expect(await legacyRowsOf(booted.source, 'game_listings')).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('reports a public state without equipment, inventory or old learned skills', async () => {
    const booted = await boot()
    try {
      await createCharacter(booted.source, 'bob')
      const reads = new CharacterReads(booted.writer)
      const state = await reads.state('bob')
      expect(Object.keys(state).sort()).toEqual(['attributes', 'names', 'personId', 'profession', 'proficiency'])
      expect(state).not.toHaveProperty('equipment')
      expect(state).not.toHaveProperty('inventory')
      expect(state).not.toHaveProperty('skills')
    } finally {
      await booted.dispose()
    }
  })

  it('serves a plugin-economy catalog with base tools and no materials or recipes', async () => {
    const booted = await boot()
    try {
      const catalog = await serviceFor(booted.writer).catalog()
      expect(Array.isArray(catalog.plugins)).toBe(true)
      expect(catalog.baseTools).toContain('read')
      expect(catalog.baseTools).toContain('write')
      expect(catalog.deprecated).toEqual({ equipment: [], materials: [], recipes: [] })
      expect(catalog).not.toHaveProperty('materials')
      expect(catalog).not.toHaveProperty('recipes')
      expect(catalog).not.toHaveProperty('equipment')
    } finally {
      await booted.dispose()
    }
  })

  it('bumps the settlement rule version to 2', () => {
    expect(SETTLE_RULE_VERSION).toBe('settle-rules:2')
  })

  it('builds the license-driven plan under the new domain state', async () => {
    const booted = await boot()
    try {
      await createCharacter(booted.source, 'bob')
      const reads = new CharacterReads(booted.writer, async () => [{
        licenseId: 'license-1', personId: 'bob', offerName: '@acme/pdf-pack', version: '1.0.0',
        scope: {
          tools: [{ name: 'render_pdf' }],
          skills: [{ id: 'summarise', name: 'Summarise', levelSteps: { '1': ['read', 'write'] } }],
          tokenCost: 5,
        },
        orderId: 'order-1', createTime: 1,
      }])
      const plan = await reads.plan('bob')
      expect(plan.personId).toBe('bob')
      expect(plan.tools).toContain('read')
      expect(plan.tools).toContain('render_pdf')
      expect(plan.skills).toEqual([{
        id: 'summarise', name: 'Summarise', plugin: '@acme/pdf-pack', version: '1.0.0',
        levelSteps: { '1': ['read', 'write'] },
      }])
      expect(plan.licenses).toHaveLength(1)
    } finally {
      await booted.dispose()
    }
  })

  it('deduplicates skills and tools across two licensed versions, keeping the higher version declaration', async () => {
    const booted = await boot()
    try {
      await createCharacter(booted.source, 'bob')
      const licenseOf = (version: string, steps: readonly string[]): LicenseGrant => ({
        licenseId: `license-${version}`, personId: 'bob', offerName: '@acme/pdf-pack', version,
        scope: {
          tools: [{ name: 'render_pdf' }, { name: `tool-${version}` }],
          skills: [{ id: 'summarise', name: 'Summarise', levelSteps: { '1': steps } }],
          tokenCost: 5,
        },
        orderId: `order-${version}`, createTime: version === '0.1.0' ? 1 : 2,
      })
      const reads = new CharacterReads(booted.writer, async () => [licenseOf('0.1.0', ['old']), licenseOf('0.2.0', ['new'])])
      const plan = await reads.plan('bob')
      expect(plan.skills).toHaveLength(1)
      expect(plan.skills[0]).toMatchObject({ id: 'summarise', version: '0.2.0', levelSteps: { '1': ['new'] } })
      expect(plan.tools.filter(tool => tool === 'render_pdf')).toHaveLength(1)
      expect(plan.tools).toContain('tool-0.2.0')
      expect(plan.licenses).toHaveLength(2)
    } finally {
      await booted.dispose()
    }
  })

  it('skips the legacy cleanup on a fresh database with no archived tables', async () => {
    const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
    await source.initialize()
    try {
      const writer = new AtomicWriter(source, new GameWallet(source))
      expect(await backfillLegacySkills(source)).toEqual({ copied: [], alreadyPresent: [] })
      expect(await closeLegacyMarket(writer)).toEqual({ closed: [], raced: [] })
    } finally {
      await source.destroy()
    }
  })
})
