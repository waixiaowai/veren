/**
 * The transport every game route method shares: one JSON envelope read, the
 * `x-game-session` header, and the private read / write shorthands. It carries no
 * route knowledge, so the route client stays a readable list of methods.
 *
 * 游戏路由方法共用的传输层：一次 JSON 信封读取、`x-game-session` 头，以及私有读取/写入的简写。它不携带任何
 * 路由知识，因此路由客户端仍然只是一份可读的方法清单。
 *
 * @module @veren/game-ui/client/transport
 */

import { GameApiError, type FetchLike } from './request.ts'

/** One response envelope. 一个响应信封。 */
interface Envelope<T> {
  readonly ok?: boolean
  readonly data?: T
  readonly code?: string
  readonly message?: string
  readonly details?: Readonly<Record<string, string>>
}

/**
 * Read the response envelope, turning a non-JSON answer into a refusal instead of
 * letting a parse error escape as an anonymous crash.
 *
 * 读取响应信封；非 JSON 答复转成拒绝，而不是让解析错误以匿名崩溃逃逸。
 * @param response - the server answer.
 * @returns the envelope, or a synthetic refusal for an unreadable body.
 */
async function envelopeOf<T>(response: Response): Promise<Envelope<T>> {
  try {
    return await response.json() as Envelope<T>
  } catch {
    // 非 JSON 只可能来自代理或网关，服务端自己的拒绝永远是 JSON。
    // A non-JSON body can only come from a proxy or gateway; the service's own refusals are JSON.
    return { ok: false, code: 'GAME_BAD_RESPONSE', message: `non-JSON response (${String(response.status)})` }
  }
}

/** The prefix the character service mounts. 角色服务挂载的前缀。 */
export const CHARACTER_PREFIX = '/game/character/api'

/** The prefix the runner service mounts. 运行器服务挂载的前缀。 */
export const RUNNER_PREFIX = '/game/api'

/** One session-bound transport over the game routes. 一个绑定会话的游戏路由传输层。 */
export abstract class GameTransport {
  /**
   * @param sessionId - the host session id the framework bound to this panel.
   * @param fetchImpl - the fetch implementation, defaulting to the browser's own.
   */
  constructor(
    protected readonly sessionId: string,
    private readonly fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init),
  ) {}

  /**
   * Send one request and unwrap its envelope.
   * @param method - the HTTP method.
   * @param path - the mount-absolute path.
   * @param body - the JSON body, for POST.
   * @returns the envelope's data.
   * @throws GameApiError carrying the server's code for every refusal.
   */
  protected async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const response = await this.fetchImpl(path, {
      method,
      headers: {
        'x-game-session': this.sessionId,
        ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
    })
    const envelope = await envelopeOf<T>(response)
    if (envelope.ok !== true) {
      throw new GameApiError(
        envelope.code ?? 'GAME_INTERNAL', envelope.message ?? `HTTP ${String(response.status)}`, response.status,
      )
    }
    return envelope.data as T
  }

  /** Read one private resource. 读取一个私有资源。 */
  protected async read<T>(path: string): Promise<T> {
    return await this.request<T>('GET', path)
  }

  /** Write one private command. 执行一条私有写命令。 */
  protected async write<T>(path: string, body: unknown = {}): Promise<T> {
    return await this.request<T>('POST', path, body)
  }

  /** The path of one character resource. 一个角色资源的路径。 */
  protected characterPath(personId: string, suffix = ''): string {
    return `${CHARACTER_PREFIX}/characters/${encodeURIComponent(personId)}${suffix}`
  }
}
