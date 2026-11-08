/**
 * The pages' owner resolution: one call into agent-person's single ownership
 * entry, and the honest shapes for "nobody is bound".
 *
 * The notebook used to answer "whose box is this?" with its own copy of the
 * person-first / preset-fallback rule, reading `getter('agent-person')` — a key
 * the service never registers (it registers `agent-person-service`), so the
 * person branch never fired and every session silently fell back to its preset.
 * That copy is gone: agent-person owns the answer, this module only translates
 * its refusal into a state the page states honestly. No preset is ever
 * substituted for a person — an unbound session reads as "unknown owner", with
 * the pointer to binding one.
 *
 * 页面归属解析：一次调用 agent-person 的唯一归属入口，以及"未绑人"的如实形状。
 *
 * 记事本过去自带一份"人优先、预设兜底"的副本，读的是 `getter('agent-person')`——服务
 * 从不注册这个键（它注册的是 `agent-person-service`），于是人分支从未生效，每个会话都
 * 静默退回自己的预设。那份副本已删除：归属答案归 agent-person 所有，本模块只把它的
 * 拒绝翻译成页面如实陈述的状态。绝不拿预设顶替人——未绑人的会话读作"归属未知"，
 * 并给出绑定指引。
 *
 * @module @veren/notebook-app/owner
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { AgentPerson } from '@veren/agent-person'
import { AGENT_PERSON_SERVICE, PERSON_OWNER_PREFIX } from '@veren/agent-person'

/** Read the agent-person face off any scope without declaring it an injection. 在不声明注入的前提下从任意作用域读 agent-person 面。 */
export function personFace(ctx: Context): AgentPerson | undefined {
  // 作用域是拓扑敏感的，故走 ctx.get 而非属性代理；键由 agent-person 自己导出。
  // The scope is topology-sensitive, so this reads via ctx.get, not the property
  // proxy; the key comes from agent-person itself, never retyped here.
  return ctx.get(AGENT_PERSON_SERVICE) as AgentPerson | undefined
}

/**
 * Whether the session's owner is established / 会话归属是否已确立。
 *
 * `bound` carries the notebook owner string (`person:<id>`); `unbound` carries
 * the machine-readable refusal so the page can say which pointer applies;
 * `unavailable` means agent-person is not in this deployment at all.
 */
export type OwnerState =
  | { readonly kind: 'bound'; readonly owner: string }
  | { readonly kind: 'unbound'; readonly reason: string }
  | { readonly kind: 'unavailable'; readonly reason: string }

/** The fixed pointer an unbound session receives: bind a person, never guess. 未绑会话收到的固定指引：去绑人，绝不自猜。 */
export const UNBOUND_HINT = '归属未知：本会话没有绑定智能体人。请用户到「智能体人」页把本会话绑定到一个人，'
  + '绑定后重开本页 URL 即生效。不要按预设猜测归属，也不要编造卡片。'
  + ' / Owner unknown: this session is not bound to an agent person. Ask the user to bind this session'
  + ' to one person in the agent-person page, then reopen this page url; never guess the owner from a preset, never invent cards.'

/** Translate one caught owner-resolution failure into the page's honest state. 把一次归属解析失败翻译成页面如实状态。 */
function ownerFailure(error: unknown): OwnerState {
  return { kind: 'unbound', reason: error instanceof Error ? error.message : String(error) }
}

/**
 * Resolve one session's owner through agent-person's single entry.
 * 经 agent-person 的唯一入口解析一个会话的归属。
 *
 * @param agent - the page session's live Agent. 页面会话的活 Agent。
 * @returns the owner state; never a preset-derived owner. 归属状态；绝不返回由预设推出的归属。
 */
export async function resolveOwner(agent: Agent): Promise<OwnerState> {
  // 服务缺席（部署没有这层身份）与"未绑人"同样是如实状态，都不是退回预设的理由。
  // Service absent (this deployment has no identity layer) and "unbound" are
  // both honest states — neither is a licence to fall back to a preset.
  const persons = personFace(agent.ctx)
  if (persons === undefined) return { kind: 'unavailable', reason: 'agent-person 未安装 / agent-person is not installed' }
  try {
    // ownerOf 是与工具取调用者同源的唯一入口 / ownerOf is the single entry shared with the tools
    return { kind: 'bound', owner: await persons.ownerOf(agent.session.header.id) }
  } catch (error: unknown) {
    return ownerFailure(error)
  }
}

/** The display name of one bound person, when the roster can answer. 已绑人的显示名（名册能答时）。 */
export async function personNameOf(agent: Agent, owner: string): Promise<string | undefined> {
  if (!owner.startsWith(PERSON_OWNER_PREFIX)) return undefined
  const persons = personFace(agent.ctx)
  if (persons === undefined) return undefined
  try {
    const rows = await persons.list()
    return rows.find(row => row.id === owner.slice(PERSON_OWNER_PREFIX.length))?.name
  } catch {
    // 名册读失败只会少一个名字，不改变归属事实 / a roster read failure only costs a name, never the owner fact
    return undefined
  }
}
