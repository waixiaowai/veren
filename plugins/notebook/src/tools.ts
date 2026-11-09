/**
 * Notebook tool builders: one `defineTool` product per notebook operation,
 * scoped to its caller at execution time.
 *
 * Nothing registers here. A mounter — today the notebook application
 * (`@veren/notebook-app`), the only registration face — defines the built
 * tools into the app catalog and mounts them into page sessions via
 * `meta.tools`, so the registry composes the external `notebook__<local>`
 * names and a tool only ever reaches a session that opened a notebook page.
 * The owner is read from the live Agent on every call and is never a
 * parameter: a caller has no way to name another person's notebook, because
 * the tool schema cannot express it and `notebookToolValue` composes every
 * key from the owner it resolved.
 *
 * 记事本工具构建器：一次记事本操作对应一个 `defineTool` 产物，执行时按调用者限定。
 *
 * 本文件不做任何注册。挂载方——今天是记事本应用（`@veren/notebook-app`，唯一的
 * 注册面）——把构建产物 define 进应用目录，并经 `meta.tools` 挂进页面会话；注册表
 * 因此拼出对外名 `notebook__<本地名>`，工具也只会到达打开过记事本页面的会话。归属
 * 在每次调用时取自活着的 Agent，永远不是参数：预设没有任何办法指定别人的记事本，
 * 工具 schema 表达不了，`notebookToolValue` 又只用它解析出的归属去拼每一个键。
 *
 * @module @veren/notebook/tools
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { GenericCallView, ToolDefinition } from '@deepseek-ai/dsh-tools'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import type { NotebookToolsPort } from './types.ts'
// 归属解析走 agent-person 的唯一归属入口：工具的调用者是人，不是一个预设。
// Ownership resolves through agent-person's single ownership entry: a tool's
// caller is a person, never a preset.
import type { AgentPerson } from '@veren/agent-person'
import { AGENT_PERSON_SERVICE } from '@veren/agent-person'
import { isPersonOwner } from './owner.ts'
// Type-only: pulls the `ctx.agentPresets` service declaration into this face
// (a declared hard inject of the owning service; read directly, never probed).
// 仅类型导入：把 `ctx.agentPresets` 的服务声明拉进本文件（所属服务的硬 inject，
// 直接读取，绝不探测）。
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
// 无损 JSON 投影只有一份实现（@veren/core）。
// The lossless-JSON projection lives in exactly one place (@veren/core).
import { jsonOf } from '@veren/core'
import type { JsonShape } from '@veren/core'

/** One refused call: a stable notebook code plus a model-facing account. */
class NotebookToolError extends Error {
  /**
   * @param code - stable machine-readable reason.
   * @param message - model-facing account of the refusal.
   */
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'NotebookToolError'
  }
}

/** Canonical list value: list rows without full bodies. */
const LIST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    notes: { type: 'array', required: true, items: { type: 'json' } },
  },
} as const

/** Canonical single-note value. */
const NOTE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    note: { type: 'json', required: true },
  },
} as const

/** Canonical delete value. */
const DELETE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    deleted: { type: 'boolean', required: true },
  },
} as const

