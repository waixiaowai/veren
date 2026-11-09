/**
 * 页面会话的创建路径（`PageSessionPort.create` 的实体）：选默认模型 → 定工作区
 * → 建会话并当场激活 agent → 应用页面作用域屏蔽 → 登记工作区归属 → 落权威标题。
 * The page session's create path (the body of `PageSessionPort.create`): pick
 * the default model → resolve the workspace → create the session and activate
 * its agent right away → apply the page-scope masking → record the workspace
 * membership → land the authoritative title.
 * @module @veren/app-host/session-port-open
 */
import type { Context } from '@deepseek-ai/cordis'
// 类型-only import：拉取 ctx.agentDefaultModel 的 declaration merging（部署默认模型选型）
// type-only import: pulls the ctx.agentDefaultModel declaration merge (the deployment default model)
import type {} from '@deepseek-ai/dsh-agent-default-model'
// 类型-only import：拉取 ctx.tools（restrict 的实际服务面来源）；不能靠间接 merge。
// type-only import: declares ctx.tools — the actual service face behind restrict. Never transitive.
import type {} from '@deepseek-ai/dsh-tools'
// 类型-only import：拉取 session/title 事件的 SessionEventMap merge（权威标题落盘用）
// type-only import: pulls the session/title event's SessionEventMap merge (authoritative title persistence)
import type {} from '@deepseek-ai/dsh-session-title'
// 类型-only import：拉取 ctx.agents / ctx.sessions 的 declaration merging。
// type-only import: pulls the ctx.agents / ctx.sessions declaration merges.
import type {} from '@deepseek-ai/dsh-agent'
import type { AgentHandles } from './session-port-handles.ts'
import { sid } from './session-id.ts'
import { pageSessionWorkspace } from './session-workspace.ts'

/**
 * H 的根因修复：页面会话必须当场激活 agent（不再是"等用户进入"）。GUI 侧栏按
 * blank（没有第一条 turn）隐藏非当前会话——不激活 agent，页面会话永远 blank，
 * 也就永远不可见、进不去，agent 永远不会被激活（死锁）。agents.create 会连同
 * 创建会话并发布 agent/created；组件体的唯一一次渲染随之落到这个活 agent 上，
 * 第一条 turn 随之提交。
 * The root-cause fix: a page session activates its agent right away (no more
 * "wait until the user enters"). The GUI sidebar hides non-current blank
 * sessions — without an agent the page session stays blank forever, so it can
 * never be seen or entered and its agent can never activate (a deadlock).
 * agents.create publishes the session and agent/created; the body's one render
 * then lands on this live agent, and the first turn commits.
 *
 * 各步依据（inline 注释的完整版）：
 * - 模型：agentOptions.model 来自部署默认模型（agentDefaultModel）——agent-loop
 *   用 agent.options.model 注册 {{model}} 提示变量，不给模型则 deployment
 *   persona 段的插值首回合即失败（真机实测）；与 webhook 会话创建
 *   （experimental/webhook/src/session.ts）同一选型路径。
 * - 工作区：cwd 决定候选匹配、attachSession 记候选表，两者缺一都落「未分组」；
 *   注册表为空退回进程 cwd，仍可开会话。
 * - 屏蔽：页面会话已在页面之内，app_open/app_list/app_pages 对本 agent 隐藏——
 *   模型照 PAGE 块再调 app_open 打开同一 URL 会自激成"开页 → 新 agent → 再开页"
 *   的递归（真机实测的会话雪崩）；屏蔽随 agent fiber 生灭，无需单独释放。
 * - 标题：instanceTitle 是页面实例的权威标题（§3.6.1），立即落成 user source
 *   的 session/title（空 messageSeqs 恰好是 user 标题的合法形状）——侧栏按它
 *   显示，且不会被标题 LLM 事后改写。
 * Rationale per step (full versions of the inline comments):
 * - model: from the deployment default (agentDefaultModel) — the agent loop
 *   registers {{model}} from agent.options.model; without it the deployment
 *   persona's interpolation fails on the first turn (live-tested); same path as
 *   the webhook session creation.
 * - workspace: the cwd drives candidate matching and attachSession writes the
 *   candidate account; either missing lands in "ungrouped"; an empty registry
 *   falls back to the process cwd so the open still works.
 * - masking: the session is already inside the page, so app_open / app_list /
 *   app_pages are hidden — following the PAGE block by re-opening the same url
 *   would self-ignite the "open page → new agent → open page" recursion (the
 *   live session avalanche); the masking dies with the agent fiber.
 * - title: instanceTitle is the authoritative title (§3.6.1), landed now as a
 *   user-source session/title (empty messageSeqs is the legal user-title shape)
 *   — the sidebar shows it and the title LLM never rewrites it.
 * @param ctx - 宿主上下文（读 sessions / agents / agentDefaultModel）。
 * @param handles - 句柄表（新句柄登记，废弃/回滚路径据此整体拆除）。
 * @param sessionId - 页面实例的会话 id / the page instance's session id
 * @param title - 实例权威标题（§3.6.1）/ the instance's authoritative title
 */
