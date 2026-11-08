/**
 * The author's feedback queue and test bench: acknowledge / resolve / close reports
 * (resolving stays disabled until a passing test case exists for that offer version,
 * exactly what the server enforces), create a test case, and start its real run. The
 * pass/fail status is never computed or supplied by this UI.
 *
 * 作者的反馈队列与测试台：确认/解决/关闭反馈（在该商品版本存在通过的测试案例前，解决保持禁用——与服务端执行
 * 的规则一致）、创建测试案例并启动真实运行。pass/fail 状态绝不由本界面计算或提供。
 *
 * @module @veren/game-ui/client/author-testing
 */

import { useState } from 'react'
import { EmptyLine, Field, Section, Th, type PanelCopy } from './controls.tsx'
import type { FeedbackView, OfferChoice, TestCaseRequest, TestCaseView } from './plugin-types.ts'

/** The pending feedback queue, with the three author transitions. 待处理反馈队列，含三条作者状态迁移。 */
export function FeedbackQueue(props: {
  readonly t: PanelCopy
  readonly rows: readonly FeedbackView[]
  readonly hasPassing: (offerName: string, version: string) => boolean
  readonly ack: (feedbackId: string) => void
  readonly resolve: (feedbackId: string) => void
  readonly close: (feedbackId: string) => void
}): React.JSX.Element {
  if (props.rows.length === 0) return <Section title={props.t('pendingFeedback')}><EmptyLine text={props.t('noFeedback')} /></Section>
  return (
    <Section title={props.t('pendingFeedback')}>
      <table className="game-table">
        <thead><tr>
          <Th>{props.t('pluginTitle')}</Th><Th>{props.t('version')}</Th><Th>{props.t('titleColumn')}</Th>
          <Th>{props.t('kind')}</Th><Th>{props.t('status')}</Th><th />
        </tr></thead>
        <tbody>
          {props.rows.map(row => (
            <tr key={row.id}>
              <td>{row.offerName}</td><td>{row.version}</td><td>{row.title}</td><td>{row.kind}</td><td>{row.status}</td>
              <td>
                <button className="game-button" onClick={() => props.ack(row.id)}>{props.t('ackFeedback')}</button>{' '}
                <button className="game-button" disabled={!props.hasPassing(row.offerName, row.version)} onClick={() => props.resolve(row.id)}>
                  {props.t('resolveFeedback')}
                </button>{' '}
                <button className="game-button" onClick={() => props.close(row.id)}>{props.t('closeFeedback')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="game-muted">{props.t('resolveNeedsTest')}</p>
    </Section>
  )
}

/** Every test case of the author, each with its run id, status and run button. 作者的每条测试案例，带运行 id、状态与运行按钮。 */
export function TestCaseTable(props: {
  readonly t: PanelCopy
  readonly rows: readonly TestCaseView[]
  readonly run: (testCaseId: string) => void
}): React.JSX.Element {
  if (props.rows.length === 0) return <Section title={props.t('testCases')}><EmptyLine text={props.t('noTests')} /></Section>
  return (
    <Section title={props.t('testCases')}>
      <table className="game-table">
        <thead><tr>
          <Th>{props.t('pluginTitle')}</Th><Th>{props.t('version')}</Th><Th>{props.t('steps')}</Th>
          <Th>{props.t('expected')}</Th><Th>{props.t('status')}</Th><Th>{props.t('runId')}</Th><th />
        </tr></thead>
        <tbody>
          {props.rows.map(row => (
            <tr key={row.id}>
              <td>{row.offerName}</td><td>{row.version}</td><td>{row.steps}</td><td>{row.expected}</td>
              <td>{row.status}</td><td>{row.runId || '—'}</td>
              <td><button className="game-button" onClick={() => props.run(row.id)}>{props.t('runTest')}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** The editable strings of one new test case. 一个新测试案例的可编辑字符串。 */
interface TestCaseDraft {
  readonly version: string
  readonly steps: string
  readonly expected: string
}

/** The fields of one new test case, so the form body stays about submission. 新测试案例的字段，使表单主体只管提交。 */
function TestCaseInputs(props: {
  readonly t: PanelCopy
  readonly offers: readonly OfferChoice[]
  readonly related: readonly FeedbackView[]
  readonly offerName: string
  readonly feedbackId: string
  readonly draft: TestCaseDraft
  readonly setOffer: (name: string) => void
  readonly setFeedback: (id: string) => void
  readonly set: (key: keyof TestCaseDraft) => (value: string) => void
}): React.JSX.Element {
  return (
    <>
      <div className="game-row">
        <Field label={props.t('pluginTitle')}>
          <select value={props.offerName} onChange={event => props.setOffer(event.target.value)}>
            {props.offers.map(offer => <option key={offer.name} value={offer.name}>{offer.title}</option>)}
          </select>
        </Field>
        <Field label={props.t('version')}><input value={props.draft.version} onChange={event => props.set('version')(event.target.value)} /></Field>
        <Field label={props.t('feedback')}>
          <select value={props.feedbackId} onChange={event => props.setFeedback(event.target.value)}>
            <option value="">—</option>
            {props.related.map(row => <option key={row.id} value={row.id}>{`${row.offerName}@${row.version}: ${row.title}`}</option>)}
          </select>
        </Field>
      </div>
      <div className="game-row">
        <Field label={props.t('steps')}><input value={props.draft.steps} onChange={event => props.set('steps')(event.target.value)} /></Field>
        <Field label={props.t('expected')}><input value={props.draft.expected} onChange={event => props.set('expected')(event.target.value)} /></Field>
      </div>
    </>
  )
}

/** Create one test case, optionally linked to the feedback it proves. 创建一个测试案例，可选地关联它所证明的反馈。 */
export function TestCaseForm(props: {
  readonly t: PanelCopy
  readonly offers: readonly OfferChoice[]
  readonly feedback: readonly FeedbackView[]
  readonly submit: (input: TestCaseRequest) => Promise<unknown | null>
  readonly done: () => Promise<void>
}): React.JSX.Element {
  const [offerName, setOfferName] = useState(props.offers[0]?.name ?? '')
  const [feedbackId, setFeedbackId] = useState('')
  const [draft, setDraft] = useState<TestCaseDraft>({ version: props.offers[0]?.currentVersion ?? '', steps: '', expected: '' })
  const set = (key: keyof TestCaseDraft) => (value: string): void => setDraft(previous => ({ ...previous, [key]: value }))
  const related = props.feedback.filter(row => row.offerName === offerName)
  const send = async (): Promise<void> => {
    const accepted = await props.submit({
      offerName, version: draft.version.trim(), steps: draft.steps.trim(), expected: draft.expected.trim(),
      ...(feedbackId === '' ? {} : { feedbackId }),
    })
    if (accepted === null) return
    await props.done()
  }
  return (
    <Section title={props.t('createTestCase')}>
      <TestCaseInputs t={props.t} offers={props.offers} related={related} offerName={offerName} feedbackId={feedbackId}
        draft={draft} setOffer={setOfferName} setFeedback={setFeedbackId} set={set} />
      <div className="game-row">
        <button className="game-button" onClick={() => { void send() }}>{props.t('create')}</button>
      </div>
    </Section>
  )
}
