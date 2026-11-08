/**
 * A structurally complete `AgentPerson` stub for tests that boot the game without a
 * host: a fixed roster, optional session bindings, and logs for the calls a test
 * asserts. It exists because the production lookup fails loud when no host identity
 * service is composed — tests must inject a real-shaped person, never rely on a
 * fabricated fallback.
 *
 * 给"不在宿主里启动"的测试用的、结构完整的 `AgentPerson` 替身：固定名册、可选会话绑定，以及测试断言所需的调用日志。
 * 它存在的原因是：生产查身份在缺少宿主身份服务时直接失败——测试必须注入形状真实的人，而不是依赖伪造的回退。
 *
 * @module @veren/game-character/tests/stub-person
 */

import type {
  AgentPerson, AgentPersonId, AgentPersonInput, AgentPersonPatch, AgentPersonView, AgentSessionBinding,
} from '@veren/agent-person'

/** What one stub person view may override. 一个桩人物视图可覆盖的字段。 */
export interface PersonOptions {
  /** Display name; defaults to "<id> name". 显示名；默认「<id> name」。 */
  readonly name?: string
  /** Departure timestamp when the person has left. 离职时间戳（若已离职）。 */
  readonly departedAt?: number
  /** The full profession list; defaults to the primary profession alone. 完整职业列表；默认只含主职业。 */
  readonly professions?: readonly string[]
}

/**
 * Build one person view.
 * @param id - the person identity.
 * @param profession - the primary profession.
 * @param options - field overrides.
 * @returns a fixed person view.
 */
export function personView(id: string, profession: string, options: PersonOptions = {}): AgentPersonView {
  return {
    id: id as AgentPersonId,
    name: options.name ?? `${id} name`,
    professions: options.professions ?? [profession],
    primaryProfession: profession,
    ...options.departedAt === undefined ? {} : { departedAt: options.departedAt },
    createdAt: 0,
    updatedAt: 0,
  }
}

/** What one stub roster starts with. 一个桩名册的初始状态。 */
export interface StubPersonsOptions {
  /** The people this host knows. 此宿主认识的人。 */
  readonly rows?: readonly AgentPersonView[]
  /** Session bindings by session id. 按会话 id 索引的绑定。 */
  readonly bound?: Readonly<Record<string, string>>
}

/** A stub identity service plus the logs a test reads. 桩身份服务及其测试读取的日志。 */
export interface StubPersons extends AgentPerson {
  /** The current roster, keyed by person id. 当前名册，按人 id 索引。 */
  readonly rows: ReadonlyMap<string, AgentPersonView>
  /** Every profession patch, rendered as `id:profession,...`. 每次职业补丁，渲染为 `id:profession,...`。 */
  readonly updates: readonly string[]
  /** Every binding, rendered as `sessionId:personId`. 每次绑定，渲染为 `sessionId:personId`。 */
  readonly binds: readonly string[]
}

/**
 * The host reads its `read` argument as the wire-shaped object `{ id }`; the stub
 * accepts both the wire shape and a bare id, so tests exercise the real call.
 * 宿主的 `read` 参数是线上形态 `{ id }`；桩同时接受该形态与裸 id，因此测试走的是真实调用。
 */
function wireIdOf(request: AgentPersonId): string {
  const wire = request as AgentPersonId & { readonly id?: AgentPersonId }
  return String(wire.id ?? request)
}

/**
 * Build one stub identity service.
 * @param options - the initial roster and bindings.
 * @returns the service, with its logs.
 */
export function stubPersons(options: StubPersonsOptions = {}): StubPersons {
  const rows = new Map((options.rows ?? []).map(row => [String(row.id), row]))
  const updates: string[] = []
  const binds: string[] = []
  const bound = new Map(Object.entries(options.bound ?? {}))
  const viewOf = (id: string): AgentPersonView => {
    const found = rows.get(id)
    if (found === undefined) throw new Error(`the stub agent-person service has no ${id}`)
    return found
  }
  return {
    rows,
    updates,
    binds,
    list: async (): Promise<readonly AgentPersonView[]> => [...rows.values()],
    read: async (request: AgentPersonId): Promise<AgentPersonView> => viewOf(wireIdOf(request)),
    create: async (input: AgentPersonInput): Promise<AgentPersonView> => {
      const id = `person_${String(rows.size + 1)}`
      const created = personView(id, input.primaryProfession ?? input.professions[0] ?? 'standard', { professions: input.professions })
      rows.set(id, created)
      return created
    },
    update: async (id: AgentPersonId, patch: AgentPersonPatch): Promise<AgentPersonView> => {
      const current = viewOf(String(id))
      const professions = patch.professions ?? current.professions
      updates.push(`${String(id)}:${professions.join(',')}`)
      const next: AgentPersonView = { ...current, ...patch, professions }
      rows.set(String(id), next)
      return next
    },
    depart: async (id: AgentPersonId): Promise<AgentPersonView> => {
      const next: AgentPersonView = { ...viewOf(String(id)), departedAt: 1 }
      rows.set(String(id), next)
      return next
    },
    restore: async (id: AgentPersonId): Promise<AgentPersonView> => {
      const { departedAt: _departedAt, ...rest } = viewOf(String(id))
      rows.set(String(id), rest)
      return rest
    },
    bind: async (sessionId: string, personId: AgentPersonId): Promise<AgentSessionBinding> => {
      binds.push(`${sessionId}:${String(personId)}`)
      bound.set(sessionId, String(personId))
      return { sessionId, personId, professionId: viewOf(String(personId)).primaryProfession, source: 'explicit' }
    },
    personOf: async (sessionId: string): Promise<AgentPersonView | null> => {
      const id = bound.get(sessionId)
      return id === undefined ? null : viewOf(id)
    },
  }
}
