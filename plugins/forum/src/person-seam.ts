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

/**
 * The slice of the agent-person facade this seam reads.
 *
 * Narrower than the full abstract class on purpose: the forum never creates,
 * edits or binds a person, and a test can supply this one method without
 * casting through `unknown`.
 * 本接缝读取的智能体人门面切片。刻意比整个抽象类更窄：论坛绝不创建、编辑或绑定人，测试无需经 `unknown`
 * 强转就能提供这一个方法。
 */
export interface PersonReader {
  /** Read the person bound to one session. 读取绑定到一个会话的人。 */
  personOf(sessionId: string): Promise<AgentPersonView | null>
}

/** The header a page session uses to name itself. 页面会话用来指明自身的请求头。 */
export const FORUM_SESSION_HEADER = 'x-forum-session-id'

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
