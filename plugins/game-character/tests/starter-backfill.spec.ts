/**
 * Legacy starter-grant migration: a character row written before the grant table
 * existed must not be read as a crashed creation, or the recovery path would issue a
 * second package. The migration records the grant without paying anything, and the
 * recovery path keeps paying for a genuine mid-crash (no row, no payment).
 *
 * 旧库起步包授予迁移：授予表出现之前写入的角色行不能被当成"创建中断"，否则恢复路径会发放第二份起步包。
 * 迁移只记录授予、不付钱；真正的中途崩溃（无授予行、也未付钱）仍由恢复路径补发。
 *
 * @module @veren/game-character/tests/starter-backfill
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema, StarterGrantSchema, WalletAccountSchema } from '../src/entities.ts'
import { backfillStarterGrants } from '../src/seed.ts'
import { GameWallet } from '../src/wallet.ts'
import { AtomicWriter } from '../src/tx.ts'
import { createCharacterWith } from '../src/account-surface.ts'
import { CharacterReads } from '../src/read-actions.ts'
import { IdentityBook } from '../src/identity.ts'
import { personView, stubPersons } from './stub-person.ts'

/** One open database with a legacy character row and no grant row. */
async function legacyBoot(): Promise<{
  readonly source: DataSource
  readonly writer: AtomicWriter
  readonly reads: CharacterReads
  dispose(): Promise<void>
}> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  await source.manager.transaction(async manager => {
    await manager.getRepository(CharacterSchema).save({
      person_id: 'legacy', name: 'legacy', profession: 'researcher',
      energy: 80, focus: 500, credit: 100, mood: 60, create_time: 1, update_time: 1,
    })
    await manager.getRepository(ProficiencySchema).save({ person_id: 'legacy', profession: 'researcher', value: 0 })
  })
  const writer = new AtomicWriter(source, new GameWallet(source))
  return { source, writer, reads: new CharacterReads(writer), dispose: async () => { await source.destroy() } }
}

/** The wallet balance of one character; inventory retired in Phase C2. 某角色的余额；库存已在 Phase C2 退役。 */
async function balanceOf(source: DataSource, personId: string): Promise<number> {
  const account = await source.manager.getRepository(WalletAccountSchema).findOneBy({ id: personId })
  return account === undefined ? 0 : Number(account.available)
}

describe('legacy starter grants', () => {
  it('records the grant without paying a second package', async () => {
    const harness = await legacyBoot()
    try {
      const before = await balanceOf(harness.source, 'legacy')
      expect(before).toBe(0)
      expect(await backfillStarterGrants(harness.source)).toBe(1)
      expect(await balanceOf(harness.source, 'legacy')).toBe(before)
      expect(await harness.source.manager.getRepository(StarterGrantSchema).findOneBy({ person_id: 'legacy' })).toBeDefined()
      expect(await backfillStarterGrants(harness.source)).toBe(0)
    } finally {
      await harness.dispose()
    }
  })

  it('lets the recovery path return the legacy state without minting again', async () => {
    const harness = await legacyBoot()
    try {
      await backfillStarterGrants(harness.source)
      const deps = {
        writer: harness.writer, reads: harness.reads,
        identities: () => new IdentityBook(() => stubPersons({ rows: [personView('legacy', 'researcher')] })),
        roster: () => ({ require: async () => undefined }) as never,
      }
      const state = await createCharacterWith(deps, { personId: 'legacy', profession: 'researcher', requestId: 'again' })
      expect(state.personId).toBe('legacy')
      expect(await balanceOf(harness.source, 'legacy')).toBe(0)
    } finally {
      await harness.dispose()
    }
  })
})
