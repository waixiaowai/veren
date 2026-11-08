/**
 * The service's attachment side: uploading bytes and handing out download grants.
 *
 * `@veren/forum-media` owns every rule — which extensions are allowed, how large a file may be,
 * what a download costs, who may change the price. This module binds those rules to a storage
 * driver and the site's ledger, and shapes the HTTP answers.
 *
 * 服务的附件侧：上传字节并发放下载许可。
 *
 * `@veren/forum-media` 拥有全部规则——允许哪些扩展名、文件可以多大、下载要多少积分、谁能改价格。本模块把那些规则绑到
 * 一个存储驱动与站点账本上，并塑造 HTTP 答复。
 *
 * @module @veren/forum/service-attachment
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import {
  downloadAttachment, uploadAttachment, updateDownloadScore, type StorageDriver,
} from '@veren/forum-media'
import { domainError, type AttachmentId } from '@veren/forum-domain'
import { resolve } from 'node:path'
import { attachmentStore } from './attachment-store-seam.ts'
import { createLocalDriver } from './local-driver.ts'

/**
 * The upload root: beside the site database, so one directory holds one site's state.
 * @returns the absolute directory uploads live under.
 */
function uploadRoot(): string {
  return resolve(process.cwd(), 'forum-uploads')
}

/**
 * Read one request body as a plain record.
 * @param body - the parsed body.
 * @returns the record.
 */
function fieldsOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}

/**
 * Upload one attachment from a request body.
 *
 * 字节以 base64 编码放在请求体里而不是 multipart 流：HTTP 挂载点只读 JSON 请求体。
 * The bytes arrive base64-encoded rather than as multipart: the mount reads JSON only.
 * @param source - the open data source.
 * @param config - the configuration service.
 * @param driver - where the bytes go.
 * @param principal - who uploads.
 * @param body - the request body.
 * @returns the stored attachment.
 */
export async function uploadAttachmentOver(
  source: DataSource | undefined,
  config: ConfigService,
  driver: StorageDriver,
  principal: Principal | null,
  body: unknown,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const fields = fieldsOf(body)
  const text = (key: string): string => (typeof fields[key] === 'string' ? fields[key] as string : '')
  const encoded = text('content')
  if (encoded === '') throw domainError('缺少文件内容', { field: 'content' })
  return await uploadAttachment(
    { config, driver, attachments: attachmentStore(() => source) } as never,
    {
      memberId: principal.authorId,
      fileName: text('fileName'),
      id: `att-${Math.random().toString(36).slice(2, 12)}`,
      bytes: Buffer.from(encoded, 'base64'),
      contentType: text('contentType') || 'application/octet-stream',
      ...fields.downloadScore === undefined ? {} : { downloadScore: Number(fields.downloadScore) },
    },
  )
}

/**
 * Hand out a download grant for one attachment.
 * @param source - the open data source.
 * @param principal - who downloads.
 * @param id - the attachment id.
 * @returns the grant.
 */
export async function downloadAttachmentOver(
  source: DataSource | undefined,
  principal: Principal | null,
  id: string,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  return await downloadAttachment(
    { store: attachmentStore(() => source), now: () => Number(Date.now()) } as never,
    { memberId: principal.authorId, attachmentId: id as AttachmentId },
  )
}

/**
 * Change one attachment's download price, which only its uploader may do.
 * @param source - the open data source.
 * @param principal - who acts.
 * @param body - the attachment id and the new price.
 * @returns nothing.
 */
export async function setDownloadScoreOver(
  source: DataSource | undefined,
  principal: Principal | null,
  body: unknown,
): Promise<unknown> {
  if (principal === null) throw domainError('请先登录')
  const fields = fieldsOf(body)
  await updateDownloadScore(
    { store: attachmentStore(() => source), now: () => Number(Date.now()) } as never,
    {
      memberId: principal.authorId,
      attachmentId: String(fields.attachmentId ?? '') as AttachmentId,
      downloadScore: Number(fields.downloadScore ?? 0),
    },
  )
  return { updated: true }
}

/**
 * The local driver every upload uses today.
 * @returns the driver.
 */
export function localDriver(): StorageDriver {
  return createLocalDriver(uploadRoot())
}

/**
 * The attachment route table rows, exported so `routes.ts` stays about community and console.
 */
export const ATTACHMENT_ROUTE_ROWS: readonly { readonly key: string, readonly method: "GET" | "POST", readonly pattern: string, readonly public: boolean }[] = [
  { key: 'attachment.upload', method: 'POST', pattern: '/api/attachment/upload', public: false },
  { key: 'attachment.download', method: 'GET', pattern: '/api/attachment/download/:id', public: false },
  { key: 'attachment.setScore', method: 'POST', pattern: '/api/attachment/update_download_score', public: false },
]

/**
 * The attachment route handlers, keyed as the route table keys them.
 * 附件的路由处理器，按路由表的键命名。
 */
export const ATTACHMENT_HANDLERS: Readonly<Record<string, (
  input: { readonly principal: never, readonly request: { readonly body: unknown }, readonly params: Readonly<Record<string, string>> },
  service: { attachments: (action: "upload" | "download" | "score", principal: never, body: unknown, id?: string) => Promise<unknown> },
) => Promise<unknown>>> = {
  "attachment.upload": async (input, service) => await service.attachments("upload", input.principal, input.request.body),
  "attachment.download": async (input, service) => await service.attachments("download", input.principal, input.request.body, input.params.id),
  "attachment.setScore": async (input, service) => await service.attachments("score", input.principal, input.request.body),
}
