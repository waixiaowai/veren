/**
 * 网关的 Web 挂载：`/postiz/api` 前缀路由（forum 判例）。
 * 用 `ctx.inject(['webServer'], cb)` 而不是启动期一次性探测——服务到达时才挂，
 * 时序不定也不会静默不生效。
 * The gateway's Web mounting: the `/postiz/api` prefix route (the forum
 * precedent). It binds through `ctx.inject(['webServer'], cb)` rather than a
 * one-shot startup probe — the route mounts when the service arrives, so a
 * different activation order can never silently drop it.
 * @module @veren/postiz/http/mount
 */
import type { Context } from '@deepseek-ai/cordis'
// 类型-only：拉取 ctx.webServer 的 declaration merge / type-only: pulls in ctx.webServer's declaration merge
import type {} from '@deepseek-ai/dsh-host-webserver'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleGateway, type GatewayFaces } from './routes.ts'
import { handlePublic, type PublicFaces } from '../api/public.ts'
import type { GenerationEvent } from '../assistant/generate.ts'
import { parseGenerationRequest, STREAM_SUBPATH, streamGeneration, type GenerationProposal } from './stream.ts'

/** 网关注册前缀 / the gateway's registered prefix */
export const GATEWAY_PREFIX = '/postiz/api'
/** 公开接口在网关前缀下的子路径 / the public interface's sub-path under the gateway prefix */
export const PUBLIC_SUBPATH = '/public/v1'

/** 请求体读取上限（界面请求都是小 JSON）/ the request body's read cap (the UI speaks small JSON) */
const MAX_BODY_BYTES = 64 * 1024

/**
 * 挂载网关：只在 webServer 到达后注册（fiber effect 收线，卸载自动摘除）。
 * Mounts the gateway: registration happens once webServer arrives (a fiber
 * effect owns it, so unload removes it automatically).
 */
export function mountGateway(
  ctx: Context,
  faces: GatewayFaces,
  publicFaces?: PublicFaces,
  streamGenerate?: (request: GenerationProposal) => AsyncIterable<GenerationEvent>,
): void {
  ctx.inject(['webServer'], (web: Context) => {
    web.effect(() => {
      const dispose = web.webServer.register({
        kind: 'prefix',
        path: GATEWAY_PREFIX,
        handler: async (request: IncomingMessage, response: ServerResponse) => {
          await serveGateway(faces, request, response, GATEWAY_PREFIX, publicFaces, streamGenerate)
        },
      })
      return () => { dispose() }
    }, 'postiz:gateway')
  })
}

/**
 * 处理一次网关请求：读体 → 分发 → 写信封（含 CORS 不需要，同源页面访问）。
 * Serves one gateway request: read the body → dispatch → write the envelope
 * (no CORS needed; the page is same-origin).
 */
export async function serveGateway(
  faces: GatewayFaces,
  request: IncomingMessage,
  response: ServerResponse,
  prefix: string,
  publicFaces?: PublicFaces,
  streamGenerate?: (request: GenerationProposal) => AsyncIterable<GenerationEvent>,
): Promise<void> {
  const method = request.method === 'POST' ? 'POST' : 'GET'
  const body = method === 'POST' ? await readJsonBody(request) : undefined
  const path = relativePath(request.url ?? '/', prefix)
  const query = queryOf(request.url ?? '/')
  /** 流式生成：先于普通网关分支（它自己写响应头与 body）/ streaming generation: before the plain gateway branch (it writes its own headers and body) */
  if (streamGenerate !== undefined && path === STREAM_SUBPATH && method === 'POST') {
    await streamGeneration(response, streamGenerate(parseGenerationRequest(body)))
    return
  }
  if (publicFaces !== undefined && path.startsWith(PUBLIC_SUBPATH)) {
    const result = await handlePublic(publicFaces, {
      method,
      path: path.slice(PUBLIC_SUBPATH.length) || '/',
      authorization: headerOf(request, 'authorization'),
      ...(body === undefined ? {} : { body }),
    })
    write(response, result.status, result.body, result.headers)
    return
  }
  const result = await handleGateway(faces, { method, path, query, ...(body === undefined ? {} : { body }) })
  write(response, result.status, result.body)
}

/** 写一次 JSON 应答（可选头，429 的 Retry-After 走这里）/ writes one JSON answer (optional headers; the 429 Retry-After rides here) */
function write(response: ServerResponse, status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers })
  response.end(JSON.stringify(body))
}

/** 取一个请求头（缺失/数组都归一成单值）/ takes one request header (a missing or array value normalizes to one string) */
function headerOf(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name]
  if (value === undefined) return undefined
  return Array.isArray(value) ? value[0] : value
}

/** 请求 url → 相对前缀的路径 / the request url → the path relative to the prefix */
function relativePath(url: string, prefix: string): string {
  const pathname = url.split('?')[0] ?? '/'
  const rest = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname
  return rest.length === 0 ? '/' : rest
}

/** 查询串 → 键值表（重复键取第一个）/ the query string → a key/value map (a repeated key keeps the first) */
function queryOf(url: string): Record<string, string> {
  const raw = url.split('?')[1] ?? ''
  const out: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(raw)) {
    if (out[key] === undefined) out[key] = value
  }
  return out
}

/** 读 JSON 体（超限即拒绝，不把整包读进内存）/ reads the JSON body (an oversized body is refused, never fully buffered) */
function readJsonBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE: 请求体超出 64KB 上限'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (chunks.length === 0) { resolve(undefined); return }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown)
      } catch {
        reject(new Error('INVALID_JSON: 请求体不是合法 JSON'))
      }
    })
    request.on('error', reject)
  })
}
