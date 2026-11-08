/**
 * 媒体页（media 档，面板内）：素材卡片、处理状态、入库与软删。
 *
 * 一张卡回答"这是什么、多大、能不能用、在哪删"：名称与状态在首行，类型/大小/日期在次行，
 * 删除是卡片右上角的图标（危险动作不占主视线），大小用人类可读单位。入库表单明确写"只登记
 * 素材信息"，因为本地部署没有上传通道，含糊其辞会让读者以为文件也传上去了。
 * The media page (the media archive, inside the panel): asset cards, processing
 * states, ingest and soft delete. One card answers "what is this, how big, is it
 * usable, where do I delete it": name and state on the first line, type/size/date on
 * the second, delete as a corner icon (a destructive action should not own the
 * reading line), and sizes in a human unit. The ingest form says plainly that it
 * records metadata only, because a local deployment has no upload channel and vague
 * copy would suggest the file itself went up.
 * @module @veren/postiz-ui/client/page-media
 */
import { useCallback, useEffect, useState } from 'react'
import { deleteMediaOf, ingestMediaOf, readMedia } from './api-extra.ts'
import { formatBytes } from './format-bytes.ts'
import type { MediaView } from './types-extra.ts'
import type { PostizTranslate } from './panel-types.ts'
import { SkeletonCards } from './skeleton.tsx'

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
      {library.loading ? <SkeletonCards cards={3} /> : null}
      {library.assets === undefined ? null : library.assets.length === 0
        ? <MediaEmpty t={t} />
        : <MediaGrid t={t} fetchImpl={fetchImpl} assets={library.assets} onChanged={library.reload} />}
    </div>
  )
}

/** 空态：说清楚这里会有什么、以及下一步做什么 / the empty state: what will land here and what to do next */
function MediaEmpty({ t }: { readonly t: PostizTranslate }) {
  return (
    <div className="pz-state pz-empty-compact">
      <h3 className="pz-state-title">{t('mediaEmptyTitle')}</h3>
      <p className="pz-state-body">{t('mediaEmptyBody')}</p>
      <p className="pz-state-body pz-empty-steps">{t('mediaEmptySteps')}</p>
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

/** 入库表单（明确"只登记元数据"）/ the ingest form (metadata only, said plainly) */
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
    <div className="pz-ingest">
      <div className="pz-actions">
        <input className="pz-input" placeholder={t('mediaName')} value={name} onChange={(event) => { setName(event.target.value) }} />
        <select className="pz-input" value={type} onChange={(event) => { setType(event.target.value === 'video' ? 'video' : 'image') }}>
          <option value="image">{t('mediaCardImage')}</option>
          <option value="video">{t('mediaCardVideo')}</option>
        </select>
        <input className="pz-input" inputMode="numeric" placeholder={t('mediaSize')} value={fileSize} onChange={(event) => { setFileSize(event.target.value) }} />
        <button type="button" className="pz-primary" onClick={() => { void submit() }}>{t('mediaIngest')}</button>
      </div>
      <p className="pz-note">{t('mediaIngestNote')}</p>
      {failure === undefined ? null : <p className="pz-error" role="alert">{failure}</p>}
    </div>
  )
}

/** 素材卡网格（名称/状态、类型/大小/日期、右上角删除）/ the asset grid (name/state, type/size/date, corner delete) */
function MediaGrid({ t, fetchImpl, assets, onChanged }: {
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
          <MediaCard key={asset.id} t={t} asset={asset} onRemove={() => { void remove(asset.id) }} />
        ))}
      </div>
    </div>
  )
}

/** 一张素材卡 / one asset card */
function MediaCard({ t, asset, onRemove }: {
  readonly t: PostizTranslate
  readonly asset: MediaView
  readonly onRemove: () => void
}) {
  return (
    <div className="pz-media-card">
      <div className="pz-media-head">
        <span className="pz-media-name" title={asset.name}>{asset.name}</span>
        <span className="pz-badge" data-state={asset.status}>{statusLabel(t, asset)}</span>
        <button type="button" className="pz-media-remove" aria-label={t('mediaDelete')} title={t('mediaDelete')} onClick={onRemove}>✕</button>
      </div>
      <span className="pz-media-meta">
        {t(asset.type === 'video' ? 'mediaCardVideo' : 'mediaCardImage')}
        {' · '}{formatBytes(asset.fileSize)}
        {' · '}{asset.createdAt.slice(0, 10)}
      </span>
      {asset.alt === undefined || asset.alt.trim() === '' || asset.alt.trim() === '??' ? null : <span className="pz-media-meta">{asset.alt}</span>}
    </div>
  )
}

/** 状态文案（失败带原因）/ the status copy (a failure carries its reason) */
function statusLabel(t: PostizTranslate, asset: MediaView): string {
  if (asset.status === 'processing') return t('mediaProcessing')
  if (asset.status === 'error') return t('mediaFailed') + (asset.processingError === undefined ? '' : '：' + asset.processingError)
  return t('mediaReady')
}
