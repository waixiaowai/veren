/**
 * 页面工具矩阵的公共面：规范值 schema、渲染与错误折叠（照 crawler 的判例）。
 * The page tool matrix's shared face: the canonical schemas, rendering and
 * error folding (the crawler's precedent).
 * @module @veren/postiz/tools-shared
 */

/** 错误规范值的 schema 面 / the error canonical value's schema face */
export const ERROR_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    kind: { type: 'string', required: true, const: 'error' },
    code: { type: 'string', required: true },
    message: { type: 'string', required: true },
  },
} as const

/** 数据规范值的 schema 面 / the data canonical value's schema face */
export const DATA_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    kind: { type: 'string', required: true, const: 'data' },
    /** JSON 值放 data；模型按内容自读 / the JSON value under data */
    data: { type: 'object', additionalProperties: true },
  },
} as const

/** canonical JSON 值（闭集递归，与 DSH JsonValue 的可赋值面一致）/
 * the canonical JSON value (closed recursive; keeps assignability to the DSH JsonValue face) */
export type CanonicalJson =
  | string | number | boolean | null
  | CanonicalJson[]
  | { [key: string]: CanonicalJson }

/** 输出 = oneOf[data, error] / the output = oneOf[data, error] */
export const OUTPUT_SCHEMA = { oneOf: [DATA_SCHEMA, ERROR_SCHEMA] } as const

/**
 * 时隙建议的规范值形状（suggest_slot 工具的绑定面）。
 * The slot suggestion's canonical shape (the suggest_slot tool's binding face).
 */
export type PromptSlot =
  | { readonly kind: 'data'; readonly data: { readonly publishAtUtc: string; readonly basis: 'configured' | 'fallback' } }
  | { readonly kind: 'error'; readonly code: string; readonly message: string }

/** 渲染规范值：数据 JSON 直出，错误带 code / renders a canonical value: data as JSON, errors with their code */
export function renderValue(_args: unknown, value: unknown): { type: 'text'; text: string }[] {
  const record = value as { kind?: string; data?: unknown; code?: string; message?: string }
  if (record.kind === 'error') {
    return [{ type: 'text', text: `失败（${record.code ?? 'unknown'}）：${record.message ?? ''}` }]
  }
  return [{ type: 'text', text: JSON.stringify(record.data ?? {}, null, 2) }]
}

/** 数据规范值 / a data canonical value */
export function dataValue(data: Record<string, CanonicalJson>): { kind: 'data'; data: Record<string, CanonicalJson> } {
  return { kind: 'data', data: { ...data } }
}

/** canonical 化任意投影（逐键走闭集转换；记录形态直接成字典）/
 * canonicalizes any projection (per-key through the closed conversion; a record shape lands as a record) */
export function canonicalOf(value: unknown): CanonicalJson {
  if (value === null) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) return value.map((entry) => canonicalOf(entry))
  if (typeof value === 'object') {
    const record: Record<string, CanonicalJson> = {}
    for (const [key, entry] of Object.entries(value as globalThis.Record<string, unknown>)) record[key] = canonicalOf(entry)
    return record
  }
  return String(value)
}

/** canonical 化一条记录（dataValue 的直配形状）/ canonicalizes one record (dataValue's direct-match shape) */
export function canonicalRecord(value: unknown): Record<string, CanonicalJson> {
  const canonical = canonicalOf(value)
  if (typeof canonical === 'object' && canonical !== null && !Array.isArray(canonical)) return canonical
  return { value: canonical as string | number | boolean | null }
}

/** 任意抛出值 → 错误规范值 / any thrown value → an error canonical value */
export function toErrorValue(error: unknown): { kind: 'error'; code: string; message: string } {
  const code = (error as { code?: unknown }).code
  return { kind: 'error', code: typeof code === 'string' ? code : 'POSTIZ_ERROR', message: error instanceof Error ? error.message : String(error) }
}
