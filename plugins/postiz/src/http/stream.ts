/**
 * 流式接口（assistant.md 规则 3）：`POST /postiz/api/assistant/generate` 以
 * Server-Sent Events 逐条返回事件，任何失败都以 `error` 事件收尾并关闭流——
 * 绝不留下一个悬着的连接。
 * The streaming endpoint (assistant.md rule 3): `POST /postiz/api/assistant/generate`
 * answers events one by one as Server-Sent Events, and any failure closes the
 * stream as an `error` event — a hanging connection is never left behind.
 * @module @veren/postiz/http/stream
 */
import type { ServerResponse } from 'node:http'
import type { GenerationEvent } from '../assistant/generate.ts'
import type { GenerationRequest } from '../assistant/model.ts'

/** 请求体给出的生成提案（组织由服务侧补上，body 里不接受伪造）/ the generation proposal from the body (the organization is filled server-side; a forged one is not accepted) */
export type GenerationProposal = Omit<GenerationRequest, 'organizationId'>

/** 流式接口的子路径 / the stream endpoint's sub-path */
export const STREAM_SUBPATH = '/assistant/generate'

/** 把请求体读成生成提案（缺字段直接给默认值，非法 variants 夹到 1..10）/ reads the body into a generation proposal (defaults for the missing fields, variants clamped to 1..10) */
export function parseGenerationRequest(body: unknown): GenerationProposal {
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const variants = typeof input['variants'] === 'number' ? Math.min(10, Math.max(1, Math.trunc(input['variants']))) : 3
  const channels = Array.isArray(input['channelIdentifiers'])
    ? input['channelIdentifiers'].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    : []
  const tone = input['tone']
  return {
    channelIdentifiers: channels,
    topic: String(input['topic'] ?? ''),
    locale: String(input['locale'] ?? 'zh-CN'),
    variants,
    ...(tone === 'neutral' || tone === 'promotional' || tone === 'technical' ? { tone } : {}),
  }
}

/** 一条事件 → 一行 SSE 数据 / one event → one SSE data line */
export function sseLineOf(event: GenerationEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`
}

/**
 * 把事件流写成 SSE：先写响应头，然后逐条 flush；结束后显式 end。
 * Writes the event stream as SSE: headers first, then one flushed line per event,
 * with an explicit end.
 */
export async function streamGeneration(
  response: ServerResponse,
  events: AsyncIterable<GenerationEvent>,
): Promise<void> {
  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })
  try {
    for await (const event of events) response.write(sseLineOf(event))
  } catch (error: unknown) {
    response.write(sseLineOf({ type: 'error', message: error instanceof Error ? error.message : String(error) }))
  } finally {
    response.end()
  }
}
