/**
 * The character's working profession is its own row, not the person's primary preset:
 * a person holding two professions may play a character in the second one, and the
 * plan, quest gate and settlement must all follow the character's choice.
 *
 * 角色的在岗职业来自它自己的行，而不是这个人的主 preset：持有两种职业的人可以用第二种扮演角色，计划、委托门槛
 * 与结算都必须跟随角色的选择。
 */
import { describe, expect, it } from 'vitest'
import { DataSource } from '@veren/orm'
import '../../../packages/orm/src/driver/sqlite.ts'
import { CHARACTER_ENTITIES, CharacterSchema, ProficiencySchema } from '../src/entities.ts'
import { stateWithin } from '../src/state-actions.ts'
import { IdentityBook } from '../src/identity.ts'
import { personView, stubPersons } from './stub-person.ts'

/** One database carrying a researcher character whose person's primary is standard. */
async function boot(): Promise<DataSource> {
  const source = new DataSource({ type: 'sqlite', entities: [...CHARACTER_ENTITIES], synchronize: true })
  await source.initialize()
  await source.manager.transaction(async manager => {
    await manager.getRepository(CharacterSchema).save({
      person_id: 'worker', name: 'worker', profession: 'researcher',
      energy: 80, focus: 500, credit: 100, mood: 60, create_time: 1, update_time: 1,
    })
    await manager.getRepository(ProficiencySchema).save({ person_id: 'worker', profession: 'researcher', value: 3 })
  })
  return source
}

describe('character working profession', () => {
  it('keeps the character row profession instead of the person primary preset', async () => {
    const source = await boot()
    try {
      const identities = new IdentityBook(() => stubPersons({
        rows: [personView('worker', 'standard', { professions: ['standard', 'researcher'] })],
      }))
      const state = await stateWithin(source.manager, 'worker', identities)
      expect(state.profession).toBe('researcher')
      expect(state.proficiency['researcher']).toBe(3)
    } finally {
      await source.destroy()
    }
  })

  it('refuses a row whose profession the person no longer holds', async () => {
    const source = await boot()
    try {
      const identities = new IdentityBook(() => stubPersons({ rows: [personView('worker', 'standard')] }))
      await expect(stateWithin(source.manager, 'worker', identities)).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
    } finally {
      await source.destroy()
    }
  })
})
