/**
 * media.md's acceptance table, one case per row: an allowed attachment uploads and
 * binds, a disallowed extension is refused with no row, a priced download charges
 * once and writes both the ledger entry and the receipt, a repeat download is
 * free, an empty balance refuses, the uploader downloads their own file free, a
 * deleted topic hides its attachments, and a storage failure creates no record.
 *
 * media.md 的验收表，每行一个用例：允许的附件上传并可绑定、不允许的扩展名被拒且不留行、计价下载只扣一次并同时
 * 写流水与凭据、重复下载免费、余额不足被拒、上传者下载自己的文件免费、已删除话题的附件不可下载、存储失败不产生
 * 记录。
 */

import { describe, expect, it } from 'vitest'
import {
  asAttachmentId, asMemberId, asTopicId, DEFAULT_CONFIG, type ConfigService,
} from './support.ts'
import {
  assertExtensionAllowed, downloadAttachment, extensionOf, sniffImageType, updateDownloadScore,
  uploadAttachment, uploadImage,
  type AttachmentRow, type AttachmentStore, type StorageDriver, type UploadDeps,
} from '../src/index.ts'

const member = asMemberId('m1')
const uploader = asMemberId('m-uploader')

/** A one-pixel PNG header, enough for the sniffer. 一像素 PNG 文件头，够嗅探用。 */
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0])

/**
 * A driver double that can be told to fail.
 * @param options - whether `put` should fail.
 * @returns the driver plus its call log.
 */
function driverOf(options: { fail?: boolean } = {}) {
  const puts: string[] = []
  const driver: StorageDriver = {
    put: async payload => {
      if (options.fail === true) throw new Error('storage offline')
      puts.push(payload.fileName)
      return { key: `k/${payload.fileName}`, url: `https://cdn/${payload.fileName}` }
    },
    remove: async () => undefined,
  }
  return { driver, puts }
}

/**
 * A ledger double with real purchase semantics.
 * @param options - the starting balance and pre-existing rows.
 * @returns the store plus its observable state.
 */
function attachmentsOf(options: { score?: number; rows?: readonly AttachmentRow[]; topicReadable?: boolean } = {}) {
  const rows = new Map((options.rows ?? []).map(row => [row.id, row]))
  const purchases = new Set<string>()
  const charges: number[] = []
  let balance = options.score ?? 0
  const store: AttachmentStore = {
    insert: async row => { rows.set(row.id, row); return row },
    find: async id => rows.get(id),
    bind: async input => ({ bound: input.attachmentIds }),
    softDeleteByTopic: async () => undefined,
    hasPurchased: async (memberId, attachmentId) => purchases.has(`${memberId}|${attachmentId}`),
    topicReadable: async () => options.topicReadable ?? true,
    scoreOf: async () => balance,
    charge: async input => {
      const key = `${input.memberId}|${input.attachmentId}`
      if (purchases.has(key)) return false
      if (balance < input.amount) return false
      balance -= input.amount
      purchases.add(key)
      charges.push(input.amount)
      return true
    },
    recordDownload: async input => {
      const key = `${input.memberId}|${input.attachmentId}`
      if (purchases.has(key)) return false
      purchases.add(key)
      return true
    },
    setDownloadScore: async (id, score) => {
      const row = rows.get(id)
      if (row !== undefined) rows.set(id, { ...row, downloadScore: score })
    },
    incrementDownloadCount: async id => {
      const row = rows.get(id)
      if (row !== undefined) rows.set(id, { ...row, downloadCount: row.downloadCount + 1 })
    },
  }
  return { store, rows, charges, purchases, balanceOf: () => balance }
}

/**
 * Build the upload dependencies.
 * @param driver - the storage driver.
 * @param attachments - the ledger.
 * @param overrides - configuration overrides.
 * @returns the dependencies.
 */
function depsOf(
  driver: StorageDriver,
  attachments: AttachmentStore,
  overrides: Partial<typeof DEFAULT_CONFIG> = {},
): UploadDeps {
  const snapshot = { ...DEFAULT_CONFIG, ...overrides }
  return {
    driver,
    attachments,
    config: { snapshot: async () => snapshot } as unknown as ConfigService,
    now: () => 1_000,
  }
}

