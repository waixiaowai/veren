/**
 * The two studio actions a owner needs besides contracts: add one person from the
 * host directory as a member, and contribute VC into the studio's shared account.
 * Both refresh the open book after the server answers.
 *
 * 除合同外，属主需要的两项工作室动作：把宿主目录中的一个人加为成员，以及向工作室共享账户出资 VC。
 * 两者都在服务端答复后刷新已打开的簿。
 *
 * @module @veren/game-ui/client/studio-members
 */

import { useState } from 'react'
import type { GameApi } from './api.ts'
import { EmptyLine, Field, Section, type PanelCopy } from './controls.tsx'
import type { MemberRow, PersonRow } from './types.ts'
import type { StudioAct } from './studio-book.tsx'

/** The roles the server accepts for a new studio member. 服务端接受的新工作室成员角色。 */
const ROLES = ['worker', 'reviewer', 'member'] as const

/** One accepted role token. 一个被接受的角色标记。 */
type Role = (typeof ROLES)[number]

/** The copy of one role token. 一个角色标记的文案。 */
function roleLabel(t: PanelCopy, role: Role): string {
  if (role === 'worker') return t('roleWorker')
  return role === 'reviewer' ? t('roleReviewer') : t('roleMember')
}

/** The props of the add-member form. 加成员表单的 props。 */
export interface AddMemberProps {
  readonly t: PanelCopy
  readonly persons: readonly PersonRow[]
  readonly members: readonly MemberRow[]
  readonly api: GameApi
  readonly studioId: string
  readonly act: StudioAct
}

/** Add one directory person to the studio; the owner picks, never types, the id. 把目录中的人加入工作室；属主只选不填 id。 */
export function AddMemberForm(props: AddMemberProps): React.JSX.Element {
  const candidates = props.persons.filter(person => !person.departed && !props.members.some(member => member.personId === person.id))
  const [draft, setDraft] = useState('')
  const [role, setRole] = useState<Role>('member')
  if (candidates.length === 0) return <Section title={props.t('addMember')}><EmptyLine text={props.t('noNewMembers')} /></Section>
  /** The directory may land after this tab mounts, so the first candidate is the fallback. 目录可能晚于本页签挂载，故首位候选人作为回退。 */
  const personId = draft === '' ? candidates[0]?.id ?? '' : draft
  return (
    <Section title={props.t('addMember')}>
      <div className="game-row">
        <Field label={props.t('member')}>
          <select value={personId} onChange={event => setDraft(event.target.value)}>
            {candidates.map(person => <option key={person.id} value={person.id}>{`${person.name} · ${person.profession}`}</option>)}
          </select>
        </Field>
        <Field label={props.t('role')}>
          <select value={role} onChange={event => {
            const next = ROLES.find(candidate => candidate === event.target.value)
            if (next !== undefined) setRole(next)
          }}>
            {ROLES.map(candidate => <option key={candidate} value={candidate}>{roleLabel(props.t, candidate)}</option>)}
          </select>
        </Field>
        <button className="game-button" onClick={() => {
          props.act(async () => await props.api.addMember(props.studioId, personId, role))
        }}>{props.t('addMember')}</button>
      </div>
    </Section>
  )
}

/** The props of the contribute form. 出资表单的 props。 */
export interface ContributeProps {
  readonly t: PanelCopy
  readonly api: GameApi
  readonly studioId: string
  readonly act: StudioAct
}

/** Contribute VC from the character's wallet into the studio. 从角色钱包向工作室出资 VC。 */
export function ContributeForm(props: ContributeProps): React.JSX.Element {
  const [amount, setAmount] = useState('10')
  return (
    <Section title={props.t('contribute')}>
      <div className="game-row">
        <Field label={props.t('amount')}>
          <input type="number" min="1" value={amount} onChange={event => setAmount(event.target.value)} />
        </Field>
        <button className="game-button" onClick={() => {
          props.act(async () => await props.api.contribute(props.studioId, Math.max(1, Number(amount) || 1)))
        }}>{props.t('contributeAction')}</button>
      </div>
    </Section>
  )
}