/** Deterministic model content for every canonical tool value. */
function renderValue(_args: unknown, value: unknown): ContentBlock[] {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

/** Generic pending card: reads render as reads, writes as other work. */
function present(title: string, kind: 'read' | 'other', rawInput?: unknown): GenericCallView {
  return { card: 'generic', title, kind, ...rawInput === undefined ? {} : { rawInput } }
}

/** Stable refusal for failures not safe to expose. */
function internalError(): NotebookToolError {
  return new NotebookToolError('internal_error', 'The notebook operation failed.')
}

/**
 * Translate one caught value into the model-facing refusal. Discrimination
 * rides the framework's structural marker (`remoteErrorOf`) rather than
 * `instanceof`: a dual package instance — a nested `node_modules` copy
 * resolving the same import to a second class identity — makes instanceof
 * falsely false and flattened every refusal into the generic text.
 * 把捕获值翻译成面向模型的拒绝。识别走框架的结构标记（`remoteErrorOf`）而非
 * `instanceof`：双包实例——嵌套 `node_modules` 副本把同一导入解析成第二个类
 * 身份——会让 instanceof 假阴，把所有拒绝压成通用文案。
 */
function operationError(error: unknown): NotebookToolError {
  const remote = remoteErrorOf(error)
  if (remote !== undefined && remote.code.startsWith('notebook/')) {
    return new NotebookToolError(remote.code, remote.message)
  }
  return internalError()
}

export { notebookToolValue, present, renderValue }

/** Refuse a call that cannot name its owner. */
function noCaller(): NotebookToolError {
  return new NotebookToolError(
    'no_caller',
    'this call has no agent, so there is no person whose notebook it could use.',
  )
}

/**
 * Refuse a call whose session has no bound person. The message names the action:
 * a model that reads it can ask the user to bind a person and retry.
 * 拒绝一个会话未绑人的调用。文案点名了可执行动作：模型读到它会请用户绑定人后重试。
 */
function noPerson(): NotebookToolError {
  return new NotebookToolError(
    'notebook/no_person',
    'this session has no agent person bound, so there is no notebook whose owner it could be; '
      + 'bind a person to this session, then retry.',
  )
}

/** The shared note id parameter. 共享的笔记 id 参数。 */
const NOTE_ID_PARAM = { id: { type: 'string', description: '笔记 id，来自 list_notes', required: true } } as const

/**
 * Resolve the calling owner from the live Agent: the person the session is
 * bound to, through agent-person's single ownership entry.
 *
 * There is no fallback. A session without a person — or a host without
 * agent-person — is a refusal with `notebook/no_person`, never a quiet
 * degradation to the pinned profession: data filed under a profession outlives
 * its author and leaks across everyone running that preset.
 *
 * 从活 Agent 解析调用者归属：本会话绑定的人，经 agent-person 的唯一归属入口。
 *
 * 没有回退。未绑人的会话——或未组合 agent-person 的宿主——都以 `notebook/no_person`
 * 拒绝，绝不静默降级到钉住的职业：按职业归档的数据会活得比作者更久，并在所有跑该预设的人
 * 之间串门。
 * @param ctx - Host context carrying the agent-person facade.
 * @param agent - the calling Agent, when the execution has one.
 * @returns the person owner, or `undefined` outside an agent.
 * @throws NotebookToolError `notebook/no_person` when the session has no person.
 */
async function callerOf(ctx: Context, agent: Agent | undefined): Promise<string | undefined> {
  if (agent === undefined) return undefined
  const persons: AgentPerson | undefined = ctx.get(AGENT_PERSON_SERVICE)
  if (persons === undefined) throw noPerson()
  // 绑定以会话 id 为键；`agent.id` 与 `agent.session.header.id` 由 dsh 强制相等
  // （agent registry 的 enter() 校验），这里统一走 header.id 读取。
  // The binding is keyed by session id; dsh enforces `agent.id ===
  // agent.session.header.id`, so this reads the header id consistently.
  let owner: string
  try {
    owner = await persons.ownerOf(agent.session.header.id)
  } catch (error: unknown) {
    // agent-person 的未绑人拒绝（AGENT_PERSON_UNBOUND）翻成记事本自己的稳定码：调用方
    // 只该看到一个能力拒绝码，而不是另一层的错误类型。
    // agent-person's unbound refusal folds into the notebook's own stable code: a
    // caller sees one capability's refusal, not another layer's error type.
    ctx.logger.warn(`notebook: no owner for session ${agent.session.header.id}: ${String(error)}`)
    throw noPerson()
  }
  if (!isPersonOwner(owner)) throw noPerson()
  return owner
}

/**
 * Run one owner-scoped notebook operation for a tool call: resolve the caller's
 * person, project the result onto lossless JSON, and translate refusals into
 * stable model-facing errors.
 * 为一次工具调用运行一个按归属限定的记事本操作：解析调用者所属的人，把结果投影成无损
 * JSON，并把拒绝翻译成稳定的模型可见错误。
 */
async function notebookToolValue<T>(
  ctx: Context,
  agent: Agent | undefined,
  run: (owner: string) => Promise<T>,
): Promise<JsonShape<T>> {
  const owner = await callerOf(ctx, agent)
  if (owner === undefined) throw noCaller()
  try {
    return jsonOf(await run(owner))
  } catch (error: unknown) {
    throw operationError(error)
  }
}

/** 列表工具构建器：列出调用者所属之人的卡片，最新更新在前，可按类别过滤 / the list tool builder: the caller person's cards, newest first, optional kind filter */
export function buildNotebookListDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'list_notes',
    description: 'List the cards in the caller person\u2019s private card box, newest first; '
      + 'rows carry ids, titles, excerpts, timestamps, and the lifecycle kind (fleeting/permanent/project). '
      + 'Filter to fleeting to see the raw intake queue (process those first: promote or trash within a day '
      + 'or two of capture). Parameters: kind?.',
    parameters: {
      kind: { type: 'string', description: '可选类别过滤：fleeting（闪念进料，先加工）/ permanent（永久卡）/ project（项目卡）；省略则全部' },
    },
    output: { schema: LIST_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent,
      async owner => ({ notes: await port().list(owner, parseKind(args.kind)) })),
    presentCall: args => present('列出卡片', 'read', args.kind ?? 'all'),
  })
}

/** Parse the optional kind filter, refusing an unknown word. 解析可选类别过滤，拒绝不认识的词。 */
function parseKind(kind: unknown): 'fleeting' | 'permanent' | 'project' | undefined {
  if (kind === undefined || kind === '') return undefined
  if (kind === 'fleeting' || kind === 'permanent' || kind === 'project') return kind
  throw new NotebookToolError('notebook/input-invalid', `unknown kind "${String(kind)}"; use fleeting, permanent, or project.`)
}

/** 读取工具构建器：读一张卡的全文 / the read tool builder: one card's whole body */
export function buildNotebookReadDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'read_note',
    description: 'Read one card of the caller person\u2019s card box, including its whole body. Parameters: id.',
    parameters: NOTE_ID_PARAM,
    output: { schema: NOTE_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent, async owner => ({ note: await port().read(owner, args.id) })),
    presentCall: args => present('读取卡片', 'read', args.id),
  })
}

