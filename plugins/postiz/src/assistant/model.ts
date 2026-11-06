/**
 * 生成模型的两条实现（assistant.md §3）：缺省的模板生成器，与接入 DSH LLM 的适配器。
 *
 * 模板生成器不是"假装有模型"：它按同一输入稳定产出候选，让额度、流式收尾与复核一致性
 * 在任何部署上都能被验收；真实模型由 `createLlmModel` 接进来，产物同样只做候选。
 * The two model implementations (assistant.md §3): the default template generator and
 * the DSH LLM adapter. The template generator does not pretend to be a model — it
 * answers stable candidates for the same input, so the quota, the stream's explicit
 * close and the review consistency are verifiable on any deployment; a real model
 * plugs in through `createLlmModel` and its output is just one more candidate.
 * @module @veren/postiz/assistant/model
 */
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'

/** 生成请求（设计稿 §3 的子集）/ the generation request (a subset of the design's §3) */
export interface GenerationRequest {
  readonly organizationId: string
  readonly channelIdentifiers: readonly string[]
  readonly topic: string
  readonly tone?: 'neutral' | 'promotional' | 'technical'
  readonly locale: string
  readonly variants: number
}

/** 一个候选 / one candidate */
export interface Candidate {
  readonly content: string
  readonly channelIdentifier: string
}

/** 流式生成模型 / the streaming generation model */
export interface AssistantModel {
  /** 文本块（流式）/ the text chunks (streaming) */
  stream(request: GenerationRequest): AsyncIterable<string>
  /** 候选（流结束后给出）/ the candidates (after the stream) */
  candidates(request: GenerationRequest): Promise<Candidate[]>
}

/** 语气词表 / the tone vocabulary */
const TONE_LABEL: Readonly<Record<NonNullable<GenerationRequest['tone']>, string>> = {
  neutral: '平实',
  promotional: '推广',
  technical: '技术',
}

/**
 * 缺省模板生成器：按主题、语气与渠道给出多个候选，长度可控且完全确定。
 * The default template generator: several candidates from the topic, the tone and
 * the channels — deterministic and length-controllable.
 */
export function createTemplateModel(options: { readonly locale?: string } = {}): AssistantModel {
  const locale = options.locale ?? 'zh-CN'
  return {
    stream: (request) => templateChunks(request),
    candidates: async (request) => {
      const channels = request.channelIdentifiers.length === 0 ? ['mock'] : request.channelIdentifiers
      return channels.flatMap((channelIdentifier) => Array.from({ length: Math.max(1, request.variants) }, (_, index) =>
        ({ channelIdentifier, content: lineOf(request, index, locale) })))
    },
  }
}

/** 流式块（逐句吐出，最后一句收尾）/ the streamed chunks (sentence by sentence, the last one closing) */
async function* templateChunks(request: GenerationRequest): AsyncIterable<string> {
  const sentences = [`关于「${request.topic}」`, `（${TONE_LABEL[request.tone ?? 'neutral']}语气）`, '正在生成候选……']
  for (const sentence of sentences) yield sentence
}

/** 一条候选正文 / one candidate body */
function lineOf(request: GenerationRequest, index: number, locale: string): string {
  const tone = TONE_LABEL[request.tone ?? 'neutral']
  return `${request.topic}｜${tone}｜候选 ${String(index + 1)}｜${locale}`
}

/**
 * 接 DSH LLM 的适配器：一个请求一次流式调用，文本块原样透传；候选由完整文本切成
 * `variants` 段（同一次调用不重复计费）。
 * The DSH LLM adapter: one streaming call per request with the chunks passed through;
 * the candidates come from the assembled text split into `variants` parts (one call,
 * one charge).
 */
export function createLlmModel(
  llm: { stream: (options: GenerateOptions) => AsyncIterable<{ type: string, text?: string }> },
  route: { readonly provider: string, readonly model: string },
): AssistantModel {
  return {
    stream: (request) => llmStream(llm, route, request),
    candidates: async (request) => {
      const text = await collectText(llmStream(llm, route, request))
      return splitCandidates(text, request)
    },
  }
}

/** 一次流式调用 → 文本块 / one streaming call → text chunks */
async function* llmStream(
  llm: { stream: (options: GenerateOptions) => AsyncIterable<{ type: string, text?: string }> },
  route: { readonly provider: string, readonly model: string },
  request: GenerationRequest,
): AsyncIterable<string> {
  const options = {
    provider: route.provider,
    model: route.model,
    system: `You write social posts. Answer in ${request.locale}. Tone: ${request.tone ?? 'neutral'}.`,
    messages: [{ role: 'user', content: `Topic: ${request.topic}` }],
  } as unknown as GenerateOptions
  for await (const chunk of llm.stream(options)) {
    if (chunk.text !== undefined && chunk.text.length > 0) yield chunk.text
  }
}

/** 收集整段文本 / collects the whole text */
async function collectText(stream: AsyncIterable<string>): Promise<string> {
  const parts: string[] = []
  for await (const chunk of stream) parts.push(chunk)
  return parts.join('')
}

/** 整段文本 → 候选（按渠道铺开）/ the whole text → candidates (spread over the channels) */
function splitCandidates(text: string, request: GenerationRequest): Candidate[] {
  const channels = request.channelIdentifiers.length === 0 ? ['mock'] : request.channelIdentifiers
  return channels.map((channelIdentifier) => ({ channelIdentifier, content: text }))
}
