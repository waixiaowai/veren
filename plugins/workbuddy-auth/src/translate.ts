/**
 * 请求翻译：harness 消息/工具词汇 → WorkBuddy 的 OpenAI 兼容 wire。
 * Request translation: the harness message/tool vocabulary → WorkBuddy's
 * OpenAI-compatible wire.
 *
 * 模型 id 面：单路由内两区域并存而上游 id 有跨区域撞名（`glm-5.3` 两区都在、
 * 元数据不同），所以 harness 面的 id 带区域前缀（`cn:`/`global:`），wire 上
 * 永远发裸上游 id。显示名缀区域标签与计费倍率。
 * Model-id scheme: the single route carries both regions while upstream ids
 * collide across them (`glm-5.3` exists in both with different metadata), so
 * harness-facing ids carry a region prefix (`cn:`/`global:`) and the wire
 * always sends the bare upstream id. Display names carry a region tag and the
 * billing rate.
 *
 * 图片面：模型声明 `image` 输入时翻成 OpenAI 兼容的 `image_url`（data URL，字节
 * 由附件服务准备，见 images.ts）；文本模型收到的图片已被宿主投影为占位文本，
 * 本层再剥一次，保证文本模型永远拿不到图片块。
 * Image face: when the model declares `image` input, images become
 * OpenAI-compatible `image_url` parts (a data URL; bytes prepared by the
 * attachment service, see images.ts). A text model receives images already
 * projected to placeholder text by the host, and this layer strips them again,
 * so a text-only model can never receive an image block.
 *
 * @module @veren/workbuddy-auth/translate
 */
import type { ContentBlock, GenerateOptions, RequestMessage, ToolSchema } from '@deepseek-ai/dsh-llm'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { routeSystemForRegion, type RoutedSystem, type WorkBuddyRegion } from '@veren/workbuddy-protocol'
import { imageDataUrl, type RequestImages } from './images.ts'

/** 区域 → harness 面 id 前缀。Region → harness-facing id prefix. */
const REGION_PREFIX: Readonly<Record<WorkBuddyRegion, string>> = { cn: 'cn:', global: 'global:' }

/** 区域短标签（显示名用）。Short region tags (for display names). */
const REGION_TAG: Readonly<Record<WorkBuddyRegion, string>> = { cn: '国内', global: '国际' }

/** 组装 harness 面的模型 id。Composes the harness-facing model id. */
export function composeModelId(region: WorkBuddyRegion, upstreamId: string): string {
  return `${REGION_PREFIX[region]}${upstreamId}`
}

/** 区域显示标签。The region display tag. */
export function regionTag(region: WorkBuddyRegion): string {
  return REGION_TAG[region]
}

/**
 * 解析 harness 面模型 id：剥区域前缀得区域与裸上游 id。
 * 无前缀 = 旧选择器残留或外部直呼 —— 显式拒绝（INVALID_REQUEST），不猜区域。
 * Parses a harness-facing model id into region + bare upstream id. A prefixless
 * id is explicitly refused (INVALID_REQUEST) — the region is never guessed.
 */
export function parseModelId(model: string): { region: WorkBuddyRegion; upstreamId: string } {
  if (model.startsWith(REGION_PREFIX.cn)) return { region: 'cn', upstreamId: model.slice(REGION_PREFIX.cn.length) }
  if (model.startsWith(REGION_PREFIX.global)) return { region: 'global', upstreamId: model.slice(REGION_PREFIX.global.length) }
  throw new LlmError(
    `workbuddy: model id must carry a region prefix ("cn:…"/"global:…"), got "${model}"`,
    'INVALID_REQUEST',
  )
}

/**
 * 档位映射：harness 档位 id → wire `reasoning_effort` 值。
 * `off`/`minimal` 不在上游词表且两区域都拒 `off`（字段缺省是唯一各处实测皆过
 * 的形态），整个省略；声明档位原样放行。
 * Effort mapping: harness effort id → wire `reasoning_effort`. `off`/`minimal`
 * are outside the upstream vocabulary (`off` is rejected by both regions;
 * omission is the only form measured good everywhere), so they drop entirely;
 * declared spellings pass through.
 */
export function translateEffort(effort: string | undefined): string | undefined {
  if (effort === undefined || effort === '' || effort === 'off' || effort === 'minimal') return undefined
  return effort
}

