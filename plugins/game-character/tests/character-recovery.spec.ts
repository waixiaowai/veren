/**
 * Character creation is recoverable and effective once: a creation whose starter
 * package failed is completed by a retry, and the role row and the starter VC never
 * appear twice. A failure injected inside the starter transaction leaves no half assets
 * behind. The starter package now grants VC only; materials are historical configuration.
 *
 * 创建角色可恢复且只生效一次：起步包失败的创建由重试补完，角色行与起步 VC 绝不出现两次。
 * 在起步事务内注入的失败不会留下半套资产。起步包现在只发 VC；材料是历史配置。
 *
 * @module @veren/game-character/tests/character-recovery
 */

import { describe, expect, it } from 'vitest'
import { DataSource, type EntityManager } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import {
  CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema, StarterGrantSchema,
} from '../src/entities.ts'
import { SERVER_CATALOG } from '../src/catalog.ts'
import { CharacterReads } from '../src/read-actions.ts'
import { GameCharacterService } from '../src/service.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet, type WalletTransfer, type WalletView } from '../src/wallet.ts'

/** One fresh in-memory deployment. 一个全新的内存部署。 */
interface Booted {
  readonly source: DataSource
  readonly writer: AtomicWriter
  dispose(): Promise<void>
}

/** A wallet that fails the first starter payment it is asked to move. 一个会对第一笔起步付款抛错的注入钱包。 */
class FailingWallet extends GameWallet {
  private failures: number

  constructor(source: DataSource, failures: number) {
    super(source)
    this.failures = failures
  }

  override async transferWithin(manager: EntityManager, transfer: WalletTransfer): Promise<WalletView> {
    if (this.failures > 0 && transfer.businessKey.startsWith('starter:')) {
      this.failures -= 1
      throw new Error('injected starter payment failure')
    }
    return await super.transferWithin(manager, transfer)
  }
}

/** Boot one fresh database, optionally with a faulty wallet. 启动一个全新数据库，可选注入有故障的钱包。 */
async function boot(walletOf: (source: DataSource) => GameWallet = source => new GameWallet(source)): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const wallet = walletOf(source)
  return { source, writer: new AtomicWriter(source, wallet), dispose: async () => { await source.destroy() } }
}

/** Leave the state a crashed creation leaves: the role row committed, no starter grant. 造出崩溃的创建留下的状态：角色行已提交，没有起步包授予行。 */
async function halfCreated(source: DataSource, personId: string, profession: string): Promise<void> {
  const now = Date.now()
  await source.manager.getRepository(CharacterSchema).save({
    person_id: personId, name: personId, profession, energy: 80, focus: 500, credit: 100, mood: 60,
    create_time: now, update_time: now,
  })
  await source.manager.getRepository(ProficiencySchema).save({ person_id: personId, profession, value: 0 })
}

/** Build the service surface over an already-booted writer, bypassing the host lifecycle. 在已启动的写入器上搭出服务面，绕过宿主生命周期。 */
function serviceFor(writer: AtomicWriter): GameCharacterService {
  const service = Object.create(GameCharacterService.prototype) as GameCharacterService
  Object.assign(service, { writerValue: writer, readsValue: new CharacterReads(writer) })
  return service
}

/** The starter facts a created character must hold: starter VC and exactly one grant. 创建出的角色必须持有的起步事实：起步 VC 与恰好一行授予。 */
async function starterFacts(booted: Booted, personId: string): Promise<{ readonly balance: number; readonly grants: number }> {
  await booted.writer.stateOf(personId)
  const balance = (await booted.writer.wallet.balanceOf(personId)).available
  const grants = (await booted.source.manager.getRepository(StarterGrantSchema).findBy({ person_id: personId })).length
  return { balance, grants }
}

describe('character creation recovery', () => {
  it('completes a half-created character and grants the starter package exactly once', async () => {
    const booted = await boot()
    try {
      await halfCreated(booted.source, 'person-a', 'researcher')
      const service = serviceFor(booted.writer)
      const first = await service.createCharacter({ personId: 'person-a', profession: 'researcher', requestId: 'request-1' })
      expect(await starterFacts(booted, 'person-a')).toEqual({ balance: SERVER_CATALOG.starterVc, grants: 1 })
      await service.createCharacter({ personId: 'person-a', profession: 'researcher', requestId: 'request-2' })
      expect(await starterFacts(booted, 'person-a')).toEqual({ balance: SERVER_CATALOG.starterVc, grants: 1 })
    } finally {
      await booted.dispose()
    }
  })

  it('leaves no half assets when the starter payment fails and retries cleanly', async () => {
    const booted = await boot(source => new FailingWallet(source, 1))
    try {
      await halfCreated(booted.source, 'person-a', 'researcher')
      const service = serviceFor(booted.writer)
      await expect(service.createCharacter({ personId: 'person-a', profession: 'researcher', requestId: 'request-1' }))
        .rejects.toThrow('injected starter payment failure')
      expect(await starterFacts(booted, 'person-a')).toEqual({ balance: 0, grants: 0 })
      const recovered = await service.createCharacter({ personId: 'person-a', profession: 'researcher', requestId: 'request-2' })
      expect(await starterFacts(booted, 'person-a')).toEqual({ balance: SERVER_CATALOG.starterVc, grants: 1 })
    } finally {
      await booted.dispose()
    }
  })
})
