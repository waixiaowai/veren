/**
 * The opened book of one studio: shared stock, members, decisions, contracts and
 * the contract form. Contract parties are chosen from the host person directory,
 * so no internal person id is ever typed; money-moving actions go to the server's
 * own routes and show whichever code the server answers with.
 *
 * 一个已打开的工作室簿：共享库存、成员、决议、合同与合同表单。合同当事方从宿主人物目录选择，因此任何内部
 * person id 都不需要手填；资金动作走服务端自己的路由，并显示服务端给出的错误码。
 *
 * @module @veren/game-ui/client/studio-book
 */

import { useState } from 'react'
import type { GameApi } from './api.ts'
import { EmptyLine, Field, Section, Th, type PanelCopy, type RunAction } from './controls.tsx'
import type { GameKey } from './locales.ts'
import { AddMemberForm, ContributeForm } from './studio-members.tsx'
import type { ContractRow, DecisionRow, MemberRow, PersonRow, StudioDetail } from './types.ts'

/** The share every studio book component needs. 每个工作室簿组件需要的共享面。 */
interface BookProps {
  readonly t: PanelCopy
  readonly api: GameApi
  readonly run: RunAction
  /** The bound player, used to decide who may cancel a contract. 绑定的玩家，用于判断谁能取消合同。 */
  readonly personId: string
  /** The host person directory; contract parties are chosen from it. 宿主人物目录；合同当事方从中选择。 */
  readonly persons: readonly PersonRow[]
}

/** One studio action that refreshes the open book afterwards; `done` names its success copy. 一次在完成后刷新已打开簿的工作室动作；`done` 指定成功文案。 */
export type StudioAct = (action: () => Promise<unknown>, done?: GameKey) => void

/** The stock line of one studio. 一个工作室的库存行。 */
function StockView(props: { readonly t: PanelCopy; readonly stock: Readonly<Record<string, number>> }): React.JSX.Element {
  const entries = Object.entries(props.stock).map(([key, amount]) => `${key}×${String(amount)}`)
  return <Section title={props.t('stock')}><p className="game-muted">{entries.join(' · ') || '—'}</p></Section>
}

/** The member table of one studio. 一个工作室的成员表。 */
function MembersView(props: { readonly t: PanelCopy; readonly members: readonly MemberRow[] }): React.JSX.Element {
  return (
    <Section title={props.t('members')}>
      {props.members.length === 0 ? <EmptyLine text="—" /> : (
        <table className="game-table">
          <thead><tr><Th>{props.t('member')}</Th><Th>{props.t('role')}</Th></tr></thead>
          <tbody>{props.members.map(member => <tr key={member.personId}><td>{member.personId}</td><td>{member.role}</td></tr>)}</tbody>
        </table>
      )}
    </Section>
  )
}