/** 组装 wire 请求体（方言准备由协议库的 prepareBodyForRegion 负责）。Assembles the wire body (dialect preparation lives in the protocol's prepareBodyForRegion). */
export function translateRequest(options: GenerateOptions, upstreamId: string, effort: string | undefined, region: WorkBuddyRegion, images: RequestImages): Record<string, unknown> {
  return {
    model: upstreamId,
    messages: translateMessages(options.messages, options.system, region, images),
    stream: true,
    ...(effort === undefined ? {} : { reasoning_effort: effort }),
    ...(options.tools === undefined || options.tools.length === 0 ? {} : { tools: translateTools(options.tools) }),
    ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
    ...(options.maxTokens === undefined ? {} : { max_tokens: options.maxTokens }),
    ...(options.stop === undefined ? {} : { stop: options.stop }),
  }
}

/**
 * 系统提示收集与透传分流：`system` 参数与 messages 里的 `system` 角色消息
 * 汇成一份提示文本，其余消息按序分出。
 * Collects the system texts and splits the passthrough: the `system` argument
 * and `system`-role messages merge into one prompt text; the rest keep order.
 */
function splitSystem(messages: readonly RequestMessage[], system: string | undefined): { readonly parts: string[]; readonly passthrough: RequestMessage[] } {
  const parts: string[] = []
  if (system !== undefined && system.trim() !== '') parts.push(system)
  const passthrough: RequestMessage[] = []
  for (const message of messages) {
    if (message.role === 'system') {
      const text = joinText(message.content)
      if (text.trim() !== '') parts.push(text)
      continue
    }
    passthrough.push(message)
  }
  return { parts, passthrough }
}

/**
 * 透传消息逐条翻译；CN 改道上下文随首条 user 消息投递，返回是否已挂。
 * Translates the passthrough messages one by one; the CN-rerouted context
 * rides on the first user message. Returns whether it got attached.
 */
function translatePassthrough(passthrough: readonly RequestMessage[], routed: RoutedSystem, images: RequestImages): { readonly wire: unknown[]; readonly contextAttached: boolean } {
  const wire: unknown[] = []
  let contextAttached = false
  for (const message of passthrough) {
    const translated = translateOne(message, images)
    // CN 改道：完整系统提示包在 `<runtime_context>` 里随首条 user 消息投递。
    // CN reroute: the full prompt rides in the first user message wrapped in <runtime_context>.
    if (routed.systemAsUserContext !== undefined && !contextAttached && translated.length > 0
      && message.role === 'user') {
      wire.push(...withUserContextPrefix(translated, routed.systemAsUserContext))
      contextAttached = true
      continue
    }
    wire.push(...translated)
  }
  return { wire, contextAttached }
}

/**
 * 消息序列翻译：role 分派 + 块级投影 + 区域系统提示改道。
 * 系统提示有两个可能入口——`options.system` **和** messages 里的 `system`
 * 角色消息（harness 实测走的是后者）——两者都必须过 routeSystemForRegion，
 * 否则真实提示会原样漏到 CN 线上被内容拦截（真机踩过）。
 * Message-sequence translation: role dispatch, per-block projection, region
 * system routing. The system prompt has TWO entry points — `options.system`
 * and `system`-role messages inside `messages` (the harness uses the latter,
 * live-measured) — both must go through routeSystemForRegion, or the real
 * prompt leaks raw onto the CN wire and gets intercepted (a live-taught
 * lesson).
 */
function translateMessages(messages: readonly RequestMessage[], system: string | undefined, region: WorkBuddyRegion, images: RequestImages): unknown[] {
  const { parts, passthrough } = splitSystem(messages, system)
  const routed = routeSystemForRegion(region, parts.length === 0 ? undefined : parts.join('\n\n'))
  const wire: unknown[] = []
  if (routed.systemOnWire.length > 0) wire.push({ role: 'system', content: routed.systemOnWire })
  const tail = translatePassthrough(passthrough, routed, images)
  wire.push(...tail.wire)
  // 没有任何 user 消息时改道内容无处附着：单独作为一条 user 注入（会话标题
  // 等辅助调用的形状）。
  // With no user message to attach to, the context rides alone (auxiliary calls like session titles).
  if (routed.systemAsUserContext !== undefined && !tail.contextAttached) {
    wire.push({ role: 'user', content: [{ type: 'text', text: routed.systemAsUserContext }] })
  }
  return wire
}