export async function openPageSession(ctx: Context, handles: AgentHandles, sessionId: string, title: string): Promise<void> {
  const selected = ctx.agentDefaultModel.currentSelection()
  const workspace = await pageSessionWorkspace(ctx)
  const handle = await ctx.agents.create({
    sessionId: sid(sessionId),
    agentOptions: { provider: selected.provider, model: selected.model },
    meta: { cwd: workspace?.path ?? process.cwd(), agentPreset: 'standard' },
  })
  handles.hold(sessionId, handle)
  await bindPageOwner(ctx, sessionId)
  // 页面作用域屏蔽（见 JSDoc）：随 agent fiber 生灭 / page-scope masking (see JSDoc): dies with the fiber
  handle.agent.ctx.tools.restrict({ deny: ['app_open', 'app_list', 'app_pages'] })
  await joinPageWorkspace(ctx, sessionId, workspace)
  ctx.sessions.get(sid(sessionId))?.append('session/title', { title, messageSeqs: [], source: { kind: 'user' } })
}

/**
 * The agent-person shape this module reads, kept narrow on purpose.
 *
 * The forum reads its author identity from this same binding, so the seam is
 * intentionally a structural subset rather than an import of the plugin.
 * 本模块读取的智能体人形状，刻意保持很窄。论坛的作者身份从同一条绑定读取，因此这个接缝刻意写成结构子集，
 * 而不是导入那个插件。
 */
interface PageOwner {
  readonly defaultFor?: (professionId: string) => Promise<{ readonly id: string } | null>
  readonly bind?: (sessionId: string, personId: string, professionId?: string) => Promise<unknown>
}

/**
 * Bind one page session to the profession's default person.
 *
 * Runs after the agent exists (so a bind cannot race the turn boundary) and
 * before the page is announced. A failed bind only logs: an identity problem
 * must never take the page away from its user.
 * 把页面会话绑定到该职业的默认人。在 agent 已建好之后运行（因此绑定不会与回合边界竞争），并在页面宣告之前完成。
 * 绑定失败只留痕：身份问题绝不能把页面从用户手里拿走。
 * @param ctx - 宿主上下文 / the host context.
 * @param sessionId - 页面实例的会话 id / the page instance's session id.
 */
async function bindPageOwner(ctx: Context, sessionId: string): Promise<void> {
  const persons = ctx.get('agent-person') as PageOwner | undefined
  if (persons?.defaultFor === undefined || persons.bind === undefined) return
  try {
    const person = await persons.defaultFor('standard')
    if (person !== null) await persons.bind(sessionId, person.id, 'standard')
  } catch (error: unknown) {
    ctx.logger.warn(`app-host: page session ${sessionId} could not bind a person: ${String(error)}`)
  }
}

/**
 * Attach the page session to the workspace whose cwd it was opened with.
 *
 * A failure logs but never aborts the open: the session already exists, and a
 * missing candidate-table entry costs sidebar placement, not the page itself.
 * 把页面会话加入它打开时所用 cwd 的工作区。失败只留痕而不中止开页：会话已存在，候选表缺一条只影响侧栏归位，
 * 不影响页面本身。
 * @param ctx - 宿主上下文 / the host context.
 * @param sessionId - 页面实例的会话 id / the page instance's session id.
 * @param workspace - the resolved workspace, when any / 已解析的工作区（若有）.
 */
async function joinPageWorkspace(
  ctx: Context,
  sessionId: string,
  workspace: Awaited<ReturnType<typeof pageSessionWorkspace>>,
): Promise<void> {
  if (workspace === undefined) return
  await workspace.attachSession(sid(sessionId)).catch((error: unknown) => {
    ctx.logger.warn(`app-host: page session ${sessionId} could not join workspace "${workspace.id}": ${String(error)}`)
  })
}