/**
 * An attachment row for download tests.
 * @param overrides - fields to override.
 * @returns the row.
 */
function rowOf(overrides: Partial<AttachmentRow> = {}): AttachmentRow {
  return {
    id: asAttachmentId('att1'),
    topicId: asTopicId('t1'),
    uploaderId: uploader,
    fileName: 'notes.zip',
    fileUrl: 'https://cdn/notes.zip',
    fileType: 'application/zip',
    fileSize: 100,
    downloadScore: 10,
    downloadCount: 0,
    status: 'active',
    storageKey: 'k/notes.zip',
    ...overrides,
  }
}

describe('uploadAttachment (MD-1, MD-2)', () => {
  const input = {
    memberId: uploader, fileName: 'notes.zip', id: 'att1',
    bytes: new Uint8Array([1, 2, 3]), contentType: 'application/zip',
  }

  it('stores an allowed attachment and records it with no topic yet', async () => {
    const { driver } = driverOf()
    const { store, rows } = attachmentsOf()
    const result = await uploadAttachment(depsOf(driver, store), input)
    expect(result.id).toBe('att1')
    expect(result.url).toBe('https://cdn/notes.zip')
    expect(rows.get(asAttachmentId('att1'))?.topicId).toBeNull()
    expect(rows.get(asAttachmentId('att1'))?.downloadScore).toBe(0)
  })

  it('refuses a disallowed extension and writes nothing (MD-2)', async () => {
    const { driver, puts } = driverOf()
    const { store, rows } = attachmentsOf()
    await expect(uploadAttachment(depsOf(driver, store), { ...input, fileName: 'evil.exe' }))
      .rejects.toMatchObject({ details: { field: 'fileName' } })
    expect(rows.size).toBe(0)
    expect(puts).toEqual([])
  })

  it('refuses when attachments are switched off', async () => {
    const { driver } = driverOf()
    const { store } = attachmentsOf()
    await expect(uploadAttachment(depsOf(driver, store, {
      attachment: { ...DEFAULT_CONFIG.attachment, enabled: false },
    }), input)).rejects.toThrowError()
  })

  it('creates no record when the storage driver fails (MD-8)', async () => {
    const { driver } = driverOf({ fail: true })
    const { store, rows } = attachmentsOf()
    await expect(uploadAttachment(depsOf(driver, store), input)).rejects.toThrowError()
    expect(rows.size).toBe(0)
  })

  it('refuses a negative download score', async () => {
    const { driver } = driverOf()
    const { store } = attachmentsOf()
    await expect(uploadAttachment(depsOf(driver, store), { ...input, downloadScore: -1 }))
      .rejects.toThrowError()
  })
})

describe('uploadImage', () => {
  it('sniffs the type from the bytes rather than trusting the client', async () => {
    const { driver, puts } = driverOf()
    const { store } = attachmentsOf()
    const result = await uploadImage(depsOf(driver, store), {
      memberId: uploader, fileName: 'a.png', bytes: PNG_BYTES,
    })
    expect(result.url).toBe('https://cdn/a.png')
    expect(puts).toEqual(['a.png'])
  })

  it('refuses a payload that is not an image', async () => {
    const { driver, puts } = driverOf()
    const { store } = attachmentsOf()
    await expect(uploadImage(depsOf(driver, store), {
      memberId: uploader, fileName: 'a.png', bytes: new Uint8Array([1, 2, 3, 4]),
    })).rejects.toMatchObject({ details: { field: 'file' } })
    expect(puts).toEqual([])
  })
})

