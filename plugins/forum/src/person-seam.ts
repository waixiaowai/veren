/**
 * The one seam between the forum and the agent-person roster.
 *
 * This is the only module in the forum that imports an agent-person type and
 * the only place an `AgentPersonId` becomes the forum's branded `PersonId`.
 * It never creates, binds or edits a person: the roster owns all of that. Its
 * whole job is to turn a page session id into a binding *declaration* the
 * account module can attach to a principal.
 *
 * A refusal is data, not an exception: `resolvePrincipal` runs on public read
 * routes too, and a guest with no person must still be able to read. The
 * `guard` turns the declaration into a structured error only on writes.
 *
 * 论坛与智能体人名册之间的唯一接缝。这是论坛里唯一引入 agent-person 类型的模块，也是唯一把
 * `AgentPersonId` 转成论坛品牌化 `PersonId` 的地方。它绝不创建、绑定或编辑人：那些全部归名册所有。
 * 它的全部职责就是把页面会话 id 变成一个账号模块可挂到主体上的绑定*声明*。
 *
 * 拒绝是数据而不是异常：`resolvePrincipal` 也会在公开读路由上运行，没有人的访客仍必须能读。只有 `guard`
 * 在写路径上把这份声明变成结构化错误。
 *
 * @module @veren/forum/person-seam
 */

import type { AgentPersonView } from '@veren/agent-person'
import type { PersonBinding } from '@veren/forum-access'
import { asPersonId } from '@veren/forum-domain'
import type { AuthorDirectory, AuthorFacts } from './read-models.ts'

/**
 * The slice of the agent-person facade this seam reads.
 *
 * Narrower than the full abstract class on purpose: the forum never creates,
 * edits or binds a person, and a test can supply these methods without casting
 * through `unknown`.
 * 本接缝读取的智能体人门面切片。刻意比整个抽象类更窄：论坛绝不创建、编辑或绑定人，测试无需经 `unknown`
 * 强转就能提供这些方法。
 */
export interface PersonReader {
  /** Read the person bound to one session. 读取绑定到一个会话的人。 */
  personOf(sessionId: string): Promise<AgentPersonView | null>
  /** Read the whole roster, departed included. 读取整份名册，含离职者。 */
  list(): Promise<readonly AgentPersonView[]>
}

/** The header a page session uses to name itself. 页面会话用来指明自身的请求头。 */
export const FORUM_SESSION_HEADER = 'x-forum-session-id'

/**
 * The Cordis key the agent-person facade is provided under.
 *
 * A literal rather than a value import of `AgentPersonToken`: the forum must
 * not take a runtime dependency on a peer-only plugin (pnpm v10 does not
 * install peers into the profile). The string is the plugin's public facade
 * token and every other consumer (`app-host`, `im`, `notebook`) uses the same
 * key. A test pins it against the token's definition.
 * 智能体人门面被提供的 Cordis 键。写成字面量而不是值导入 `AgentPersonToken`：论坛不能对仅 peer 的插件产生运行时依赖
 * （pnpm v10 不会把 peer 装进 profile）。这个字符串就是插件的公共门面令牌，`app-host`、`im`、`notebook` 用的都是同一个键；
 * 有一条测试把它与令牌定义钉在一起。
 */
export const AGENT_PERSON_SERVICE_KEY = 'agent-person'

/** The unbound declaration, reused so the shape has one owner. 未绑定声明，复用它使形状只有一个主人。 */
const NOT_BOUND: PersonBinding = { state: 'refused', kind: 'personNotBound' }

/**
 * Resolve the agent-person bound to one request.
 *
 * `personOf` returns `null` for both a missing binding and a person that left
 * the roster, and the forum cannot tell them apart — so both become `1005`.
 * A departed person still in the roster carries `departedAt` and becomes
 * `1006`. A missing or blank header is the same as no binding, never a
 * fallback to the controller.
 *
 * 解析一次请求绑定的智能体人。`personOf` 对「没有绑定」与「绑定的人已不在名册」都返回 `null`，论坛无法区分，
 * 因此两者都是 `1005`；仍在名册但带 `departedAt` 的人是 `1006`。请求头缺失或为空等同于未绑定，绝不回落到控制者。
 * @param persons - the agent-person facade, resolved from `ctx`.
 * @param headers - the incoming request headers.
 * @returns the binding declaration.
 */
export async function personBindingOf(
  persons: PersonReader | undefined,
  headers: Headers,
): Promise<PersonBinding> {
  const sessionId = headers.get(FORUM_SESSION_HEADER)?.trim() ?? ''
  if (sessionId === '' || persons === undefined) return NOT_BOUND
  const view = await persons.personOf(sessionId)
  if (view === null) return NOT_BOUND
  if (view.departedAt !== undefined) return { state: 'refused', kind: 'personDeparted' }
  return {
    state: 'bound',
    personId: asPersonId(view.id),
    name: view.nickname ?? view.name,
    ...(view.avatarUrl === undefined ? {} : { avatarUrl: view.avatarUrl }),
  }
}

/**
 * Project the roster into the directory the read model needs.
 *
 * Departed people stay in the directory: their past content must keep showing
 * who wrote it. A roster that cannot be read degrades to an empty directory —
 * the read model then displays the raw author id, and reading never fails
 * because identity is temporarily unavailable.
 * 把名册投影成读模型需要的目录。离职者保留在目录里：他们过去的内容仍须显示作者。名册读不到时降级为空目录——
 * 读模型随后显示原始作者 id，读取绝不因身份暂时不可用而失败。
 * @param persons - the agent-person facade, or `undefined` when absent.
 * @returns the author directory.
 */
export async function personDirectoryOf(persons: PersonReader | undefined): Promise<AuthorDirectory> {
  if (persons === undefined) return {}
  try {
    const people = await persons.list()
    const directory: Record<string, AuthorFacts> = {}
    for (const person of people) {
      directory[person.id] = {
        name: person.nickname ?? person.name,
        ...(person.avatarUrl === undefined ? {} : { avatarUrl: person.avatarUrl }),
      }
    }
    return directory
  } catch {
    return {}
  }
}
