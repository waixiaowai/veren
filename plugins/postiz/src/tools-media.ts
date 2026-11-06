/**
 * 媒体工具面（模型可调）：入库、列表、删除、票券。状态与原因如实返回。
 * The media tool face (model-callable): ingest, list, delete and the upload
 * ticket. Statuses and reasons answer honestly.
 * @module @veren/postiz/tools-media
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { MediaRow } from './store/rows.ts'
import { publicMediaOf } from './media/library.ts'
import type { MediaSource } from './media/library.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 媒体工具绑定 / the media tool bindings */
export interface MediaToolBindings {
  readonly organizationId: string
  readonly ingest: (input: { source: MediaSource, name: string, type: 'image' | 'video', fileSize?: number, alt?: string, fingerprint?: string }) => Promise<MediaRow>
  readonly list: () => MediaRow[]
  readonly status: (mediaId: string) => MediaRow | undefined
  readonly remove: (mediaId: string) => Promise<MediaRow>
  readonly issueTicket: (purpose: 'library' | 'embed') => { readonly ticket: string, readonly expiresAtUtc: string }
  readonly consumeTicket: (ticket: string) => boolean
}

/** 装配媒体工具 / assembles the media tools */
export function createPostizMediaTools(bindings: MediaToolBindings): Array<ReturnType<typeof defineTool>> {
  return [ingestMediaTool(bindings), listMediaTool(bindings), mediaStatusTool(bindings), deleteMediaTool(bindings), uploadTicketTool(bindings)]
}

/** ingest_media：登记并入库一个素材（返回状态；处理失败不阻塞登记）/ ingest_media: registers and stores one asset (processing failures never block the record) */
function ingestMediaTool(bindings: MediaToolBindings) {
  return defineTool({
    name: 'ingest_media',
    description: 'Register one media asset (image or video) for this organization and store it. The record lands first, so a processing failure only marks it error with the reason instead of losing it. 同一指纹（默认按名字）会复用已有素材；返回 status（processing/ready/error）与 processingError。',
    parameters: {
      name: { type: 'string', required: true, description: '素材名（也是默认去重指纹）' },
      type: { type: 'string', required: true, description: 'image 或 video' },
      source: { type: 'string', description: 'file / url / generated（缺省 file）' },
      fileSize: { type: 'number', description: '字节数（缺省 0）' },
      alt: { type: 'string', description: '替代文本（≤200 字）' },
      fingerprint: { type: 'string', description: '去重指纹（同一 URL 复用同一素材时传入）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly name: string, readonly type: 'image' | 'video', readonly source?: string, readonly fileSize?: number, readonly alt?: string, readonly fingerprint?: string }
        const row = await bindings.ingest({
          source: sourceOf(input.source),
          name: input.name,
          type: input.type,
          ...(input.fileSize === undefined ? {} : { fileSize: input.fileSize }),
          ...(input.alt === undefined ? {} : { alt: input.alt }),
          ...(input.fingerprint === undefined ? {} : { fingerprint: input.fingerprint }),
        })
        return dataValue(canonicalRecord(publicMediaOf(row)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 来源闭集 / the source closed set */
function sourceOf(value: string | undefined): MediaSource {
  return value === 'url' || value === 'generated' ? value : 'file'
}

/** list_media：列本组织素材（默认不含已删）/ list_media: lists the org's assets (deleted excluded by default) */
function listMediaTool(bindings: MediaToolBindings) {
  return defineTool({
    name: 'list_media',
    description: 'List this organization\'s media assets with status and size. 缺省不含已删除的素材；带 includeDeleted=true 才列出来（历史内容仍可能引用它们）。',
    parameters: {
      includeDeleted: { type: 'boolean', description: '是否包含已删除素材' },
      status: { type: 'string', description: '只列某一状态：processing|ready|error' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly includeDeleted?: boolean, readonly status?: string }
        const rows = bindings.list()
          .filter((row) => input.includeDeleted === true || row.deletedAt === undefined)
          .filter((row) => input.status === undefined || row.status === input.status)
          .map((row) => canonicalRecord(publicMediaOf(row)))
        return dataValue(canonicalRecord({ media: rows }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** media_status：查一个素材的状态 / media_status: reads one asset's status */
function mediaStatusTool(bindings: MediaToolBindings) {
  return defineTool({
    name: 'media_status',
    description: 'Read one media asset\'s status (processing / ready / error) and, when it failed, the reason. 处理中的素材可以存进草稿，但不能投递。',
    parameters: {
      mediaId: { type: 'string', required: true, description: '素材 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly mediaId: string }
        const row = bindings.status(input.mediaId)
        if (row === undefined) throw new Error('VALIDATION_FAILED: 找不到该媒体素材')
        return dataValue(canonicalRecord(publicMediaOf(row)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** delete_media：软删素材（平台侧内容不受影响）/ delete_media: soft-deletes one asset (platform content is unaffected) */
function deleteMediaTool(bindings: MediaToolBindings) {
  return defineTool({
    name: 'delete_media',
    description: 'Soft-delete one media asset. 已发布内容与平台侧副本不受影响（M4）；之后引用它的投递会被拒绝并说明原因。',
    parameters: {
      mediaId: { type: 'string', required: true, description: '素材 id' },
      confirm: { type: 'boolean', required: true, description: '确认删除（设计稿要求删除前确认）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly mediaId: string, readonly confirm: boolean }
        if (input.confirm !== true) throw new Error('VALIDATION_FAILED: 删除素材需要 confirm=true')
        return dataValue(canonicalRecord(publicMediaOf(await bindings.remove(input.mediaId))))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** upload_ticket：签发嵌入上传票券（一次性、短期）/ upload_ticket: issues an embedded-upload ticket (one-time, short-lived) */
function uploadTicketTool(bindings: MediaToolBindings) {
  return defineTool({
    name: 'upload_ticket',
    description: 'Issue a short-lived one-time ticket for an embedded upload (purpose library or embed). 票券只在内存里、重启即失效；消费一次即作废。',
    parameters: {
      purpose: { type: 'string', description: 'library 或 embed（缺省 embed）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly purpose?: string }
        const issued = bindings.issueTicket(input.purpose === 'library' ? 'library' : 'embed')
        return dataValue(canonicalRecord({ ticket: issued.ticket, expiresAtUtc: issued.expiresAtUtc }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
