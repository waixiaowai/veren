/**
 * Small readers and writers shared by the economy HTTP handlers.
 *
 * Handlers stay short because the body is parsed once, here, into typed fields:
 * a field naming a wrong type is a client fault, and it must not become a
 * silently zeroed amount. Every refusal is a structured error translated into a
 * status and its stable code.
 *
 * 经济 HTTP 处理器共用的读写助手。
 *
 * 处理器之所以短，是因为请求体在这里一次性解析成有类型的字段：把字段读成错的类型是客户端错误，
 * 不能悄悄变成金额为零。每个拒绝都是结构化错误，翻译成状态码与稳定错误码。
 *
 * @module @veren/economy/http-helpers
 */

import { EconomyError } from '@veren/economy-domain'
import type { ApiResponse } from './http-router.ts'

/** A successful response. 一次成功响应。 */
export function ok(data: unknown): ApiResponse {
  return { status: 200, body: { ok: true, data } }
}

/**
 * Map a structured failure to a status and its stable code.
 * @param error - the thrown value.
 * @returns the response.
 */
export function fail(error: unknown): ApiResponse {
  if (error instanceof EconomyError) {
    const status = error.kind === 'forbidden' ? 403 : error.kind === 'notFound' ? 404
      : error.kind === 'stateConflict' || error.kind === 'holdConflict' ? 409 : 400
    return { status, body: { ok: false, code: error.code, message: error.message } }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { status: 500, body: { ok: false, code: 'ECON_INTERNAL', message } }
}

/**
 * Read one body string field.
 * @param body - the parsed body.
 * @param name - the field.
 * @returns the value, or an empty string.
 */
export function fieldOf(body: unknown, name: string): string {
  const value = recordOf(body)[name]
  return typeof value === 'string' ? value : ''
}

/**
 * Read one body number field.
 * @param body - the parsed body.
 * @param name - the field.
 * @returns the value, or zero when absent.
 */
export function numberFieldOf(body: unknown, name: string): number {
  const value = recordOf(body)[name]
  return typeof value === 'number' ? value : 0
}

/**
 * Read one body string-array field.
 * @param body - the parsed body.
 * @param name - the field.
 * @returns the array, empty when absent.
 */
export function listFieldOf(body: unknown, name: string): readonly string[] {
  const value = recordOf(body)[name]
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

/**
 * Read the whole body as a record.
 * @param body - the parsed body.
 * @returns the record, empty when the body is not an object.
 */
export function recordOf(body: unknown): Readonly<Record<string, unknown>> {
  return typeof body === 'object' && body !== null ? body as Readonly<Record<string, unknown>> : {}
}

/**
 * Read one string query value.
 * @param query - the query map.
 * @param name - the key.
 * @returns the value, or `undefined`.
 */
export function queryOf(query: Readonly<Record<string, string>>, name: string): string | undefined {
  const value = query[name]
  return value === undefined || value === '' ? undefined : value
}

/**
 * Read one optional number query value.
 * @param query - the query map.
 * @param name - the key.
 * @returns the number, or `undefined`.
 */
export function numberQueryOf(query: Readonly<Record<string, string>>, name: string): number | undefined {
  const value = queryOf(query, name)
  if (value === undefined) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}
