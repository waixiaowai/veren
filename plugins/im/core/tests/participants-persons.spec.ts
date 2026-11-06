/**
 * An agent person is an IM participant: discovered persons join the roster as
 * `agent:<personId>` under their primary profession, carry the person id, and
 * departed persons never appear.
 * agent person 是 IM 参与者：发现到的人以 `agent:<personId>`、按主职业进名册，带
 * person id；离职者绝不出现。
 */

import { describe, expect, it } from 'vitest'
import { ImPeople } from '../src/people.ts'
import { ImParticipants } from '../src/participants.ts'
import { MemoryStore } from './memory-store.ts'

/** A silent logger for the people directory. 人员目录的静默 logger。 */
const logger = { warn() {}, error() {} }

describe('participant roster with discovered agent persons | 发现 agent person 的参与者名册', () => {
  it('adds a discovered person as an agent participant under its primary profession | 发现的人按主职业进名册', () => {
    const people = new ImPeople({ store: new MemoryStore(), logger })
    const participants = new ImParticipants({
      roster: [],
      ownerName: 'Owner',
      people,
      discoveredPersons: () => [{
        presetId: 'standard', personId: 'agent_ada', name: 'Ada', description: 'Loves proofs.',
      }],
    })
    expect(participants.listAgents().map(agent => agent.id))
      .toEqual(['agent:default', 'agent:agent_ada'])
    const ada = participants.resolve('agent:agent_ada')
    expect(ada?.displayName).toBe('Ada')
    expect(ada?.description).toBe('Loves proofs.')
    expect(ada?.personId).toBe('agent_ada')
    expect(ada?.presetId).toBe('standard')
  })

  it('a preset participant keeps carrying no personId | preset 参与者不带 personId', () => {
    const people = new ImPeople({ store: new MemoryStore(), logger })
    const participants = new ImParticipants({
      roster: [],
      ownerName: 'Owner',
      people,
      discoveredAgents: () => [{ presetId: 'reviewer', name: 'Reviewer' }],
    })
    const reviewer = participants.resolve('agent:reviewer')
    expect(reviewer?.personId).toBeUndefined()
    expect(reviewer?.presetId).toBe('reviewer')
  })

  it('a config entry for the same tail wins over a discovered person | 同尾段的配置条目优先于发现的人', () => {
    const people = new ImPeople({ store: new MemoryStore(), logger })
    const participants = new ImParticipants({
      roster: [{ presetId: 'standard', name: '部署职业' }],
      ownerName: 'Owner',
      people,
      discoveredPersons: () => [{ presetId: 'standard', personId: 'agent_ada', name: 'Ada' }],
    })
    expect(participants.resolve('agent:standard')?.displayName).toBe('部署职业')
  })
})
