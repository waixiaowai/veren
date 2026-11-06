/**
 * A storage driver that keeps uploaded bytes on the local filesystem.
 *
 * The media package owns *what* an attachment is and *who may read it*; the driver owns only
 * where the bytes go. Keeping it local means a self-hosted site needs no object store to accept
 * attachments — which is the point of a self-hostable forum, and the reason this is a driver
 * rather than a hard dependency on a cloud SDK.
 *
 * 把上传的字节保存在本地文件系统上的存储驱动。
 *
 * 媒体包拥有「附件是什么」与「谁能读它」；驱动只负责字节去哪。本地保存意味着一个自托管站点不需要对象存储就能接收附件
 * ——这正是可自托管论坛的意义，也是这里做成驱动而不是硬依赖某个云 SDK 的原因。
 *
 * @module @veren/forum/local-driver
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { StorageDriver, UploadPayload, StoredObject } from '@veren/forum-media'

/** Where the public URL of an uploaded object starts. 上传对象的公开地址前缀。 */
export const UPLOAD_URL_PREFIX = '/forum/uploads'

/**
 * Build the local driver.
 *
 * Keys are random rather than derived from the file name: a derived key lets one member's upload
 * collide with, or overwrite, another's, and a random key also keeps the original name out of the
 * URL where it would leak what a private attachment is called.
 * 构建本地驱动。存储键是随机的而不是由文件名派生：派生键会让一位成员的上传与另一位碰撞或覆盖，而随机键也让原始文件名
 * 不出现在 URL 里——否则一个私有附件的名字就泄露了。
 * @param root - the directory uploads live under.
 * @returns the driver.
 */
export function createLocalDriver(root: string): StorageDriver {
  const base = resolve(root)
  return {
    put: async (payload: UploadPayload): Promise<StoredObject> => {
      const key = `${randomUUID()}-${safeNameOf(payload.fileName)}`
      const target = join(base, key)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, payload.bytes)
      return { key, url: `${UPLOAD_URL_PREFIX}/${key}` }
    },
    remove: async (key: string): Promise<void> => {
      // 只删除落在 base 之内的路径：一个来自数据库的键若含 `..`，删除它就成了任意文件删除。
      // Only delete inside `base`: a key coming from the database that contains `..` would turn
      // this into arbitrary file deletion.
      const target = resolve(base, key)
      if (!target.startsWith(base)) return
      rmSync(target, { force: true })
    },
  }
}

/**
 * Reduce a file name to something safe to append to a key.
 *
 * Kept short and ASCII-only, because the readable part of the key is a courtesy for an operator
 * browsing the directory, not the identity of the object.
 * 把文件名收敛成可以安全拼进键的形状。保持简短且仅 ASCII，因为键里可读的部分只是给浏览目录的运营者的便利，不是对象的
 * 身份。
 * @param fileName - the submitted name.
 * @returns the safe tail.
 */
function safeNameOf(fileName: string): string {
  const tail = fileName.split(/[\\/]/).pop() ?? ''
  const cleaned = tail.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '')
  return cleaned === '' ? 'file' : cleaned.slice(-64)
}