/** The decisions table, with approve / reject on every proposal. 决议表，每条提议都带批准/拒绝。 */
function DecisionsView(props: {
  readonly t: PanelCopy
  readonly decisions: readonly DecisionRow[]
  readonly act: StudioAct
  readonly api: GameApi
}): React.JSX.Element {
  if (props.decisions.length === 0) return <Section title={props.t('decisions')}><EmptyLine text={props.t('noDecisions')} /></Section>
  return (
    <Section title={props.t('decisions')}>
      <table className="game-table">
        <thead><tr>
          <Th>{props.t('titleColumn')}</Th><Th>{props.t('amount')}</Th><Th>{props.t('recipient')}</Th>
          <Th>{props.t('status')}</Th><th />
        </tr></thead>
        <tbody>
          {props.decisions.map(row => (
            <tr key={row.id}>
              <td>{row.title}</td><td>{row.amount}</td><td>{row.recipient}</td><td>{row.status}</td>
              <td>
                {row.status === 'proposed' ? (
                  <>
                    <button className="game-button" onClick={() => { props.act(async () => await props.api.approveDecision(row.studioId, row.id)) }}>{props.t('approve')}</button>
                    {' '}
                    <button className="game-button" onClick={() => { props.act(async () => await props.api.rejectDecision(row.studioId, row.id)) }}>{props.t('reject')}</button>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** One contract row with the actions its status and the viewer allow. 一条合同行，含状态与查看者允许的动作。 */
function ContractRowView(props: {
  readonly t: PanelCopy
  readonly row: ContractRow
  readonly act: StudioAct
  readonly api: GameApi
  readonly personId: string
}): React.JSX.Element {
  const row = props.row
  /** Only the organizer may cancel, and only while the escrow is still held. 只有组织者能取消，且仅在托管资金仍被持有时。 */
  const cancellable = (row.status === 'funded' || row.status === 'accepted') && row.organizer === props.personId
  return (
    <tr>
      <td>{row.title}</td><td>{row.worker}</td><td>{row.reviewer}</td><td>{row.totalVc}</td><td>{row.status}</td>
      <td>
        {row.status === 'draft' ? <button className="game-button" onClick={() => { props.act(async () => await props.api.fundContract(row.id)) }}>{props.t('fund')}</button> : null}
        {row.status === 'funded' ? <button className="game-button" onClick={() => { props.act(async () => await props.api.acceptContract(row.id)) }}>{props.t('accept')}</button> : null}
        {row.status === 'accepted' ? (
          <>
            <button className="game-button" onClick={() => { props.act(async () => await props.api.settleContract(row.id, true)) }}>{props.t('settlePass')}</button>
            {' '}
            <button className="game-button" onClick={() => { props.act(async () => await props.api.settleContract(row.id, false)) }}>{props.t('settleFail')}</button>
          </>
        ) : null}
        {cancellable ? (
          <>
            {' '}
            <button className="game-button" onClick={() => {
              props.act(async () => await props.api.cancelContract(row.id), 'contractCancelled')
            }}>{props.t('cancelContract')}</button>
          </>
        ) : null}
      </td>
    </tr>
  )
}

/** The contracts table. 合同表。 */
function ContractsView(props: {
  readonly t: PanelCopy
  readonly contracts: readonly ContractRow[]
  readonly act: StudioAct
  readonly api: GameApi
  readonly personId: string
}): React.JSX.Element {
  if (props.contracts.length === 0) return <Section title={props.t('contracts')}><EmptyLine text={props.t('noContracts')} /></Section>
  return (
    <Section title={props.t('contracts')}>
      <table className="game-table">
        <thead><tr>
          <Th>{props.t('titleColumn')}</Th><Th>{props.t('contractWorker')}</Th><Th>{props.t('contractReviewer')}</Th>
          <Th>{props.t('contractTotal')}</Th><Th>{props.t('status')}</Th><th />
        </tr></thead>
        <tbody>
          {props.contracts.map(row => (
            <ContractRowView key={row.id} t={props.t} row={row} act={props.act} api={props.api} personId={props.personId} />
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** One selectable contract party: a person from the host directory, never a typed id. 一个可选合同当事方：宿主目录里的人，绝不是手填 id。 */
function PartySelect(props: {
  readonly label: string
  readonly candidates: readonly PersonRow[]
  readonly value: string
  readonly onChange: (id: string) => void
}): React.JSX.Element {
  return (
    <Field label={props.label}>
      <select value={props.value} onChange={event => props.onChange(event.target.value)}>
        {props.candidates.map(person => (
          <option key={person.id} value={person.id}>{`${person.name} · ${person.profession}`}</option>
        ))}
      </select>
    </Field>
  )
}

/**
 * The contract draft state: typed terms plus two parties chosen from the host
 * person directory. A departed person is never offered, and the directory may
 * land after this tab mounts, so the first eligible person is the fallback.
 *
 * 合同草稿状态：输入的条件，加上两名从宿主人物目录选出的当事方。离职者永远不会被提供；目录可能晚于本页签
 * 挂载，因此首位合格者作为回退。
 */
function useContractDraft(candidates: readonly PersonRow[]): {
  readonly title: string; readonly setTitle: (value: string) => void
  readonly worker: string; readonly setWorker: (id: string) => void
  readonly reviewer: string; readonly setReviewer: (id: string) => void
  readonly totalVc: string; readonly setTotalVc: (value: string) => void
  readonly workerBps: string; readonly setWorkerBps: (value: string) => void
  readonly reviewerBps: string; readonly setReviewerBps: (value: string) => void
} {
  const [title, setTitle] = useState('')
  const [workerDraft, setWorkerDraft] = useState('')
  const [reviewerDraft, setReviewerDraft] = useState('')
  const [totalVc, setTotalVc] = useState('10')
  const [workerBps, setWorkerBps] = useState('6000')
  const [reviewerBps, setReviewerBps] = useState('2000')
  const worker = workerDraft === '' ? candidates[0]?.id ?? '' : workerDraft
  const reviewer = reviewerDraft === '' ? candidates.find(person => person.id !== worker)?.id ?? worker : reviewerDraft
  return {
    title, setTitle, worker, setWorker: setWorkerDraft, reviewer, setReviewer: setReviewerDraft,
    totalVc, setTotalVc, workerBps, setWorkerBps, reviewerBps, setReviewerBps,
  }
}

/** The contract form: parties come from the person directory, terms are typed. 合同表单：当事方来自人物目录，条件手填。 */
function ContractForm(props: Pick<BookProps, 't' | 'api' | 'run'> & {
  readonly persons: readonly PersonRow[]; readonly studioId: string
}): React.JSX.Element {
  const candidates = props.persons.filter(person => !person.departed)
  const draft = useContractDraft(candidates)
  if (candidates.length === 0) return <Section title={props.t('contractCreate')}><EmptyLine text={props.t('noCandidates')} /></Section>
  const create = (): void => {
    void props.run(async () => await props.api.createContract({
      studioId: props.studioId, title: draft.title.trim(), worker: draft.worker, reviewer: draft.reviewer,
      totalVc: Math.max(1, Number(draft.totalVc) || 1),
      workerBps: Number(draft.workerBps) || 0, reviewerBps: Number(draft.reviewerBps) || 0,
    }), 'actionDone')
  }
  return (
    <Section title={props.t('contractCreate')}>
      <div className="game-row">
        <Field label={props.t('contractTitle')}><input value={draft.title} onChange={event => draft.setTitle(event.target.value)} /></Field>
        <PartySelect label={props.t('contractWorker')} candidates={candidates} value={draft.worker} onChange={draft.setWorker} />
        <PartySelect label={props.t('contractReviewer')} candidates={candidates} value={draft.reviewer} onChange={draft.setReviewer} />
      </div>
      <div className="game-row">
        <Field label={props.t('contractTotal')}><input type="number" min="1" value={draft.totalVc} onChange={event => draft.setTotalVc(event.target.value)} /></Field>
        <Field label={props.t('contractWorkerBps')}><input type="number" min="0" value={draft.workerBps} onChange={event => draft.setWorkerBps(event.target.value)} /></Field>
        <Field label={props.t('contractReviewerBps')}><input type="number" min="0" value={draft.reviewerBps} onChange={event => draft.setReviewerBps(event.target.value)} /></Field>
        <button className="game-button" onClick={create}>{props.t('create')}</button>
      </div>
    </Section>
  )
}

/** The opened book of one studio. 一个已打开的工作室簿。 */
export function StudioBook(props: BookProps & {
  readonly studioId: string; readonly detail: StudioDetail; readonly reload: () => void
}): React.JSX.Element {
  /** Run one action, refresh the panel's own facts and re-open this book. 执行一次动作，刷新面板事实并重新打开本簿。 */
  const act: StudioAct = (action, done = 'actionDone') => { void props.run(action, done).then(() => { props.reload() }) }
  return (
    <div>
      <StockView t={props.t} stock={props.detail.stock} />
      <MembersView t={props.t} members={props.detail.members} />
      <AddMemberForm t={props.t} persons={props.persons} members={props.detail.members}
        api={props.api} studioId={props.studioId} act={act} />
      <ContributeForm t={props.t} api={props.api} studioId={props.studioId} act={act} />
      <DecisionsView t={props.t} decisions={props.detail.decisions} act={act} api={props.api} />
      <ContractsView t={props.t} contracts={props.detail.contracts} act={act} api={props.api} personId={props.personId} />
      <ContractForm t={props.t} api={props.api} run={props.run} studioId={props.studioId} persons={props.persons} />
    </div>
  )
}
