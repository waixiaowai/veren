/**
 * The character tab: who the player is, the character's attributes, skills, rest,
 * delivered works and cancellable projects, plus the create form shown only when the
 * host identity has no character yet. Equipment, inventory and crafting are gone
 * with the plugin-economy move; skills now arrive with licensed plugin versions.
 *
 * 角色页签：玩家是谁、角色属性、技能、休息、交付作品与可取消项目，以及只在宿主身份尚无角色时出现的创建表单。
 * 随插件经济改造，装备、库存与制作已移除；技能现在随已授权插件版本生效。
 *
 * @module @veren/game-ui/client/tab-character
 */

import { useState } from 'react'
import type { GameApi } from './api.ts'
import type { PanelData } from './data.ts'
import { EmptyLine, Field, Section, Th, type PanelCopy, type RunAction } from './controls.tsx'
import type { CharacterState } from './types.ts'

/** The props of the character tab. 角色页签的 props。 */
export interface CharacterTabProps {
  readonly t: PanelCopy
  readonly data: PanelData
  readonly api: GameApi
  readonly run: RunAction
}

/** The professions the quest book actually names, so the create form offers playable ones. 委托簿点名的职业，使创建表单提供可玩的选项。 */
function professionsOf(data: PanelData): readonly string[] {
  const ids = [...data.quests.map(quest => quest.profession), ...Object.keys(data.session.character?.proficiency ?? {})]
  return [...new Set(ids.filter(id => id !== ''))].sort()
}

/** The create form: the host identity is used, the profession is optional. 创建表单：使用宿主身份，职业可选。 */
function CreateCharacterForm(props: CharacterTabProps): React.JSX.Element {
  const [profession, setProfession] = useState('')
  return (
    <Section title={props.t('createCharacter')}>
      <p className="game-muted">{props.t('createHint')}</p>
      <div className="game-row">
        <Field label={props.t('professionChoose')}>
          <select value={profession} onChange={event => setProfession(event.target.value)}>
            <option value="">—</option>
            {professionsOf(props.data).map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        </Field>
        <button className="game-button" onClick={() => {
          void props.run(async () => await props.api.createCharacter(profession), 'actionDone')
        }}>{props.t('create')}</button>
      </div>
    </Section>
  )
}

/** One key/value line of the character summary. 角色摘要的一行键值。 */
function Fact(props: { readonly label: string; readonly value: string }): React.JSX.Element {
  return <div className="game-fact"><span className="game-field-label">{props.label}</span><span>{props.value}</span></div>
}

/** The attributes, proficiency, license-granted skills and wallet. Skills come from plugin licenses, never from the character row. 属性、熟练度、授权技能与钱包。技能来自插件授权，绝不来自角色行。 */
function CharacterSummary(props: {
  readonly t: PanelCopy
  readonly character: CharacterState
  readonly walletVc: number
  readonly skills: readonly string[]
}): React.JSX.Element {
  const character = props.character
  const proficiency = Object.entries(character.proficiency).map(([id, value]) => `${id} ${String(value)}`)
  return (
    <Section title={props.t('attributes')}>
      <div className="game-row">
        <Fact label={props.t('energy')} value={String(character.attributes.energy)} />
        <Fact label={props.t('focus')} value={String(character.attributes.focus)} />
        <Fact label={props.t('credit')} value={String(character.attributes.credit)} />
        <Fact label={props.t('mood')} value={String(character.attributes.mood)} />
        <Fact label={props.t('wallet')} value={`${String(props.walletVc)} ${props.t('vc')}`} />
      </div>
      <Fact label={props.t('profession')} value={character.profession} />
      <Fact label={props.t('proficiency')} value={proficiency.join(' · ') || '—'} />
      <Fact label={props.t('skills')} value={props.skills.join(' · ') || props.t('noSkills')} />
    </Section>
  )
}

/** Rest for whole hours; the server owns the energy rule. 按整小时休息；精力规则归服务端。 */
function RestForm(props: CharacterTabProps & { readonly personId: string }): React.JSX.Element {
  const [hours, setHours] = useState('1')
  const parsed = Math.min(24, Math.max(1, Number(hours) || 1))
  return (
    <Section title={props.t('rest')}>
      <div className="game-row">
        <Field label={props.t('hours')}>
          <input type="number" min="1" max="24" value={hours} onChange={event => setHours(event.target.value)} />
        </Field>
        <button className="game-button" onClick={() => { void props.run(async () => await props.api.rest(props.personId, parsed), 'actionDone') }}>
          {props.t('restAction')}
        </button>
      </div>
    </Section>
  )
}

/** The delivered works of the character. 角色的交付作品。 */
function WorksView(props: { readonly t: PanelCopy; readonly works: PanelData['works'] }): React.JSX.Element {
  return (
    <Section title={props.t('works')}>
      {props.works.length === 0 ? <EmptyLine text={props.t('noWorks')} /> : (
        <ul className="game-list">
          {props.works.map(work => (
            <li key={work.id} className="game-row">
              <span>{work.title}</span>
              <span className="game-muted">{work.workspace}</span>
              <span className="game-muted">{work.evidence.join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/** The character's projects, with a cancel entry while a project is still open. 角色的项目，项目仍开放时带取消入口。 */
function ProjectsView(props: {
  readonly t: PanelCopy
  readonly projects: PanelData['projects']
  readonly personId: string
  readonly api: GameApi
  readonly run: RunAction
}): React.JSX.Element {
  return (
    <Section title={props.t('projects')}>
      {props.projects.length === 0 ? <EmptyLine text={props.t('noProjects')} /> : (
        <table className="game-table">
          <thead><tr>
            <Th>{props.t('titleColumn')}</Th><Th>{props.t('status')}</Th><Th>{props.t('workspaceOptional')}</Th><th />
          </tr></thead>
          <tbody>
            {props.projects.map(project => (
              <tr key={project.id}>
                <td>{project.title}</td><td>{project.status}</td><td>{project.workspace}</td>
                <td>
                  {project.status === 'open' ? (
                    <button className="game-button" onClick={() => {
                      void props.run(async () => await props.api.cancelProject(props.personId, project.id), 'projectCancelled')
                    }}>{props.t('cancelProject')}</button>
                  ) : <span className="game-muted">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

/** The skill labels the character's licenses grant, with their source offer and declared levels. 角色授权授予的技能标签，带来源商品与声明等级。 */
function skillLabelsOf(data: PanelData): readonly string[] {
  return (data.plan?.skills ?? []).map(skill => {
    const levels = Object.keys(skill.levelSteps)
    return `${skill.name} @ ${skill.plugin}${levels.length === 0 ? '' : ` (L${levels.sort().join('/L')})`}`
  })
}

/** The character tab body. 角色页签主体。 */
export function CharacterTab(props: CharacterTabProps): React.JSX.Element {
  const character = props.data.session.character
  if (character === null) return <CreateCharacterForm {...props} />
  return (
    <div>
      <CharacterSummary t={props.t} character={character} walletVc={props.data.walletVc} skills={skillLabelsOf(props.data)} />
      <RestForm {...props} personId={character.personId} />
      <WorksView t={props.t} works={props.data.works} />
      <ProjectsView t={props.t} projects={props.data.projects} personId={character.personId} api={props.api} run={props.run} />
    </div>
  )
}
