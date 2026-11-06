/**
 * 接口密钥工具面（模型可调）：签发、列出、注销。明文只在签发那一次出现，之后只回显提示。
 * The API-key tool face (model-callable): mint, list and revoke. The plaintext
 * appears only in the mint's answer; afterwards only the hint is echoed.
 * @module @veren/postiz/tools-api
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ApiKeyRow } from './store/rows.ts'
import { publicApiKeyOf } from './api/keys.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 接口密钥工具绑定 / the API-key tool bindings */
export interface ApiKeyToolBindings {
  readonly organizationId: string
  readonly mint: (label: string, limitPerMinute?: number) => Promise<{ row: ApiKeyRow, plaintext: string }>
  readonly list: () => ApiKeyRow[]
  readonly revoke: (keyId: string) => Promise<ApiKeyRow>
}

/** 装配接口密钥工具 / assembles the API-key tools */
export function createPostizApiKeyTools(bindings: ApiKeyToolBindings): Array<ReturnType<typeof defineTool>> {
  return [mintApiKeyTool(bindings), listApiKeysTool(bindings), revokeApiKeyTool(bindings)]
}

/** create_api_key：签发一把钥匙（明文只出现这一次）/ create_api_key: mints one key (the plaintext appears once) */
function mintApiKeyTool(bindings: ApiKeyToolBindings) {
  return defineTool({
    name: 'create_api_key',
    description: 'Mint an organization API key for the public interface (/postiz/api/public/v1). The plaintext is returned exactly once — store it now; the store keeps only its hash. 公开接口用 Authorization: Bearer pos_… 调用，按密钥每分钟限流，超限返回 429 与 Retry-After。',
    parameters: {
      label: { type: 'string', required: true, description: '这把钥匙的用途标签（如 "CI 发布"）' },
      limitPerMinute: { type: 'number', description: '每分钟调用上限（缺省 90）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly label: string, readonly limitPerMinute?: number }
        const minted = await bindings.mint(input.label, input.limitPerMinute)
        return dataValue(canonicalRecord({ ...publicApiKeyOf(minted.row), plaintext: minted.plaintext }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** list_api_keys：列本组织钥匙（只有提示，没有明文与哈希）/ list_api_keys: lists the org's keys (hints only, no plaintext, no hash) */
function listApiKeysTool(bindings: ApiKeyToolBindings) {
  return defineTool({
    name: 'list_api_keys',
    description: 'List this organization\'s API keys with their hint, label, per-minute limit, enabled state and last use. 返回值不含明文与哈希；已注销的行保留作留痕。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async () => {
      try {
        const rows = bindings.list().filter((row) => row.organizationId === bindings.organizationId).map((row) => canonicalRecord(publicApiKeyOf(row)))
        return dataValue(canonicalRecord({ keys: rows }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** revoke_api_key：注销一把钥匙（拦下后续调用）/ revoke_api_key: revokes one key (later calls are refused) */
function revokeApiKeyTool(bindings: ApiKeyToolBindings) {
  return defineTool({
    name: 'revoke_api_key',
    description: 'Revoke one API key of this organization: later calls authenticate as API_KEY_REVOKED. 行保留在库里（含注销时刻），便于排查是哪把钥匙被换掉。',
    parameters: {
      keyId: { type: 'string', required: true, description: 'list_api_keys 给出的钥匙 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly keyId: string }
        const row = bindings.list().find((entry) => entry.id === input.keyId && entry.organizationId === bindings.organizationId)
        if (row === undefined) throw new Error('VALIDATION_FAILED: 找不到该接口密钥')
        const revoked = await bindings.revoke(input.keyId)
        return dataValue(canonicalRecord(publicApiKeyOf(revoked)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
