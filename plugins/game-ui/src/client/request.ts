/**
 * The two wire primitives every game request shares: the refusal that keeps the
 * service's stable code, the typed fetch signature, and the idempotency-key mint.
 * They live apart from the client so the client stays a list of route methods.
 *
 * 游戏请求共用的两个线上原语：保留服务端稳定错误码的拒绝、类型化的 fetch 签名，以及幂等键生成。它们与客户端
 * 分离，使客户端只保留一组路由方法。
 *
 * @module @veren/game-ui/client/request
 */

/** One refusal carrying the service's stable code. 携带服务稳定码的拒绝。 */
export class GameApiError extends Error {
  /**
   * @param code - the stable refusal code from the server.
   * @param message - the displayable reason.
   * @param status - the HTTP status the server answered with.
   */
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message)
    this.name = 'GameApiError'
  }
}

/** The typed fetch the client binds. 客户端绑定的类型化 fetch。 */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>

/** Mint one request idempotency key. 生成一个请求幂等键。 */
export function newRequestId(): string {
  return globalThis.crypto.randomUUID()
}
