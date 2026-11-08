/**
 * The read-only tabs: measured runs and the character's plugin-economy plan. The
 * plan lists the host base tools plus every tool and skill the character's licenses
 * grant; skills carry their source plugin and declared levels. Both tabs render
 * server facts verbatim and never write.
 *
 * 只读页签：已测量的运行与角色的插件经济计划。计划列出宿主基础工具以及角色授权授予的全部工具与技能；技能带来源
 * 插件与声明等级。两个页签都原样渲染服务端事实，从不写入。
 *
 * @module @veren/game-ui/client/tab-report
 */

import { EmptyLine, Section, Th, type PanelCopy } from './controls.tsx'
import type { MetricRow, PlanSkill, PlanView } from './types.ts'

/** The props of the metrics tab. 指标页签的 props。 */
export interface MetricsTabProps {
  readonly t: PanelCopy
  readonly metrics: readonly MetricRow[]
}

/** The props of the plan tab. 计划页签的 props。 */
export interface PlanTabProps {
  readonly t: PanelCopy
  readonly plan: PlanView | null
}

/** One comma-joined data line, or an em dash when empty. 用逗号连接的一行数据，空时显示破折号。 */
function joined(values: readonly string[]): string {
  return values.length === 0 ? '—' : values.join(' · ')
}

/** The label of one licensed skill: name, source offer, declared levels and optional facts. 一条授权技能的标签：名称、来源商品、声明等级与可选事实。 */
function skillLabel(skill: PlanSkill): string {
  const levels = Object.keys(skill.levelSteps)
  const facts = [
    skill.plugin,
    levels.length === 0 ? '' : `L${levels.sort().join('/L')}`,
    skill.budgetBp === undefined ? '' : `budget ${String(skill.budgetBp)}bp`,
    skill.checks === undefined || skill.checks.length === 0 ? '' : skill.checks.join(','),
  ].filter(part => part !== '')
  return `${skill.name} — ${facts.join(' · ')}`
}

/** The label of one license in the plan. 计划中一条授权的标签。 */
function licenseLabel(license: PlanView['licenses'][number]): string {
  const tools = license.scope.tools.map(tool => tool.name)
  return `${license.offerName}@${license.version}${tools.length === 0 ? '' : ` (${tools.join(', ')})`}`
}

/** The metrics tab body. 指标页签主体。 */
export function MetricsTab(props: MetricsTabProps): React.JSX.Element {
  if (props.metrics.length === 0) return <EmptyLine text={props.t('emptyMetrics')} />
  return (
    <table className="game-table">
      <thead><tr>
        <Th>{props.t('goalTitle')}</Th><Th>{props.t('runs')}</Th><Th>{props.t('successes')}</Th>
        <Th>{props.t('avgDuration')}</Th><Th>{props.t('avgTokens')}</Th>
      </tr></thead>
      <tbody>
        {props.metrics.map(row => (
          <tr key={row.goalTitle}>
            <td>{row.goalTitle}</td><td>{row.runs}</td><td>{row.successes}</td>
            <td>{row.averageDurationMs}</td><td>{row.averageTokens}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The plan tab body. 计划页签主体。 */
export function PlanTab(props: PlanTabProps): React.JSX.Element {
  const plan = props.plan
  if (plan === null) return <EmptyLine text={props.t('noPlan')} />
  if (plan.tools.length === 0 && plan.skills.length === 0 && plan.licenses.length === 0) {
    return <EmptyLine text={props.t('noPlan')} />
  }
  return (
    <div>
      <Section title={props.t('planTools')}><p className="game-muted">{joined(plan.tools)}</p></Section>
      <Section title={props.t('planSkills')}><p className="game-muted">{joined(plan.skills.map(skillLabel))}</p></Section>
      <Section title={props.t('planLicenses')}><p className="game-muted">{joined(plan.licenses.map(licenseLabel))}</p></Section>
      {plan.steps === undefined ? null : <Section title={props.t('planSteps')}><p className="game-muted">{joined(plan.steps)}</p></Section>}
      {plan.checks === undefined ? null : <Section title={props.t('planChecks')}><p className="game-muted">{joined(plan.checks)}</p></Section>}
      {plan.budget === undefined && plan.fingerprint === undefined ? null : (
        <Section title={props.t('planBudget')}>
          <p className="game-muted">{`${props.t('planBudget')}: ${plan.budget === undefined ? '—' : String(plan.budget)} · ${props.t('planFingerprint')}: ${plan.fingerprint ?? '—'}`}</p>
        </Section>
      )}
    </div>
  )
}
