/**
 * Upload policy: the default-deny rules that stand between a member and the
 * storage driver.
 *
 * media.md key decision 3 is short and absolute — 扩展名白名单由配置给出，默认拒绝未知
 * 类型 — because an upload endpoint that accepts "anything" is an executable-file
 * distribution channel. The image check is separate and stricter: bytes are
 * sniffed rather than trusted, since a client can name a `.png` whatever it likes.
 *
 * 上传策略：挡在成员与存储驱动之间的默认拒绝规则。
 *
 * media.md 关键决策 3 简短而绝对——扩展名白名单由配置给出，默认拒绝未知类型——因为接受「任何东西」的上传端点
 * 就是一条可执行文件分发渠道。图片检查是另一条且更严格：嗅探字节而不是相信声明，因为客户端可以把任意文件命名成
 * `.png`。
 *
 * @module @veren/forum-media/policy
 */

import { domainError } from '@veren/forum-domain'

/** A sniffed image type and the magic bytes that identify it. 嗅探出的图片类型及其识别魔数。 */
interface ImageSignature {
  readonly type: string
  readonly bytes: readonly number[]
  /** Offset at which the signature starts. 签名起始偏移。 */
  readonly offset: number
}

/**
 * The image signatures the site recognises.
 *
 * Deliberately a short list: a format nobody listed is treated as "not an image",
 * which is the safe answer for an endpoint that returns a public URL.
 * 站点识别的图片签名。刻意短：没列出的格式一律视为「不是图片」，这对一个返回公开地址的端点来说是安全的答案。
 */
const IMAGE_SIGNATURES: readonly ImageSignature[] = [
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], offset: 0 },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff], offset: 0 },
  { type: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38], offset: 0 },
  { type: 'image/webp', bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
]

/** Longest accepted file name. 文件名最大长度。 */
export const FILE_NAME_MAX_CHARS = 255

/**
 * Sniff an image type from the first bytes of a payload.
 *
 * Returns `undefined` for anything not on the list, which the caller must treat
 * as "refuse", never as "store as a generic file".
 * 从前几个字节嗅探图片类型。对未列出的格式返回 `undefined`，调用方必须视为「拒绝」，绝不视为「存成通用文件」。
 * @param bytes - the payload's leading bytes.
 * @returns the image media type, or `undefined`.
 */
export function sniffImageType(bytes: Uint8Array): string | undefined {
  for (const signature of IMAGE_SIGNATURES) {
    if (bytes.length < signature.offset + signature.bytes.length) continue
    const matches = signature.bytes.every((expected, index) => bytes[signature.offset + index] === expected)
    if (matches) return signature.type
  }
  return undefined
}

/**
 * Extract the lower-cased extension of a file name, without the dot.
 * @param fileName - the member-supplied name.
 * @returns the extension, or `''` when there is none.
 */
export function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf('.')
  if (index <= 0 || index === fileName.length - 1) return ''
  return fileName.slice(index + 1).toLowerCase()
}

/**
 * Refuse an attachment whose extension is not on the configured whitelist.
 *
 * An empty whitelist refuses everything rather than allowing everything: the
 * design's default is deny, and a site that disabled attachments entirely should
 * not silently accept them because the list happens to be empty.
 * 拒绝扩展名不在配置白名单内的附件。空白名单拒绝一切而不是允许一切：设计的默认是拒绝，而一个关掉了附件的站点
 * 不应因为列表恰好为空而悄悄接受附件。
 * @param fileName - the member-supplied name.
 * @param allowedTypes - the configured whitelist.
 * @throws ForumError - generic, naming the file field.
 */
export function assertExtensionAllowed(fileName: string, allowedTypes: readonly string[]): void {
  const extension = extensionOf(fileName)
  if (extension === '') throw domainError('文件必须有扩展名', { field: 'fileName' })
  const allowed = allowedTypes.map(type => type.toLowerCase().replace(/^\./u, ''))
  if (!allowed.includes(extension)) {
    throw domainError(`不允许上传 .${extension} 类型的文件`, { field: 'fileName' })
  }
}

/**
 * Refuse a file over the configured size cap.
 * @param size - the payload size in bytes.
 * @param maxSizeMB - the configured cap in megabytes.
 * @throws ForumError - generic, naming the file field.
 */
export function assertSizeWithin(size: number, maxSizeMB: number): void {
  const limit = maxSizeMB * 1024 * 1024
  if (size > limit) throw domainError(`文件不得超过 ${maxSizeMB} MB`, { field: 'file' })
  if (size <= 0) throw domainError('文件内容为空', { field: 'file' })
}

/**
 * Refuse a file name that is empty or absurdly long.
 * @param fileName - the member-supplied name.
 * @throws ForumError - generic.
 */
export function assertFileName(fileName: string): void {
  const trimmed = fileName.trim()
  if (trimmed === '') throw domainError('文件名不能为空', { field: 'fileName' })
  if ([...trimmed].length > FILE_NAME_MAX_CHARS) {
    throw domainError(`文件名不得超过 ${FILE_NAME_MAX_CHARS} 字符`, { field: 'fileName' })
  }
}

/**
 * Refuse a download score that is negative.
 * @param score - the proposed points cost.
 * @throws ForumError - generic.
 */
export function assertDownloadScore(score: number): void {
  if (!Number.isInteger(score) || score < 0) throw domainError('下载所需积分必须是非负整数', { field: 'downloadScore' })
}