/** 给首条 wire user 消息的前段插入运行时上下文文本（OpenAI 形内容数组）。 */
/** Prepends the runtime-context text to the first wire user message (OpenAI content array). */
function withUserContextPrefix(translated: unknown[], context: string): unknown[] {
  const first = translated[0] as { content?: unknown } | undefined
  if (first !== undefined && Array.isArray(first.content)) {
    first.content = [{ type: 'text', text: context }, ...first.content]
    return translated
  }
  if (first !== undefined && typeof first.content === 'string') {
    first.content = `${context}\n\n${first.content}`
    return translated
  }
  return [{ role: 'user', content: [{ type: 'text', text: context }] }, ...translated]
}

/** 单条消息翻译；未知块类型按 merge-extensible 词汇契约直接落空。 */
/** Translates one message; unknown block types fall through per the merge-extensible vocabulary contract. */
function translateOne(message: RequestMessage, images: RequestImages): unknown[] {
  switch (message.role) {
    case 'system': return [{ role: 'system', content: joinText(message.content) }]
    case 'user': return [{ role: 'user', content: userParts(message.content, images) }]
    case 'assistant': return translateAssistant(message)
    case 'tool': return [{ role: 'tool', tool_call_id: message.toolCallId, content: joinText(message.content) }]
    default: return []
  }
}

/** assistant 消息：可见文本 + 工具调用；reasoning 块不可回放，按 OpenAI 语义丢弃。 */
/** Assistant message: visible text plus tool calls; reasoning blocks are not replayable and drop per OpenAI semantics. */
function translateAssistant(message: Extract<RequestMessage, { role: 'assistant' }>): unknown[] {
  const text = message.content
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text).join('')
  const toolCalls = message.content
    .filter((block): block is Extract<ContentBlock, { type: 'tool-call' }> => block.type === 'tool-call')
    .map(block => ({ id: block.id, type: 'function', function: { name: block.name, arguments: block.arguments } }))
  if (toolCalls.length === 0) return [{ role: 'assistant', content: text }]
  return [{ role: 'assistant', content: text.length > 0 ? text : null, tool_calls: toolCalls }]
}

/**
 * 用户内容：文本直译；图片按已准备的请求版本发 `image_url`；文件没有原生拼写，
 * 保留占位文本（宿主已把文件投影为句柄文本，这里只是兜底）。
 * 图片块找不到请求版本是内部不一致而非用户输入错误——响亮抛，绝不静默丢图。
 * User content: text translates directly; an image sends `image_url` built from
 * its prepared request version; files have no native spelling and keep their
 * placeholder text (the host projects files to handle text, so this is a
 * fallback). An image block with no prepared version is an internal
 * inconsistency, not bad user input: it fails loud rather than silently
 * dropping the image.
 */
function userParts(content: readonly ContentBlock[], images: RequestImages): unknown[] {
  const parts: unknown[] = []
  for (const block of content) {
    if (block.type === 'text') parts.push({ type: 'text', text: block.text })
    else if (block.type === 'image' && block.offloaded !== true) parts.push(imagePart(images, block))
    else if (block.type === 'image') parts.push({ type: 'text', text: '[image omitted]' })
    else if (block.type === 'file') parts.push({ type: 'text', text: '[file omitted]' })
  }
  return parts.length > 0 ? parts : [{ type: 'text', text: '' }]
}

/** 一张图 → `image_url` 部件（请求版本已由 images.ts 备好）。 */
/** One image → an `image_url` part (its request version prepared by images.ts). */
function imagePart(images: RequestImages, block: Extract<ContentBlock, { type: 'image' }>): unknown {
  const version = images.get(block.attachment.attachmentId)
  if (version === undefined) {
    throw new LlmError(
      `workbuddy: no prepared request image for attachment ${String(block.attachment.attachmentId)}`,
      'INVALID_REQUEST',
    )
  }
  return { type: 'image_url', image_url: { url: imageDataUrl(version) } }
}

/** 工具声明翻译。Tool-declaration translation. */
function translateTools(tools: readonly ToolSchema[]): unknown[] {
  return tools.map(tool => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }))
}

/** 拼接全部文本块（空内容回答空串）。Joins every text block (empty content answers an empty string). */
function joinText(content: readonly ContentBlock[]): string {
  return content
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text).join('')
}
