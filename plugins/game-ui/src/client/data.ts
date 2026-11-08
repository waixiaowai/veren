/**
 * One panel's loaded facts: the session, the host person directory, quests, metrics,
 * studios, the character's wallet/plan/works/projects. The plugin economy reads
 * through its own gateway; this file keeps the remaining game surfaces in one read
 * per refresh.
 *
 * 一个面板已加载的事实：会话、宿主人物目录、委托、指标、工作室，以及角色的钱包/计划/作品/项目。插件经济通过
 * 自己的网关读取；本文件让其余游戏界面每次刷新只读一次。
 *
 * @module @veren/game-ui/client/data
 */

import type { GameApi } from './api.ts'
import type { MetricRow, PersonRow, PlanView, ProjectRow, QuestRow, SessionView, StudioRow, WorksRow } from './types.ts'

/** Everything one panel refresh needs from the character routes. 一次面板刷新从角色路由需要的一切。 */
export interface PanelData {
  /** Who this tab is and whether it has a character. 这个页签是谁、是否已有角色。 */
  readonly session: SessionView
  /** The host person directory, used to name contract parties and members. 宿主人物目录，用于点名合同当事方与成员。 */
  readonly persons: readonly PersonRow[]
  readonly walletVc: number
  readonly plan: PlanView | null
  /** The character's delivered works. 角色的交付作品。 */
  readonly works: readonly WorksRow[]
  /** The character's projects, cancellable while open. 角色的项目，开放时可取消。 */
  readonly projects: readonly ProjectRow[]
  readonly quests: readonly QuestRow[]
  readonly metrics: readonly MetricRow[]
  readonly studios: readonly StudioRow[]
}

/** The data a panel shows while nothing has loaded yet. 尚未加载任何内容时的面板数据。 */
export const EMPTY_DATA: PanelData = {
  session: { principal: { source: '', personId: '', canActForAny: false }, character: null },
  persons: [], walletVc: 0, plan: null, works: [], projects: [], quests: [], metrics: [], studios: [],
}

/**
 * Read every fact one panel refresh needs.
 * @param api - the client bound to this panel's host session.
 * @returns the loaded panel data.
 */
export async function loadPanel(api: GameApi): Promise<PanelData> {
  const session = await api.session()
  const personId = session.principal.personId
  const [persons, quests, metrics, studios] = await Promise.all([
    api.persons(), api.quests(personId), api.metricsSummary(), api.studios(),
  ])
  const character = session.character
  if (character === null) {
    return { session, persons, walletVc: 0, plan: null, works: [], projects: [], quests, metrics, studios }
  }
  const [wallet, plan, works, projects] = await Promise.all([
    api.wallet(character.personId), api.plan(character.personId),
    api.works(character.personId), api.projects(character.personId),
  ])
  return { session, persons, walletVc: wallet.available, plan, works, projects, quests, metrics, studios }
}