describe('downloadAttachment (MD-3, MD-4, MD-5, MD-6, MD-7)', () => {
  it('charges once and records the purchase (MD-3)', async () => {
    const { store, rows, charges, balanceOf } = attachmentsOf({ score: 50, rows: [rowOf()] })
    const grant = await downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })
    expect(grant.charged).toBe(10)
    expect(charges).toEqual([10])
    expect(balanceOf()).toBe(40)
    expect(rows.get(asAttachmentId('att1'))?.downloadCount).toBe(1)
  })

  it('does not charge again on a repeat download (MD-4)', async () => {
    const { store, charges } = attachmentsOf({ score: 50, rows: [rowOf()] })
    const deps = { store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }
    await downloadAttachment(deps, { memberId: member, attachmentId: asAttachmentId('att1') })
    const second = await downloadAttachment(deps, { memberId: member, attachmentId: asAttachmentId('att1') })
    expect(second.charged).toBe(0)
    expect(charges).toEqual([10])
  })

  it('refuses when the balance is short and records nothing (MD-5)', async () => {
    const { store, purchases } = attachmentsOf({ score: 5, rows: [rowOf()] })
    await expect(downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })).rejects.toThrowError()
    expect(purchases.size).toBe(0)
  })

  it('lets the uploader download their own file free (MD-6)', async () => {
    const { store, charges } = attachmentsOf({ score: 0, rows: [rowOf()] })
    const grant = await downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: uploader, attachmentId: asAttachmentId('att1'),
    })
    expect(grant.charged).toBe(0)
    expect(charges).toEqual([])
  })

  it('refuses when the topic is deleted (MD-7)', async () => {
    const { store } = attachmentsOf({ score: 50, rows: [rowOf()], topicReadable: false })
    await expect(downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })).rejects.toThrowError()
  })

  it('refuses an unbound attachment', async () => {
    const { store } = attachmentsOf({ score: 50, rows: [rowOf({ topicId: null })] })
    await expect(downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })).rejects.toThrowError()
  })

  it('refuses a deleted attachment', async () => {
    const { store } = attachmentsOf({ score: 50, rows: [rowOf({ status: 'deleted' })] })
    await expect(downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })).rejects.toThrowError()
  })

  it('lets a free attachment through without charging', async () => {
    const { store, charges } = attachmentsOf({ score: 0, rows: [rowOf({ downloadScore: 0 })] })
    const grant = await downloadAttachment({ store, config: depsOf(driverOf().driver, store).config, now: () => 1_000 }, {
      memberId: member, attachmentId: asAttachmentId('att1'),
    })
    expect(grant.charged).toBe(0)
    expect(charges).toEqual([])
  })
})

describe('updateDownloadScore', () => {
  it('lets the uploader change their own price', async () => {
    const { store, rows } = attachmentsOf({ rows: [rowOf()] })
    await updateDownloadScore({ driver: driverOf().driver, attachments: store }, {
      memberId: uploader, attachmentId: asAttachmentId('att1'), downloadScore: 99,
    })
    expect(rows.get(asAttachmentId('att1'))?.downloadScore).toBe(99)
  })

  it('refuses anyone who is not the uploader', async () => {
    const { store } = attachmentsOf({ rows: [rowOf()] })
    await expect(updateDownloadScore({ driver: driverOf().driver, attachments: store }, {
      memberId: member, attachmentId: asAttachmentId('att1'), downloadScore: 99,
    })).rejects.toThrowError()
  })
})

describe('policy helpers', () => {
  it('extracts a lower-cased extension', () => {
    expect(extensionOf('Report.PDF')).toBe('pdf')
    expect(extensionOf('noext')).toBe('')
    expect(extensionOf('.hidden')).toBe('')
  })

  it('refuses a file with no extension', () => {
    expect(() => assertExtensionAllowed('noext', ['pdf'])).toThrowError()
  })

  it('refuses everything when the whitelist is empty', () => {
    expect(() => assertExtensionAllowed('a.zip', [])).toThrowError()
  })

  it('recognises PNG, JPEG, GIF and WebP headers', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBe('image/jpeg')
    expect(sniffImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0]))).toBe('image/gif')
    const webp = new Uint8Array(16)
    webp.set([0x57, 0x45, 0x42, 0x50], 8)
    expect(sniffImageType(webp)).toBe('image/webp')
  })

  it('refuses a payload too short to be any image', () => {
    expect(sniffImageType(new Uint8Array([0x89]))).toBeUndefined()
  })
})
