/**
 * Make the host the identity source: the character row keeps only game state, while
 * the display name and the profession come from the bound agent-person and its
 * preset. Reading a character therefore requires the person to exist, and writing
 * requires it to be in service. The person bound to a host session is the only
 * accepted browser identity, and only the host writes that binding.
 *
 * A deployment that composes no agent-person service is a misconfiguration, not an
 * anonymous player: every identity read refuses with a structured 503 instead of
 * inventing a person, because a fabricated identity would silently attribute game
 * state, payouts and bindings to somebody the host never authenticated.
 *
 * 让宿主成为身份唯一来源：角色行只保留游戏态，显示名与职业来自绑定的 agent-person 及其 preset。因此读取角色要求
 * 该人存在，写入要求其在岗。绑定到宿主会话的人是唯一被接受的浏览器身份，且该绑定只由宿主写入。
 *
 * 未组合 agent-person 服务的部署是配置错误，而不是匿名玩家：每次身份读取都以结构化 503 拒绝，而不是凭空造一个人，
 * 因为伪造身份会把游戏状态、付款与绑定悄悄记到宿主从未认证过的人名下。
 *
 * @module @veren/game-character/identity
 */

import type { AgentPerson, AgentPersonId, AgentPersonView } from '@veren/agent-person'
import { GameError, refuse } from './errors.ts'
import type { BoundPerson } from './principal.ts'

/** The identity facts the character row no longer stores. 角色行不再保存的身份事实。 */
export interface IdentityFacts {
  readonly personId: string
  readonly name: string
  /** The primary profession, which is a dsh agent preset id. 主职业，即 dsh agent preset id。 */
  readonly profession: string
  /** Every profession the person may run. 此人可跑的全部职业。 */
  readonly professions: readonly string[]
}

/** Read identities through the host's agent-person service. 经宿主 agent-person 服务读取身份。 */
export class IdentityBook {
  /**
   * @param persons - resolve the host service by any of the keys it may register under.
   * 按它可能注册的任一键解析宿主服务。
   */
  constructor(private readonly persons: () => AgentPerson | undefined) {}

  /**
   * Resolve the host service by its contract token key.
   * @param get - the host context's service lookup.
   * @param tokenKey - the key the contract token was defined with.
   * @returns the service, or undefined when the host does not provide it.
   */
  static resolve(get: (key: string) => unknown, tokenKey = 'agent-person'): AgentPerson | undefined {
    const found = get(tokenKey)
    if (found === undefined || found === null || typeof found !== 'object') return undefined
    const candidate = found as { read?: unknown; personOf?: unknown; list?: unknown }
    const usable = typeof candidate.read === 'function' && typeof candidate.personOf === 'function' && typeof candidate.list === 'function'
    return usable ? found as AgentPerson : undefined
  }

  /**
   * Render a one-line diagnosis of the host lookup, so a missing identity service is
   * visible at start instead of surfacing as a confusing refusal later.
   * @param get - the host context's service lookup.
   * @returns a short description of every candidate key that resolved to something.
   */
  static diagnose(get: (key: string) => unknown): string {
    const keys = ['agent-person', 'agent-person-service', 'agentPerson']
    const seen = keys.map(key => {
      const found = get(key)
      const kind = found === null ? 'null' : found === undefined ? 'undefined' : typeof found
      const usable = found !== undefined && found !== null && typeof found === 'object'
        && typeof (found as { read?: unknown }).read === 'function' ? 'usable' : 'unusable'
      return `${key}=${kind}/${usable}`
    })
    return seen.join(' ')
  }

  /** Whether the host can resolve identities at all. 宿主是否能解析身份。 */
  get available(): boolean {
    return this.persons() !== undefined
  }

  /**
   * The host service, or a structured refusal: identity belongs to the host and has no
   * local fallback. 宿主服务，或结构化拒绝：身份属于宿主，没有本地回退。
   */
  private service(): AgentPerson {
    const found = this.persons()
    if (found === undefined) {
      throw refuse(
        'GAME_IDENTITY_UNAVAILABLE',
        'the host composes no agent-person service, so no identity can be resolved',
        { service: 'agent-person' },
      )
    }
    return found
  }

  /**
   * List every person the host knows, for the public roster: an id, a name and the
   * professions are directory data, not private game state.
   * @returns every person the host reports, including departed ones.
   */
  async list(): Promise<readonly AgentPersonView[]> {
    return await this.service().list()
  }

  /**
   * Read the person the host binds to one agent session. This is the only accepted
   * source of a browser request's identity: the binding is written by the host when
   * the agent is created, never by the browser.
   * @param sessionId - the host agent session id.
   * @returns the bound person with its departed state, or null when unbound.
   */
  async personOf(sessionId: string): Promise<BoundPerson | null> {
    if (sessionId === '') return null
    const view = await this.service().personOf(sessionId)
    if (view === null) return null
    return { personId: String(view.id), departed: view.departedAt !== undefined }
  }

  /**
   * Read one person, refusing an unknown or departed identity.
   * @param personId - the agent-person id the game references.
   * @param allowDeparted - whether a departed person may still be read (for history).
   * @returns the identity facts the game renders.
   */
  async read(personId: string, allowDeparted = false): Promise<IdentityFacts> {
    const service = this.service()
    let view: AgentPersonView
    try {
      /**
       * The host face takes the wire-shaped request `{ id }`; passing a bare id would
       * miss the record and look like a missing person.
       * 宿主面接收线上形态请求 `{ id }`；裸 id 会取不到记录，看起来像少了个人。
       */
      view = await service.read({ id: personId as AgentPersonId })
    } catch (error: unknown) {
      if (error instanceof GameError) throw error
      throw refuse('GAME_NOT_FOUND', `no agent person ${personId}`, { personId })
    }
    if (!allowDeparted && view.departedAt !== undefined) {
      throw refuse('GAME_FORBIDDEN', `agent person ${personId} has departed`, { personId })
    }
    return {
      personId: String(view.id), name: view.name, profession: view.primaryProfession,
      professions: view.professions,
    }
  }

  /** Give one person a profession it does not have yet, through the host service. 经宿主服务为一个尚不具备某职业的人加上该职业。 */
  async grantProfession(personId: string, profession: string): Promise<IdentityFacts> {
    const current = await this.read(personId)
    if (current.professions.includes(profession)) return current
    /**
     * The host service takes the same wire object `{ id, ...patch }` as `read`, so a
     * bare id would leave the patch unaddressed and read as "no person undefined".
     * 宿主服务与 `read` 一样接收线上形态 `{ id, ...patch }`；裸 id 会让补丁失去所指，表现为"no person undefined"。
     */
    await this.service().update({ id: personId as AgentPersonId, professions: [...current.professions, profession] })
    return await this.read(personId)
  }
}
