/**
 * The read side's author label: a person id becomes a human name, an unknown id
 * stays readable.
 *
 * The fallback is the whole point of the no-migration decision: rows written
 * before the agent-person integration carry `u_<authUserId>` and must not make
 * a public catalog throw or render blank.
 *
 * 读侧作者标签：人 id 变成人名，未知 id 保持可读。回落正是「不做迁移」这个决定的要点：集成前写入的行携带
 * `u_<authUserId>`，绝不能让公开目录因此抛错或渲染成空白。
 */

import { describe, expect, it } from 'vitest'
import { authorLabelOf } from '../src/read-models.ts'
import { personDirectoryOf } from '../src/person-seam.ts'
import type { PersonReader } from '../src/person-seam.ts'
import type { AgentPersonView } from '@veren/agent-person'

/** Build a minimal person view. 构造一个最小的人视图。 */
function view(id: string, name: string): AgentPersonView {
  return {
    id: id as AgentPersonView['id'], name, professions: ['standard'],
    primaryProfession: 'standard', createdAt: 1, updatedAt: 1,
  }
}

/** Build a facade over a fixed roster. 构造基于固定名册的门面。 */
function roster(people: readonly AgentPersonView[]): PersonReader {
  return { personOf: async () => null, list: async () => people }
}

describe('authorLabelOf', () => {
  it('shows the roster name for a known person id', () => {
    expect(authorLabelOf('agent_ada', { agent_ada: { name: 'Ada' } })).toBe('Ada')
  })

  it('falls back to the raw id for a legacy row (AC-4)', () => {
    expect(authorLabelOf('u_auth-1', {})).toBe('u_auth-1')
  })

  it('keeps departed people in the directory so their past content stays attributed', async () => {
    const departed = { ...view('agent_ada', 'Ada'), departedAt: 42 }
    const directory = await personDirectoryOf(roster([departed]))
    expect(authorLabelOf('agent_ada', directory)).toBe('Ada')
  })

  it('degrades to an empty directory when the roster cannot be read', async () => {
    const broken: PersonReader = {
      personOf: async () => null,
      list: async () => { throw new Error('roster unavailable') },
    }
    expect(await personDirectoryOf(broken)).toEqual({})
    expect(authorLabelOf('agent_ada', await personDirectoryOf(broken))).toBe('agent_ada')
  })

  it('projects nicknames and avatar URLs from the roster', async () => {
    const ada = { ...view('agent_ada', 'Ada Lovelace'), nickname: 'Ada', avatarUrl: 'https://cdn/a.png' }
    expect(await personDirectoryOf(roster([ada]))).toEqual({
      agent_ada: { name: 'Ada', avatarUrl: 'https://cdn/a.png' },
    })
  })
})
