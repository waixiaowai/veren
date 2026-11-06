/**
 * 组织接口密钥（api.md §1–§2）：`pos_` 前缀的明文只在创建时返回一次，库里只存 SHA-256。
 * Organization API keys (api.md §1–§2): the `pos_`-prefixed plaintext is returned
 * once at creation; the store only ever holds its SHA-256.
 * @module @veren/postiz/api/keys
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { PublishingStorage } from '../store/store.ts'
import type { ApiKeyRow } from '../store/rows.ts'

/** 密钥前缀（设计稿约定）/ the key prefix (the design's convention) */
export const API_KEY_PREFIX = 'pos_'
/** 每个组织每分钟的默认调用上限 / the default per-minute call cap per organization */
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 90

/** 一把新钥匙（明文只在这里出现一次）/ a fresh key (the plaintext appears here, once) */
export interface MintedApiKey {
  readonly row: ApiKeyRow
  readonly plaintext: string
}

/** 密钥写入依赖 / the key write faces */
export interface ApiKeyFaces {
  readonly store: PublishingStorage
  readonly nowUtc: () => string
  readonly newId: () => string
  /** 明文生成（测试可注入）/ plaintext generation (tests inject it) */
  readonly newSecret?: () => string
}

/** 新建一把接口密钥 / mints one API key */
export async function mintApiKey(
  faces: ApiKeyFaces,
  input: { readonly organizationId: string, readonly label: string, readonly limitPerMinute?: number },
): Promise<MintedApiKey> {
  const plaintext = (faces.newSecret ?? defaultSecret)()
  const row: ApiKeyRow = {
    id: faces.newId(),
    organizationId: input.organizationId,
    hint: `${plaintext.slice(0, 8)}…`,
    keyHash: hashOf(plaintext),
    label: input.label.slice(0, 80),
    limitPerMinute: input.limitPerMinute ?? DEFAULT_RATE_LIMIT_PER_MINUTE,
    enabled: true,
    createdAt: faces.nowUtc(),
  }
  await faces.store.putApiKey(row)
  return { row, plaintext }
}

/** 默认明文：`pos_` + 32 字节随机 / the default plaintext: `pos_` plus 32 random bytes */
function defaultSecret(): string {
  return `${API_KEY_PREFIX}${randomBytes(32).toString('hex')}`
}

/** 默认 id 生成 / the default id generator */
export function newKeyId(): string {
  return `ak-${randomUUID()}`
}

/** 明文哈希（库里只存它）/ the plaintext's hash (the only thing the store keeps) */
export function hashOf(plaintext: string): string {
  return createHash('sha256').update(plaintext, 'utf8').digest('hex')
}

/** 认证结果：认出钥匙，或一个稳定原因 / the authentication result: a recognized key, or a stable reason */
export type ApiAuth =
  | { readonly ok: true, readonly row: ApiKeyRow }
  | { readonly ok: false, readonly code: 'API_KEY_MISSING' | 'API_KEY_INVALID' | 'API_KEY_REVOKED' }

/**
 * 从 `Authorization` 头认证一把钥匙。明文不存库：按哈希找行。
 * Authenticates one key from the `Authorization` header. No plaintext is stored:
 * the row is found by its hash.
 */
export function authenticate(store: PublishingStorage, authorization: string | undefined): ApiAuth {
  if (authorization === undefined || authorization.trim() === '') return { ok: false, code: 'API_KEY_MISSING' }
  const plaintext = bearerOf(authorization)
  if (!plaintext.startsWith(API_KEY_PREFIX)) return { ok: false, code: 'API_KEY_INVALID' }
  const row = store.apiKeys().find((entry) => entry.keyHash === hashOf(plaintext))
  if (row === undefined) return { ok: false, code: 'API_KEY_INVALID' }
  if (!row.enabled || row.revokedAt !== undefined) return { ok: false, code: 'API_KEY_REVOKED' }
  return { ok: true, row }
}

/** `Bearer x` 或裸值都接受 / accepts `Bearer x` or the bare value */
function bearerOf(authorization: string): string {
  const trimmed = authorization.trim()
  return trimmed.toLowerCase().startsWith('bearer ') ? trimmed.slice(7).trim() : trimmed
}

/** 记一次使用（供排查"哪把钥匙在被调"）/ records one use (for "which key is being called") */
export async function touchApiKey(store: PublishingStorage, row: ApiKeyRow, nowUtc: string): Promise<void> {
  await store.putApiKey({ ...row, lastUsedAt: nowUtc })
}

/** 注销一把钥匙（保留行以留痕）/ revokes one key (the row stays as evidence) */
export async function revokeApiKey(store: PublishingStorage, row: ApiKeyRow, nowUtc: string): Promise<ApiKeyRow> {
  const next: ApiKeyRow = { ...row, enabled: false, revokedAt: nowUtc }
  await store.putApiKey(next)
  return next
}

/** 密钥的对外投影（永不回显哈希或明文）/ the key's outward projection (never echoes the hash or the plaintext) */
export function publicApiKeyOf(row: ApiKeyRow): Record<string, string | number | boolean> {
  return {
    id: row.id,
    hint: row.hint,
    label: row.label,
    limitPerMinute: row.limitPerMinute,
    enabled: row.enabled,
    createdAt: row.createdAt,
    ...(row.lastUsedAt === undefined ? {} : { lastUsedAt: row.lastUsedAt }),
    ...(row.revokedAt === undefined ? {} : { revokedAt: row.revokedAt }),
  }
}
