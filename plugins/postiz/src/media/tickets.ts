/**
 * 嵌入上传的临时票券（media.md §2 "嵌入上传"）：一次性、带有效期，只在内存里。
 * 进程重启即全部失效——这是刻意的：票券是短期授权，不该被持久化。
 * The embedded-upload tickets (media.md §2 "embedded upload"): one-time, with a
 * lifetime, kept in memory only. A restart invalidates them all — deliberately:
 * a ticket is short-lived authorization and must never be persisted.
 * @module @veren/postiz/media/tickets
 */
import { randomUUID } from 'node:crypto'

/** 一张票券 / one ticket */
export interface TicketRecord {
  readonly ticket: string
  readonly organizationId: string
  readonly purpose: 'library' | 'embed'
  readonly expiresAtMs: number
}

/** 票券服务 / the ticket service */
export interface TicketService {
  issue(input: { readonly organizationId: string, readonly purpose: 'library' | 'embed', readonly expiresInSeconds: number }): { readonly ticket: string, readonly expiresAtUtc: string }
  /** 消费一张票券：不存在/过期/跨组织/已用过一律拒绝 / consumes one: unknown, expired, cross-org or already used is refused */
  consume(ticket: string, organizationId: string): boolean
}

/** 缺省票券寿命（秒）/ the default ticket lifetime (seconds) */
export const DEFAULT_TICKET_SECONDS = 15 * 60

/**
 * 造一个票券服务（可注入时钟；测试可推进）。消费即删，所以重放无效。
 * Builds a ticket service (an injectable clock; tests advance it). Consuming
 * deletes, so a replay is refused.
 */
export function createTicketService(nowMs: () => number = () => Date.now()): TicketService {
  const open = new Map<string, TicketRecord>()
  return {
    issue: (input) => {
      const ticket = `tk-${randomUUID()}`
      const expiresAtMs = nowMs() + input.expiresInSeconds * 1000
      open.set(ticket, { ticket, organizationId: input.organizationId, purpose: input.purpose, expiresAtMs })
      return { ticket, expiresAtUtc: new Date(expiresAtMs).toISOString() }
    },
    consume: (ticket, organizationId) => {
      const record = open.get(ticket)
      if (record === undefined) return false
      open.delete(ticket)
      if (record.organizationId !== organizationId) return false
      return record.expiresAtMs > nowMs()
    },
  }
}
