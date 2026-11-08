/**
 * The studio tab: create a studio, pick one owned studio and open its book. The
 * book itself — stock, members, decisions, contracts and the contract form — lives
 * in `studio-book.tsx`; this file owns the tab-level selection state.
 *
 * 工作室页签：创建工作室、选择一个所属工作室并打开其簿。簿本身——库存、成员、决议、合同与合同表单——住在
 * `studio-book.tsx`；本文件只负责页签级的选择状态。
 *
 * @module @veren/game-ui/client/tab-studio
 */

import { useState } from 'react'
import type { GameApi } from './api.ts'
import { EmptyLine, Field, Section, type PanelCopy, type RunAction } from './controls.tsx'
import type { PersonRow, StudioDetail, StudioRow } from './types.ts'
import { StudioBook } from './studio-book.tsx'

/** The props of the studio tab. 工作室页签的 props。 */
export interface StudioTabProps {
  readonly t: PanelCopy
  readonly studios: readonly StudioRow[]
  /** The host person directory; contract parties are chosen from it. 宿主人物目录；合同当事方从中选择。 */
  readonly persons: readonly PersonRow[]
  readonly personId: string
  readonly api: GameApi
  readonly run: RunAction
}

/** The create form: the owner is the bound host person, the name is typed. 创建表单：属主是绑定的宿主本人，只填名称。 */
function StudioCreateForm(props: Pick<StudioTabProps, 't' | 'api' | 'run'>): React.JSX.Element {
  const [name, setName] = useState('')
  return (
    <Section title={props.t('studioCreate')}>
      <div className="game-row">
        <Field label={props.t('studioName')}>
          <input value={name} onChange={event => setName(event.target.value)} />
        </Field>
        <button className="game-button" onClick={() => {
          void props.run(async () => await props.api.createStudio(name.trim()), 'actionDone')
        }}>{props.t('create')}</button>
      </div>
    </Section>
  )
}

/** The studio picker: choose one owned studio and open its book. 工作室选择器：选择一个所属工作室并打开其簿。 */
function StudioPicker(props: {
  readonly t: PanelCopy; readonly studios: readonly StudioRow[]; readonly studioId: string
  readonly failure: string; readonly onPick: (id: string) => void; readonly onLoad: () => void
}): React.JSX.Element {
  if (props.studios.length === 0) return <Section title={props.t('studioPick')}><EmptyLine text={props.t('emptyStudios')} /></Section>
  return (
    <Section title={props.t('studioPick')}>
      <div className="game-row">
        <Field label={props.t('studioPick')}>
          <select value={props.studioId} onChange={event => props.onPick(event.target.value)}>
            <option value="">—</option>
            {props.studios.map(studio => <option key={studio.id} value={studio.id}>{`${studio.name} (${studio.owner})`}</option>)}
          </select>
        </Field>
        <button className="game-button" disabled={props.studioId === ''} onClick={props.onLoad}>{props.t('loadStudio')}</button>
        <span className="game-muted" role="status">{props.failure}</span>
      </div>
    </Section>
  )
}

/** The open-book state: the selected studio, its loaded book and the last read's failure. 开簿状态：选中的工作室、已加载的簿与上次读取的失败。 */
function useStudioBook(api: GameApi, t: PanelCopy): {
  readonly studioId: string; readonly detail: StudioDetail | null; readonly failure: string
  readonly pick: (id: string) => void; readonly load: (id: string) => void; readonly reload: () => void
} {
  const [studioId, setStudioId] = useState('')
  const [detail, setDetail] = useState<StudioDetail | null>(null)
  const [failure, setFailure] = useState('')
  const read = async (id: string): Promise<void> => {
    try {
      setDetail(await api.studioDetail(id))
      setFailure('')
    } catch (error: unknown) {
      setFailure(`${t('errorPrefix')}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return {
    studioId, detail, failure,
    pick: id => { setStudioId(id); setDetail(null) },
    load: id => { setStudioId(id); void read(id) },
    reload: () => { if (studioId !== '') void read(studioId) },
  }
}

/** The studio tab body. 工作室页签主体。 */
export function StudioTab(props: StudioTabProps): React.JSX.Element {
  const book = useStudioBook(props.api, props.t)
  /** The list may land after this tab mounts, so the first studio is a fallback selection. 列表可能晚于本页签挂载，故首项作为回退选择。 */
  const picked = book.studioId === '' ? props.studios[0]?.id ?? '' : book.studioId
  return (
    <div>
      <StudioCreateForm t={props.t} api={props.api} run={props.run} />
      <StudioPicker t={props.t} studios={props.studios} studioId={picked} failure={book.failure}
        onPick={book.pick} onLoad={() => book.load(picked)} />
      {book.detail === null ? null : (
        <StudioBook t={props.t} api={props.api} run={props.run} persons={props.persons} personId={props.personId}
          studioId={book.studioId} detail={book.detail} reload={book.reload} />
      )}
    </div>
  )
}
