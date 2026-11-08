/**
 * The feedback form of one offer version: one of the four server kinds, the real run
 * that showed the problem (the server requires it for de-duplication), and visibility
 * that stays private unless the reporter explicitly ticks the public box.
 *
 * 一个商品版本的反馈表单：服务端四种种类之一、暴露问题的真实 run（服务端要求它以去重），以及除非报告者显式
 * 勾选公开否则保持私有的可见性。
 *
 * @module @veren/game-ui/client/store-feedback
 */

import { useState } from 'react'
import { Field, Section, type PanelCopy } from './controls.tsx'
import type { FeedbackKind, FeedbackRequest } from './plugin-types.ts'

/** The feedback kinds the server accepts. 服务端接受的反馈种类。 */
const KINDS: readonly FeedbackKind[] = ['bug', 'idea', 'question', 'praise']

/** The localized name of one feedback kind. 一种反馈种类的本地化名称。 */
function kindLabel(t: PanelCopy, kind: FeedbackKind): string {
  if (kind === 'idea') return t('kindIdea')
  if (kind === 'question') return t('kindQuestion')
  return kind === 'praise' ? t('kindPraise') : t('kindBug')
}

/** The fields of the feedback form, so the form body stays about submission. 反馈表单的字段，使表单主体只管提交。 */
function FeedbackFields(props: {
  readonly t: PanelCopy
  readonly kind: FeedbackKind
  readonly runId: string
  readonly title: string
  readonly body: string
  readonly isPublic: boolean
  readonly setKind: (kind: FeedbackKind) => void
  readonly setRunId: (runId: string) => void
  readonly setTitle: (title: string) => void
  readonly setBody: (body: string) => void
  readonly setPublic: (isPublic: boolean) => void
}): React.JSX.Element {
  return (
    <>
      <div className="game-row">
        <Field label={props.t('kind')}>
          <select value={props.kind} onChange={event => {
            const next = KINDS.find(candidate => candidate === event.target.value)
            if (next !== undefined) props.setKind(next)
          }}>
            {KINDS.map(candidate => <option key={candidate} value={candidate}>{kindLabel(props.t, candidate)}</option>)}
          </select>
        </Field>
        <Field label={props.t('feedbackTitle')}><input value={props.title} onChange={event => props.setTitle(event.target.value)} /></Field>
        <Field label={props.t('runReference')}><input value={props.runId} onChange={event => props.setRunId(event.target.value)} /></Field>
      </div>
      <div className="game-row">
        <Field label={props.t('feedbackBody')}><textarea value={props.body} onChange={event => props.setBody(event.target.value)} /></Field>
      </div>
      <div className="game-row">
        <label className="game-field">
          <input type="checkbox" checked={props.isPublic} onChange={event => props.setPublic(event.target.checked)} />
          <span className="game-field-label">{props.t('visibilityPublic')}</span>
        </label>
      </div>
    </>
  )
}

/** The submit form: private unless the reporter explicitly makes it public. 提交表单：除非提交者显式公开，否则私有。 */
export function FeedbackForm(props: {
  readonly t: PanelCopy
  readonly offerName: string
  readonly version: string
  /** A run id remembered from the last trial, prefilled but editable. 上次试用记住的 run id，预填但可编辑。 */
  readonly initialRunId: string
  readonly submit: (input: FeedbackRequest) => Promise<unknown | null>
  readonly done: () => Promise<void>
}): React.JSX.Element {
  const [kind, setKind] = useState<FeedbackKind>('bug')
  const [runId, setRunId] = useState(props.initialRunId)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [isPublic, setPublic] = useState(false)
  const send = async (): Promise<void> => {
    const accepted = await props.submit({
      offerName: props.offerName, version: props.version, runId: runId.trim(), kind,
      title: title.trim(), body: body.trim(), isPublic,
    })
    if (accepted === null) return
    setTitle('')
    setBody('')
    await props.done()
  }
  return (
    <Section title={props.t('submitFeedback')}>
      <p className="game-muted">{props.t('runReferenceHint')}</p>
      <FeedbackFields t={props.t} kind={kind} runId={runId} title={title} body={body} isPublic={isPublic}
        setKind={setKind} setRunId={setRunId} setTitle={setTitle} setBody={setBody} setPublic={setPublic} />
      <div className="game-row">
        <button className="game-button" onClick={() => { void send() }}>{props.t('submitFeedbackAction')}</button>
      </div>
    </Section>
  )
}

/** One small summary of the public feedback and passing test counts of a detail. 商品详情公开反馈数与通过测试数的简短摘要。 */
export function FeedbackSummary(props: {
  readonly t: PanelCopy
  readonly feedbackCount: number
  readonly passingTests: number
}): React.JSX.Element {
  return (
    <Section title={props.t('feedback')}>
      <div className="game-row">
        <span className="game-muted">{`${props.t('feedbackCount')}: ${String(props.feedbackCount)}`}</span>
        <span className="game-muted">{`${props.t('passingTests')}: ${String(props.passingTests)}`}</span>
      </div>
      <p className="game-muted">{props.t('publicFeedbackUnavailable')}</p>
    </Section>
  )
}
