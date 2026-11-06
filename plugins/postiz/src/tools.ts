/**
 * 页面工具矩阵（§3.10.1）：postiz__<localName>。
 * 定义体保持纯：只面向 defineTool；依赖从装配期 bindings 注入。
 * 只读工具与写工具分两个文件（本文件读，tools-write.ts 写）。
 * The page tool matrix (`postiz__<localName>`). Definitions stay pure via
 * defineTool; dependencies bind at assembly. Read tools and write tools split
 * into two files (this one reads; tools-write.ts writes).
 * @module @veren/postiz/tools
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ChannelRegistry } from './channel/registry.ts'
import type { PublishingStorage } from './store/store.ts'
import { DATA_SCHEMA, OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue, type PromptSlot } from './tools-shared.ts'

/** 工具依赖的运行时绑定（装配期一次）/ the runtime bindings the tools depend on (bound once at assembly) */
export interface ReadToolBindings {
  readonly store: PublishingStorage
  readonly registry: ChannelRegistry
  /** 时隙建议（scheduling 绑定）/ the slot suggestion (scheduling's binding) */
  readonly suggestSlot: (integrationId: string | undefined, organizationId: string) => PromptSlot
}

/** 组行投影 / one row projection */
export function listRows(store: PublishingStorage, state?: string, groupId?: string): Array<Record<string, string>> {
  return store.posts()
    .filter((row) => row.deletedAt === undefined && row.parentPostId === undefined)
    .filter((row) => (state === undefined || row.state === state) && (groupId === undefined || row.groupId === groupId))
    .sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc))
    .map((row) => ({
      id: row.id, group: row.groupId, channel: row.providerIdentifier, state: row.state,
      publishAt: row.publishAtUtc, intervalInDays: String(row.intervalInDays ?? ''),
      releaseUrl: row.releaseUrl ?? '', error: row.error ?? '',
      content: row.content.slice(0, 60), created: row.createdAt, publishedAt: row.publishedAt ?? '',
    }))
}

/** 装配只读工具（本地名） / assembles the read tools (local names) */
export function createPostizReadTools(bindings: ReadToolBindings): Array<ReturnType<typeof defineTool>> {
  return [listPostsTool(bindings), listChannelsTool(bindings), suggestSlotTool(bindings), postDetailTool(bindings)]
}

/** list_posts / list_posts */
function listPostsTool(bindings: ReadToolBindings) {
  return defineTool({
    name: 'list_posts',
    description: 'Read post roots from the publishing store (filter by state or group). Publishes back compact rows: id/group/channel/state/publishAt/interval/releaseUrl/error/content preview/created/publishedAt. 支持中文对话；返回 JSON 行为英文键、内容为原文。',
    parameters: {
      state: { type: 'string' },
      groupId: { type: 'string' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 10_000,
    execute: async (args: unknown) => {
      const query = args as { readonly state?: string; readonly groupId?: string }
      return dataValue(canonicalRecord({ state: query.state ?? 'ALL', groupId: query.groupId ?? '', rows: listRows(bindings.store, query.state, query.groupId) }))
    },
  })
}

/** list_channels / list_channels */
function listChannelsTool(bindings: ReadToolBindings) {
  return defineTool({
    name: 'list_channels',
    description: 'List connected channels (id/provider/name/state/postingTimes) plus the available catalog identifiers. 用于提交前确认渠道与可用性（state=ACTIVE 才可投递）。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 10_000,
    execute: async () => {
      const rows = bindings.store.integrations().filter((row) => row.deletedAt === undefined)
      return dataValue(canonicalRecord({
        connected: rows.map((row) => ({ id: row.id, provider: row.providerIdentifier, name: row.name, state: row.state, postingTimes: row.postingTimes })),
        catalog: bindings.registry.catalog().map((descriptor) => ({ identifier: descriptor.identifier, name: descriptor.name })),
      }))
    },
  })
}

/** suggest_slot / suggest_slot */
function suggestSlotTool(bindings: ReadToolBindings) {
  return defineTool({
    name: 'suggest_slot',
    description: 'Suggest a publish slot (per the channel\'s postingTimes and current load). 返回 UTC 时刻与来源（configured/fallback）。',
    parameters: { integrationId: { type: 'string' } },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 10_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly integrationId?: string }
        return dataValue(canonicalRecord(await bindings.suggestSlot(input.integrationId, DEFAULT_ORG)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** post_detail / post_detail */
function postDetailTool(bindings: ReadToolBindings) {
  return defineTool({
    name: 'post_detail',
    description: 'Read one post\'s full row (content, media, failure reason and platform link). 根标识或组内行标识皆可。',
    parameters: { rootPostId: { type: 'string', required: true } },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 10_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly rootPostId: string }
        return dataValue(rowProject(bindings.store, input.rootPostId))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 详情投影 / one detail projection */
function rowProject(store: PublishingStorage, postId: string): Record<string, string> {
  const row = store.posts().find((row) => row.id === postId)
  if (row === undefined) throw new Error(`POST_NOT_FOUND: ${postId}`)
  return {
    id: row.id, group: row.groupId, channel: row.providerIdentifier, state: row.state,
    publishAt: row.publishAtUtc, content: row.content,
    releaseUrl: row.releaseUrl ?? '', releaseId: row.releaseId ?? '',
    error: row.error ?? '', workflowId: `post_${row.id}`,
    parentId: row.parentPostId ?? '', created: row.createdAt, publishedAt: row.publishedAt ?? '',
  }
}

/** 单组织部署的固定组织 id（多组织支持延后接线）/
 * the fixed organization id of the single-tenant deployment (multi-org support wires later) */
export const DEFAULT_ORG = 'main'

export { DATA_SCHEMA }
