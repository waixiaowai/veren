/**
 * Identity and profession cases: a character must reference a real agent-person, its
 * name and profession come from that person rather than the row, and a profession is
 * only accepted when the host registers it as a preset.
 * 身份与职业用例：角色必须引用真实 agent-person；姓名与职业来自该人而不是角色行；只有宿主注册为 preset 的
 * 职业才被接受。
 */
import { describe, expect, it } from 'vitest'
import type { AgentPerson, AgentPersonId, AgentPersonView } from '@veren/agent-person'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { createCharacterWith } from '../src/account-surface.ts'
import { CHARACTER_ENTITIES, CharacterSchema } from '../src/entities.ts'
import { IdentityBook } from '../src/identity.ts'
import { CharacterReads } from '../src/read-actions.ts'
import { ProfessionRoster } from '../src/roster.ts'
import { AtomicWriter } from '../src/tx.ts'
import { GameWallet } from '../src/wallet.ts'
import { personView, stubPersons } from './stub-person.ts'

/** One person view. 一个人的视图。 */
function person(id: string, profession: string, departedAt?: number): AgentPersonView {
  return {
    id: id as AgentPersonId, name: `${id} name`, professions: [profession], primaryProfession: profession,
    ...departedAt === undefined ? {} : { departedAt }, createdAt: 0, updatedAt: 0,
  }
}

/** A stub agent-person service over a fixed roster. 固定名单上的桩 agent-person 服务。 */
function personsOf(rows: readonly AgentPersonView[], updates: string[] = []): AgentPerson {
  const byId = new Map(rows.map(row => [String(row.id), row]))
  return {
    list: async () => rows,
    read: async wire => {
      const id = String((wire as unknown as { id: string }).id)
      const found = byId.get(id)
      if (found === undefined) throw new Error(`no person ${id}`)
      return found
    },
    create: async input => person(input.name, input.professions[0] ?? 'standard'),
    update: async (id, patch) => {
      updates.push(`${String(id)}:${(patch.professions ?? []).join(',')}`)
      const found = byId.get(String(id))
      const next = found === undefined ? person(String(id), 'standard') : { ...found, professions: patch.professions ?? found.professions }
      byId.set(String(id), next)
      return next
    },
    depart: async id => person(String(id), 'standard', 1),
    restore: async id => person(String(id), 'standard'),
    bind: async (sessionId, personId) => ({ sessionId, personId, professionId: 'standard', source: 'explicit' }),
    personOf: async () => null,
  }
}

/** A stub preset registry. 桩 preset 注册表。 */
function presetsOf(ids: readonly string[], broken: readonly string[] = []) {
  return {
    list: async () => ids.map(id => ({ id, name: id.toUpperCase(), ...broken.includes(id) ? { broken: 'missing plugin' } : {} })),
  }
}

describe('identity', () => {
  it('reads name and profession from the person, not from the character row', async () => {
    const book = new IdentityBook(() => personsOf([person('agent_1', 'researcher')]))
    expect(await book.read('agent_1')).toEqual({
      personId: 'agent_1', name: 'agent_1 name', profession: 'researcher', professions: ['researcher'],
    })
  })

  it('refuses an unknown person and a departed person doing new work', async () => {
    const book = new IdentityBook(() => personsOf([person('agent_gone', 'researcher', 42)]))
    await expect(book.read('agent_missing')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    await expect(book.read('agent_gone')).rejects.toMatchObject({ code: 'GAME_FORBIDDEN' })
    expect(await book.read('agent_gone', true)).toMatchObject({ personId: 'agent_gone' })
  })

  it('adds a second profession through the host service instead of a local column', async () => {
    const updates: string[] = []
    let current = person('agent_1', 'researcher')
    const service: AgentPerson = {
      ...personsOf([current], updates),
      read: async () => current,
      /**
       * The host face takes one wire request `{ id, ...patch }`; the stub records the
       * id and the professions exactly as the real service destructures them.
       * 宿主面接收单个线上请求 `{ id, ...patch }`；桩按真实服务的解构方式记录 id 与职业。
       */
      update: async request => {
        updates.push(`${String(request.id)}:${(request.professions ?? []).join(',')}`)
        current = { ...current, professions: request.professions ?? current.professions }
        return current
      },
    }
    const book = new IdentityBook(() => service)
    const next = await book.grantProfession('agent_1', 'engineer')
    expect(updates).toEqual(['agent_1:researcher,engineer'])
    expect(next.professions).toEqual(['researcher', 'engineer'])
  })
})

describe('missing host identity service', () => {
  it('refuses to invent an identity, a roster or a binding', async () => {
    const book = new IdentityBook(() => undefined)
    expect(book.available).toBe(false)
    await expect(book.read('agent_1')).rejects.toMatchObject({ code: 'GAME_IDENTITY_UNAVAILABLE', status: 503 })
    await expect(book.list()).rejects.toMatchObject({ code: 'GAME_IDENTITY_UNAVAILABLE' })
    await expect(book.personOf('session-1')).rejects.toMatchObject({ code: 'GAME_IDENTITY_UNAVAILABLE' })
    expect(await book.personOf('')).toBeNull()
  })

  it('refuses to create a character through a missing identity and writes no row', async () => {
    const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
    await source.initialize()
    try {
      const writer = new AtomicWriter(source, new GameWallet(source))
      const deps = {
        writer, reads: new CharacterReads(writer),
        identities: () => new IdentityBook(() => undefined),
        roster: () => new ProfessionRoster(() => undefined, []),
      }
      await expect(createCharacterWith(deps, { personId: 'ghost', profession: 'researcher', requestId: 'request-1' }))
        .rejects.toMatchObject({ code: 'GAME_IDENTITY_UNAVAILABLE' })
      expect(await source.manager.getRepository(CharacterSchema).findOneBy({ person_id: 'ghost' })).toBeUndefined()
    } finally {
      await source.destroy()
    }
  })

  it('serves reads and bindings from an explicit stub person', async () => {
    const book = new IdentityBook(() => stubPersons({
      rows: [personView('agent_1', 'researcher')], bound: { 'session-1': 'agent_1' },
    }))
    expect(book.available).toBe(true)
    expect(await book.read('agent_1')).toMatchObject({ personId: 'agent_1', profession: 'researcher' })
    expect((await book.list()).map(row => String(row.id))).toEqual(['agent_1'])
    expect(await book.personOf('session-1')).toEqual({ personId: 'agent_1', departed: false })
  })
})

describe('profession roster', () => {
  it('lists registered presets as professions', async () => {
    const roster = new ProfessionRoster(() => presetsOf(['engineer', 'researcher']), [])
    expect((await roster.list()).map(row => row.id)).toEqual(['engineer', 'researcher'])
  })

  it('refuses a profession the host does not register, and a broken preset', async () => {
    const roster = new ProfessionRoster(() => presetsOf(['engineer', 'broken-one'], ['broken-one']), [])
    await expect(roster.require('artist')).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
    await expect(roster.require('broken-one')).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
    expect((await roster.require('engineer')).id).toBe('engineer')
  })

  it('reports which starter content professions the host is missing', async () => {
    const roster = new ProfessionRoster(() => presetsOf(['engineer']), ['engineer', 'artisan'])
    expect(await roster.verifyContent(['engineer', 'artisan'])).toEqual(['artisan'])
  })
})
