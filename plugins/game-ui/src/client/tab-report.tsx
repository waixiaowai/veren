/**
 * The read-only tabs: measured runs and the derived execution plan of the current
 * character. The plan renders the plugin-economy shape (tools, skills with their
 * source plugins, steps, checks, budget and fingerprint) and falls back to the
 * pre-C2 asset shape until the route switches. Both tabs render server facts
 * verbatim and never write.
 *
 * 只读页签：已测量的运行与当前角色推导出的执行计划。计划渲染插件经济形状（工具、带来源插件的技能、步骤、
 * 检查项、预算与指纹），并在路由切换前回退到 C2 之前的资产形状。两个页签都原样渲染服务端事实，从不写入。
 *
 * @module @veren/game-ui/client/tab-report
 */

import { EmptyLine, Section, Th, type PanelCopy } from './controls.tsx'
import type { MetricRow, PlanSkill, PlanTool, PlanView } from './types.ts'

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

/** The label of one plan tool, from either wire spelling. 计划工具的标签，两种线上写法都支持。 */
function toolLabel(tool: string | PlanTool): string {
  return typeof tool === 'string' ? tool : `${tool.name}${tool.plugin === undefined ? '' : ` (${tool.plugin})`}`
}

/** The label of one plan skill, with its source plugin and level. 计划技能的标签，带来源插件与等级。 */
function skillLabel(skill: PlanSkill): string {
  const name = skill.name ?? skill.id
  const plugin = skill.plugin === undefined ? '' : ` @ ${skill.plugin}`
  const level = skill.level === undefined ? '' : ` L${String(skill.level)}`
  return `${name}${plugin}${level}`
}

/** The budget number under either wire name. 两种线上字段名下的预算数字。 */
function budgetOf(plan: PlanView): number {
  return plan.budget ?? plan.tokenBudget ?? 0
}

/** Whether this plan is already the plugin-economy shape. 该计划是否已是插件经济形状。 */
function isPluginPlan(plan: PlanView): boolean {
  return plan.tools !== undefined || plan.skills !== undefined || plan.fingerprint !== undefined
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

/** The plugin-economy plan shape. 插件经济形状的计划。 */
function PluginPlan(props: { readonly t: PanelCopy; readonly plan: PlanView }): React.JSX.Element {
  const plan = props.plan
  return (
    <div>
      <Section title={`${props.t('planBudget')}: ${String(budgetOf(plan))} · ${props.t('profession')}: ${plan.profession}`}>
        {plan.energyCost === undefined ? null : <p className="game-muted">{`${props.t('planEnergy')}: ${String(plan.energyCost)}`}</p>}
      </Section>
      <Section title={props.t('planSteps')}><p className="game-muted">{joined(plan.steps)}</p></Section>
      <Section title={props.t('planTools')}><p className="game-muted">{joined((plan.tools ?? []).map(toolLabel))}</p></Section>
      <Section title={props.t('planSkills')}><p className="game-muted">{joined((plan.skills ?? []).map(skillLabel))}</p></Section>
      <Section title={props.t('planChecks')}><p className="game-muted">{joined(plan.checks ?? [])}</p></Section>
      <Section title={props.t('planFingerprint')}><p className="game-muted">{plan.fingerprint ?? '—'}</p></Section>
    </div>
  )
}

/** The pre-C2 asset plan shape, kept as a fallback until the route switches. C2 之前的资产形状，路由切换前回退用。 */
function LegacyPlan(props: { readonly t: PanelCopy; readonly plan: PlanView }): React.JSX.Element {
  const plan = props.plan
  const assets = (plan.assets ?? []).map(asset => `${asset.label} [${asset.slot}] ${String(asset.durability)}${asset.capability === undefined ? '' : ` (${asset.capability})`}`)
  const refused = (plan.refused ?? []).map(item => `${item.label}: ${item.reason}`)
  return (
    <div>
      <Section title={`${props.t('planBudget')}: ${String(budgetOf(plan))} · ${props.t('profession')}: ${plan.profession}`}>
        <p className="game-muted">{`${props.t('planEnergy')}: ${String(plan.energyCost ?? 0)}`}</p>
      </Section>
      <Section title={props.t('planSteps')}><p className="game-muted">{joined(plan.steps)}</p></Section>
      <Section title={props.t('planAssets')}><p className="game-muted">{joined(assets)}</p></Section>
      <Section title={props.t('planRefused')}><p className="game-muted">{joined(refused)}</p></Section>
      <Section title={props.t('planRisks')}><p className="game-muted">{joined(plan.risksRemoved ?? [])}</p></Section>
      <Section title={props.t('planChecks')}><p className="game-muted">{joined(plan.checks ?? [])}</p></Section>
    </div>
  )
}

/** The plan tab body. 计划页签主体。 */
export function PlanTab(props: PlanTabProps): React.JSX.Element {
  if (props.plan === null) return <EmptyLine text={props.t('noPlan')} />
  return isPluginPlan(props.plan) ? <PluginPlan t={props.t} plan={props.plan} /> : <LegacyPlan t={props.t} plan={props.plan} />
}