/** 新建工具构建器：写入一张新永久卡 / the write tool builder: one new permanent card */
export function buildNotebookWriteDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'write_note',
    description: 'Write a new PERMANENT card into the caller person\u2019s card box \u2014 the compounded product: '
      + 'one card carries one idea and reads on its own; the title is a complete phrase and doubles as the '
      + 'card\u2019s link address, so it must be unique among link-target cards. Link related cards inline with '
      + '[[title]] \u2014 every target must already exist (fleeting cards are not targets), and the write is '
      + 'refused otherwise. For a raw, unprocessed thought use capture_note instead. Parameters: title, body.',
    parameters: {
      title: { type: 'string', description: '完整短语标题，一卡一想法', required: true },
      body: { type: 'string', description: '正文，可含 [[标题]] 链接；目标必须已存在（闪念不可作目标）', required: true },
    },
    output: { schema: NOTE_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent,
      async owner => ({ note: await port().create(owner, args.title, args.body) })),
    presentCall: args => present('新建卡片', 'other', args.title),
  })
}

/** 捕获工具构建器：进料一张闪念卡（带 anchor 即项目卡）/ the capture tool builder: one intake card (anchored = project card) */
export function buildNotebookCaptureDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'capture_note',
    description: 'Capture a card at the loose end of the lifecycle \u2014 the raw intake of the card box (a sudden '
      + 'thought, or a brief reading excerpt in your own words). Deliberately loose: the title is optional (minted '
      + 'from the first body line), [[links]] may point at cards that do not exist yet, and the card stays off the '
      + 'link graph. Pass anchor (a task-workbench taskId) to file the card as a PROJECT card instead; omit it for a '
      + 'fleeting card. A fleeting card is a REMINDER, not knowledge: process it within a day or two \u2014 distill '
      + 'it into a permanent card with promote_note, or throw it away with delete_note; list_notes(kind: fleeting) '
      + 'shows the queue. A project card closes with archive_note once its insights are distilled. Parameters: body, '
      + 'title?, anchor?.',
    parameters: {
      body: { type: 'string', description: '闪念正文：原始想法或阅读摘录；[[链接]] 可悬空', required: true },
      title: { type: 'string', description: '可选标题；省略则取正文首行' },
      anchor: { type: 'string', description: '可选：task-workbench 的 taskId；传入即把这张卡立为项目卡（kind=project）' },
    },
    output: { schema: NOTE_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent,
      async owner => ({ note: await port().capture(owner, args.body, args.title, args.anchor) })),
    presentCall: args => present('捕获卡片', 'other', args.title ?? String(args.body ?? '').slice(0, 40)),
  })
}

/** 改写工具构建器：替换标题/正文，带乐观并发守卫 / the rewrite tool builder: title/body replacement with the optimistic-concurrency guard */
export function buildNotebookRewriteDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'rewrite_note',
    description: 'Replace the title, the body, or both of one card of the caller person\u2019s card box. '
      + 'Pass the updatedAt you read as expectedUpdatedAt to be refused instead of overwriting a newer edit. '
      + 'Renaming the card retargets every inbound link automatically; a new body must still satisfy the '
      + '[[title]] link rules. Parameters: id, title?, body?, expectedUpdatedAt?.',
    parameters: {
      ...NOTE_ID_PARAM,
      title: { type: 'string', description: '新标题；省略则保留；改名后入链自动跟随' },
      body: { type: 'string', description: '新正文；省略则保留；[[标题]] 目标必须已存在' },
      expectedUpdatedAt: { type: 'string', description: '上次读到的 updatedAt；卡片已被改动时本次写入被拒绝' },
    },
    output: { schema: NOTE_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent, async owner => ({
      note: await port().update(owner, args.id, {
        ...(args.title === undefined ? {} : { title: args.title }),
        ...(args.body === undefined ? {} : { body: args.body }),
        ...(args.expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt: args.expectedUpdatedAt }),
      }),
    })),
    presentCall: args => present('改写卡片', 'other', args.id),
  })
}

/** 删除工具构建器：永久删除一张卡 / the delete tool builder: one card, permanently */
export function buildNotebookDeleteDefinition(ctx: Context, port: () => NotebookToolsPort): ToolDefinition {
  return defineTool({
    name: 'delete_note',
    description: 'Permanently delete one card of the caller person\u2019s card box; confirm with the user '
      + 'before calling. Refused while other cards still link to it \u2014 remove those [[title]] links first. '
      + 'On a fleeting card this is the method\u2019s throw-away step: only after the idea was distilled into a '
      + 'permanent card (promote_note) \u2014 an unprocessed fleeting card deleted here is an idea lost. '
      + 'Parameters: id.',
    parameters: NOTE_ID_PARAM,
    output: { schema: DELETE_SCHEMA, render: renderValue },
    execute: (args, exec) => notebookToolValue(ctx, exec.agent,
      async owner => ({ deleted: await port().remove(owner, args.id) })),
    presentCall: args => present('删除卡片', 'other', args.id),
  })
}
