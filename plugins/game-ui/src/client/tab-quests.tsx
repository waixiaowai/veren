/**
 * The quests tab: the private quest book, the cancel entry for a taken quest, the
 * one take-and-run command, and the stop entry for every work this panel started.
 * Every refusal shows the server's own code instead of a fabricated success.
 *
 * 委托页签：私有委托簿、已接取委托的取消入口、单条接取并派发命令，以及本面板启动的每份工作的停止入口。
 * 每次拒绝都显示服务端自己的错误码，而不是伪造成功。
 *
 * @module @veren/game-ui/client/tab-quests
 */

import { useState } from 'react'
import type { GameApi } from './api.ts'
import { EmptyLine, Field, Section, Th, type PanelCopy, type RunAction } from './controls.tsx'
import type { ActiveWork, QuestRow } from './types.ts'

/** The props of the quests tab. 委托页签的 props。 */
export interface QuestsTabProps {
  readonly t: PanelCopy
  readonly quests: readonly QuestRow[]
  readonly api: GameApi
  readonly run: RunAction
  readonly personId: string
  /** The goals this panel started and can still stop. 本面板启动、仍可停止的目标。 */
  readonly activeWorks: readonly ActiveWork[]
  readonly onStartWork: (quest: QuestRow, workspace: string) => void
  readonly onStopWork: (goalId: string) => void
}

/** The goals this panel started, each with its stop entry. 本面板启动的目标，各自带停止入口。 */
function ActiveWorkList(props: {
  readonly t: PanelCopy
  readonly works: readonly ActiveWork[]
  readonly onStop: (goalId: string) => void
}): React.JSX.Element {
  if (props.works.length === 0) return <EmptyLine text={props.t('noActiveWork')} />
  return (
    <ul className="game-list">
      {props.works.map(work => (
        <li key={work.goalId} className="game-row">
          <span>{work.title}</span>
          <span className="game-muted">{work.goalId}</span>
          <button className="game-button" onClick={() => props.onStop(work.goalId)}>{props.t('stopWork')}</button>
        </li>
      ))}
    </ul>
  )
}

/** One row's action: take an open quest, cancel a taken one, or nothing. 一行的动作：接取开放委托、取消已接取委托，或什么也不做。 */
function QuestAction(props: QuestsTabProps & { readonly row: QuestRow; readonly workspace: string }): React.JSX.Element {
  if (props.row.status === 'open') {
    return <button className="game-button" onClick={() => props.onStartWork(props.row, props.workspace)}>{props.t('takeRun')}</button>
  }
  if (props.row.status !== 'taken') return <span className="game-muted">—</span>
  return (
    <button className="game-button" onClick={() => {
      void props.run(async () => await props.api.cancelQuest(props.personId, props.row.id), 'questCancelled')
    }}>{props.t('cancelQuest')}</button>
  )
}

/** The quest table with its per-row action. 委托表及其每行动作。 */
function QuestTable(props: QuestsTabProps & { readonly workspace: string }): React.JSX.Element {
  return (
    <table className="game-table">
      <thead><tr>
        <Th>{props.t('titleColumn')}</Th><Th>{props.t('profession')}</Th><Th>{props.t('difficulty')}</Th>
        <Th>{props.t('energyCost')}</Th><Th>{props.t('minCredit')}</Th><Th>{props.t('reward')}</Th>
        <Th>{props.t('status')}</Th><Th>{props.t('acceptance')}</Th><th />
      </tr></thead>
      <tbody>
        {props.quests.map(row => (
          <tr key={row.id}>
            <td>{row.title}</td><td>{row.profession}</td><td>{row.difficulty}</td>
            <td>{row.energyCost}</td><td>{row.minCredit}</td><td>{row.rewardVc}</td>
            <td>{row.status}</td><td>{row.acceptance.join(' · ')}</td>
            <td><QuestAction {...props} row={row} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The quests tab body. 委托页签主体。 */
export function QuestsTab(props: QuestsTabProps): React.JSX.Element {
  const [workspace, setWorkspace] = useState('')
  return (
    <div>
      <Section title={props.t('activeWork')}>
        <ActiveWorkList t={props.t} works={props.activeWorks} onStop={props.onStopWork} />
      </Section>
      <div className="game-row">
        <Field label={props.t('workspaceOptional')}>
          <input size={46} value={workspace} onChange={event => setWorkspace(event.target.value)} />
        </Field>
      </div>
      {props.quests.length === 0 ? <EmptyLine text={props.t('emptyQuests')} /> : (
        <QuestTable {...props} workspace={workspace.trim()} />
      )}
    </div>
  )
}
