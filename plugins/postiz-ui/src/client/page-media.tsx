/**
 * 媒体页（media 档，面板内）：素材名册、处理状态、入库与软删。
 * 处理失败的素材照样列出并写原因——草稿仍可保存，只有投递被阻止。
 * The media page (the media archetype, inside the panel): the roster, the
 * processing states, ingest and soft delete. A failed asset still lists with its
 * reason — drafts stay saveable, only delivery is blocked.
 * @module @veren/postiz-ui/client/page-media
 */
import { useCallback, useEffect, useState } from 'react'
import { deleteMediaOf, ingestMediaOf, readMedia } from './api-extra.ts'
import type { MediaView } from './types-extra.ts'
import type { PostizTranslate } from './panel-types.ts'

/** Props of {@link MediaPage}. {@link MediaPage} 的 props。 */
export interface MediaPageProps {
  readonly t: PostizTranslate
  readonly fetchImpl: typeof fetch
}

/** 一页媒体 / the media page */
export function MediaPage({ t, fetchImpl }: MediaPageProps) {
  const library = useLibrary(fetchImpl)
  return (
    <div className="pz-page-body">
      <p className="pz-section-hint">{t('mediaHint')}</p>
      <IngestForm t={t} fetchImpl={fetchImpl} onDone={library.reload} />
      {library.error === undefined ? null : <p className="pz-error" role="alert">{library.error}</p>}
      {library.loading ? <p className="pz-note">{t('loading')}</p> : null}
      {library.assets === undefined ? null : library.assets.length === 0
        ? <p className="pz-note">{t('mediaEmpty')}</p>
        : <MediaTable t={t} fetchImpl={fetchImpl} assets={library.assets} onChanged={library.reload} />}
    </div>
  )
}

/** 媒体库读取状态 / the library read state */
function useLibrary(fetchImpl: typeof fetch) {
  const [assets, setAssets] = useState<readonly MediaView[] | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const reload = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    const result = await readMedia(fetchImpl)
    setLoading(false)
    if (result.ok) setAssets(result.value)
    else setError(result.error.message.length > 0 ? result.error.message : result.error.code)
  }, [fetchImpl])
  useEffect(() => { void reload() }, [reload])
  return { assets, error, loading, reload }
}

/** 入库表单 / the ingest form */
function IngestForm({ t, fetchImpl, onDone }: {
  readonly t: PostizTranslate
  readonly fetchImpl: typeof fetch
  readonly onDone: () => Promise<void>
}) {
  const [name, setName] = useState('')
  const [type, setType] = useState<'image' | 'video'>('image')
  const [fileSize, setFileSize] = useState('0')
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const submit = async (): Promise<void> => {
    setFailure(undefined)
    const result = await ingestMediaOf(fetchImpl, { name: name.length > 0 ? name : '未命名素材', type, fileSize: Number(fileSize) || 0 })
    if (!result.ok) { setFailure(result.error.message.length > 0 ? result.error.message : result.error.code); return }
    setName('')
    await onDone()
  }
  return (
    <div className="pz-actions">
      <input className="pz-input" placeholder={t('mediaName')} value={name} onChange={(event) => { setName(event.target.value) }} />
      <select className="pz-input" value={type} onChange={(event) => { setType(event.target.value === 'video' ? 'video' : 'image') }}>
        <option value="image">image</option>
        <option value="video">video</option>
      </select>
      <input className="pz-input" placeholder={t('mediaSize')} value={fileSize} onChange={(event) => { setFileSize(event.target.value) }} />
      <button type="button" className="pz-primary" onClick={() => { void submit() }}>{t('mediaIngest')}</button>
      {failure === undefined ? null : <span className="pz-error" role="alert">{failure}</span>}
    </div>
  )
}

/** 素材卡网格（图片/视频/大小 + 状态 + 删除）/ the asset card grid (type, size, state, delete) */
function MediaTable({ t, fetchImpl, assets, onChanged }: {
  readonly t: PostizTranslate
  readonly fetchImpl: typeof fetch
  readonly assets: readonly MediaView[]
  readonly onChanged: () => Promise<void>
}) {
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const remove = async (id: string): Promise<void> => {
    setFailure(undefined)
    const result = await deleteMediaOf(fetchImpl, id)
    if (!result.ok) { setFailure(result.error.message.length > 0 ? result.error.message : result.error.code); return }
    await onChanged()
  }
  return (
    <div className="pz-page-body">
      {failure === undefined ? null : <p className="pz-error" role="alert">{failure}</p>}
      <div className="pz-media-grid">
        {assets.map((asset) => (
          <div key={asset.id} className="pz-media-card">
            <div className="pz-media-head">
              <span className="pz-media-name">{asset.name}</span>
              <span className="pz-badge" data-state={asset.status}>{statusLabel(t, asset)}</span>
            </div>
            <span className="pz-media-meta">{t(asset.type === 'video' ? 'mediaCardVideo' : 'mediaCardImage')}
              {' · '}{String(asset.fileSize)} B{' · '}{asset.createdAt.slice(0, 10)}</span>
            {asset.alt === undefined || asset.alt.trim() === '' || asset.alt.trim() === '??' ? null : <span className="pz-media-meta">{asset.alt}</span>}
            <button type="button" className="pz-row-action" onClick={() => { void remove(asset.id) }}>{t('mediaDelete')}</button>
          </div>
        ))}
      </div>
    </div>
  )
}

/** 状态文案（失败带原因）/ the status copy (a failure carries its reason) */
function statusLabel(t: PostizTranslate, asset: MediaView): string {
  if (asset.status === 'processing') return t('mediaProcessing')
  if (asset.status === 'error') return t('mediaFailed') + (asset.processingError === undefined ? '' : '：' + asset.processingError)
  return t('mediaReady')
}
