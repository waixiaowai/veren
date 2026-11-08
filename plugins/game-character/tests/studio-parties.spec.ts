/**
 * Studio parties are real people in service, not just names: adding a member and
 * naming a worker or reviewer both check that the person exists on the host, has not
 * departed and belongs to the studio — at contract creation, not only at settlement.
 *
 * 工作室参与方是在岗真实人物，而不只是名字：加成员与在合同里点名 worker/reviewer 都会校验此人存在于宿主、
 * 未离职且属于该工作室——在创建合同时就校验，而不是只在结算时。
 *
 * @module @veren/game-character/tests/studio-parties
 */

import { describe, expect, it } from 'vitest'
import type { AgentPerson, AgentPersonId, AgentPersonView } from '@veren/agent-person'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, StudioMemberSchema } from '../src/entities.ts'
import { IdentityBook } from '../src/identity.ts'
import { StudioBook } from '../src/studio.ts'
import { GameWallet } from '../src/wallet.ts'

/** One host person view for the stub identity service. 桩身份服务里的一个人物视图。 */
function personView(id: string, departed: boolean): AgentPersonView {
  return {
    id: id as AgentPersonId, name: id, professions: ['engineer'], primaryProfession: 'engineer',
    createdAt: 0, updatedAt: 0, ...departed ? { departedAt: 1 } : {},
  }
}

/** A stub agent-person service over a fixed roster. 固定名册上的桩 agent-person 服务。 */
function personsOf(rows: readonly AgentPersonView[]): AgentPerson {
  const byId = new Map(rows.map(row => [String(row.id), row]))
  return {
    list: async () => rows,
    read: async wire => {
      const found = byId.get(String((wire as unknown as { readonly id: string }).id))
      if (found === undefined) throw new Error('no such person')
      return found
    },
    create: async input => personView(input.name, false),
    update: async () => personView('updated', false),
    depart: async id => personView(String(id), true),
    restore: async id => personView(String(id), false),
    bind: async (sessionId, personId) => ({ sessionId, personId, professionId: 'engineer', source: 'explicit' }),
    personOf: async () => null,
  }
}

/** One fresh studio deployment with a host roster. 一个带宿主名册的全新工作室部署。 */
interface Booted {
  readonly source: DataSource
  readonly studios: StudioBook
  dispose(): Promise<void>
}

/** Boot one studio book whose identity reader knows the given roster. 启动一个身份读取器认识给定名册的工作室簿。 */
async function boot(rows: readonly AgentPersonView[]): Promise<Booted> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  const wallet = new GameWallet(source)
  const identities = new IdentityBook(() => personsOf(rows))
  return {
    source,
    studios: new StudioBook(source, wallet, Date.now, undefined, identities),
    dispose: async () => { await source.destroy() },
  }
}

/** Insert one membership row directly, bypassing the member check. 直接写入一行成员，绕过成员校验。 */
async function joinDirectly(booted: Booted, studioId: string, personId: string, role: string): Promise<void> {
  await booted.source.manager.getRepository(StudioMemberSchema).save({ studio_id: studioId, person_id: personId, role })
}

/** The roster every contract case uses. 每条合同用例使用的名册。 */
const ROSTER = [
  personView('alice', false), personView('bob', false), personView('carol', false),
  personView('dave', false), personView('gone', true),
]

/** Create one studio owned by alice and return its id. 创建一个属于 alice 的工作室并返回其 id。 */
async function studioOf(booted: Booted): Promise<string> {
  const created = await booted.studios.createStudio('alice', 'Builders', 'studio-request')
  return created.studio.id
}

describe('studio members are people in service', () => {
  it('adds a member who exists on the host and is still in service', async () => {
    const booted = await boot(ROSTER)
    try {
      const studioId = await studioOf(booted)
      await booted.studios.addMember(studioId, 'alice', 'bob', 'worker')
      const members = await booted.studios.listMembers(studioId)
      expect(members.map(member => member.personId)).toContain('bob')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a departed member and one the host does not know', async () => {
    const booted = await boot(ROSTER)
    try {
      const studioId = await studioOf(booted)
      await expect(booted.studios.addMember(studioId, 'alice', 'gone', 'worker')).rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
      await expect(booted.studios.addMember(studioId, 'alice', 'ghost', 'worker')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    } finally {
      await booted.dispose()
    }
  })
})

describe('contract parties are checked when the contract is created', () => {
  it('creates a contract whose worker, reviewer and organizer are in-service members', async () => {
    const booted = await boot(ROSTER)
    try {
      const studioId = await studioOf(booted)
      for (const person of ['bob', 'carol']) await joinDirectly(booted, studioId, person, person === 'bob' ? 'worker' : 'reviewer')
      const contract = await booted.studios.createContract({
        studioId, title: 'build', organizer: 'alice', worker: 'bob', reviewer: 'carol',
        totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
      }, 'contract-request')
      expect(contract.status).toBe('draft')
      expect(contract.worker).toBe('bob')
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a departed worker even when the membership row exists', async () => {
    const booted = await boot(ROSTER)
    try {
      const studioId = await studioOf(booted)
      for (const person of ['gone', 'carol']) await joinDirectly(booted, studioId, person, 'worker')
      await expect(booted.studios.createContract({
        studioId, title: 'build', organizer: 'alice', worker: 'gone', reviewer: 'carol',
        totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
      }, 'contract-request')).rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
    } finally {
      await booted.dispose()
    }
  })

  it('refuses a worker the host does not know and one outside the studio', async () => {
    const booted = await boot(ROSTER)
    try {
      const studioId = await studioOf(booted)
      await joinDirectly(booted, studioId, 'ghost', 'worker')
      await expect(booted.studios.createContract({
        studioId, title: 'build', organizer: 'alice', worker: 'ghost', reviewer: 'carol',
        totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
      }, 'contract-request')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
      await expect(booted.studios.createContract({
        studioId, title: 'build', organizer: 'alice', worker: 'dave', reviewer: 'carol',
        totalVc: 50, workerBps: 5_000, reviewerBps: 2_000,
      }, 'contract-request-2')).rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
    } finally {
      await booted.dispose()
    }
  })
})
