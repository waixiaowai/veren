/**
 * The browser's one data seam for the remaining game routes.
 *
 * Every private read and every write carries `x-game-session`, the host session the
 * page was rendered for; a refusal keeps the server's stable code. The plugin
 * economy has its own seam (`plugin-gateway.ts`); this client covers the session,
 * people, quests, studios, contracts, wallet, plan, works, projects and metrics.
 *
 * 浏览器侧剩余游戏路由的唯一数据接缝。
 *
 * 每次私有读取与写入都携带 `x-game-session`——页面被渲染时所属的宿主会话；拒绝保留服务端稳定错误码。插件经济
 * 有自己的接缝（`plugin-gateway.ts`）；本客户端覆盖会话、人物、委托、工作室、合同、钱包、计划、作品、项目与指标。
 *
 * @module @veren/game-ui/client/api
 */

import type {
  CharacterState, ContractRow, MetricRow, PersonRow, PlanView, ProjectRow, QuestRow, SessionView, StartWorkResult,
  StudioDetail, StudioRow, WalletView, WorksRow,
} from './types.ts'
import { newRequestId } from './request.ts'
import { CHARACTER_PREFIX, GameTransport, RUNNER_PREFIX } from './transport.ts'

/** One game API client bound to the host session it speaks for. 绑定到它所代表的宿主会话的游戏 API 客户端。 */
export class GameApi extends GameTransport {
  /** Who this tab is, and whether it already has a character. 这个页签是谁，是否已有角色。 */
  async session(): Promise<SessionView> {
    return await this.read<SessionView>(`${CHARACTER_PREFIX}/session`)
  }

  /** The host's person directory, so no internal person id is ever typed. 宿主人物目录，任何内部 person id 都不需要手填。 */
  async persons(): Promise<readonly PersonRow[]> {
    return await this.read<readonly PersonRow[]>(`${CHARACTER_PREFIX}/persons`)
  }

  /**
   * The quest book. The route is private: naming the bound person makes each row
   * carry that character's status.
   * 委托簿。该路由是私有的：点名绑定的人才能让每行携带该角色的状态。
   * @param personId - the bound person, or the empty string for catalog fields only.
   * @returns the quest rows.
   */
  async quests(personId: string): Promise<readonly QuestRow[]> {
    const query = personId === '' ? '' : `?personId=${encodeURIComponent(personId)}`
    return await this.read<readonly QuestRow[]>(`${CHARACTER_PREFIX}/quests${query}`)
  }

  /** The caller's own run metrics. 调用方自己的运行指标。 */
  async metricsSummary(): Promise<readonly MetricRow[]> {
    return await this.read<readonly MetricRow[]>(`${CHARACTER_PREFIX}/metrics/summary`)
  }

  /** The studios the caller belongs to. 调用方所属的工作室。 */
  async studios(): Promise<readonly StudioRow[]> {
    return await this.read<readonly StudioRow[]>(`${CHARACTER_PREFIX}/studios`)
  }

  /** One studio's private book. 一个工作室的私有簿。 */
  async studioDetail(studioId: string): Promise<StudioDetail> {
    const base = `${CHARACTER_PREFIX}/studios/${encodeURIComponent(studioId)}`
    const [stock, members, decisions, contracts] = await Promise.all([
      this.read<Readonly<Record<string, number>>>(`${base}/stock`),
      this.read<readonly StudioDetail['members'][number][]>(`${base}/members`),
      this.read<readonly StudioDetail['decisions'][number][]>(`${base}/decisions`),
      this.read<readonly ContractRow[]>(`${base}/contracts`),
    ])
    return { stock, members, decisions, contracts }
  }

  /** One character's wallet. 一个角色的钱包。 */
  async wallet(personId: string): Promise<WalletView> {
    return await this.read<WalletView>(this.characterPath(personId, '/wallet'))
  }

  /** The derived execution plan of one character. 一个角色推导出的执行计划。 */
  async plan(personId: string): Promise<PlanView> {
    return await this.read<PlanView>(this.characterPath(personId, '/plan'))
  }

  /** List one character's delivered works. 列出角色的交付作品。 */
  async works(personId: string): Promise<readonly WorksRow[]> {
    return await this.read<readonly WorksRow[]>(this.characterPath(personId, '/works'))
  }

  /** List one character's projects. 列出角色的项目。 */
  async projects(personId: string): Promise<readonly ProjectRow[]> {
    return await this.read<readonly ProjectRow[]>(this.characterPath(personId, '/projects'))
  }

  /** Create the caller's own character. 创建调用方自己的角色。 */
  async createCharacter(profession: string): Promise<CharacterState> {
    return await this.write<CharacterState>(`${CHARACTER_PREFIX}/characters`, { profession, requestId: newRequestId() })
  }

  /** Rest for whole hours. 按整小时休息。 */
  async rest(personId: string, hours: number): Promise<CharacterState> {
    return await this.write<CharacterState>(this.characterPath(personId, '/rest'), { hours })
  }

  /** Take and dispatch one quest in one persistent server command. 用一条持久服务端命令接取并派发一份委托。 */
  async runQuest(questId: string, workspace: string): Promise<StartWorkResult> {
    return await this.write<StartWorkResult>(`${RUNNER_PREFIX}/quests/${encodeURIComponent(questId)}/run`, workspace === '' ? {} : { workspace })
  }

  /** Stop one in-progress goal; the runner owns the cancellation. 停止一个进行中的目标；取消归运行器所有。 */
  async stopGoal(goalId: string): Promise<unknown> {
    return await this.write<unknown>(`${RUNNER_PREFIX}/goals/${encodeURIComponent(goalId)}/stop`)
  }

  /** Cancel one quest the character already took, releasing it back to open. 取消角色已接取的委托，使其回到 open。 */
  async cancelQuest(personId: string, questId: string): Promise<unknown> {
    return await this.write<unknown>(`${this.characterPath(personId, '/quests')}/${encodeURIComponent(questId)}/cancel`)
  }

  /** Cancel one open project of the character. 取消角色的一个开放项目。 */
  async cancelProject(personId: string, projectId: string): Promise<unknown> {
    return await this.write<unknown>(`${this.characterPath(personId, '/projects')}/${encodeURIComponent(projectId)}/cancel`)
  }

  /** Create one studio owned by the caller. 创建一个属于调用方的工作室。 */
  async createStudio(name: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/studios`, { name, requestId: newRequestId() })
  }

  /** Add one person from the directory to a studio with a role. 把目录中的一个人按角色加入工作室。 */
  async addMember(studioId: string, personId: string, role: string): Promise<unknown> {
    const path = `${CHARACTER_PREFIX}/studios/${encodeURIComponent(studioId)}/members`
    return await this.write<unknown>(path, { personId, role })
  }

  /** Contribute VC from the character's wallet into one studio. 从角色钱包向工作室出资 VC。 */
  async contribute(studioId: string, amount: number): Promise<unknown> {
    const path = `${CHARACTER_PREFIX}/studios/${encodeURIComponent(studioId)}/contribute`
    return await this.write<unknown>(path, { amount, requestId: newRequestId() })
  }

  /** Create one studio contract. 创建一份工作室合同。 */
  async createContract(input: {
    readonly studioId: string; readonly title: string; readonly worker: string; readonly reviewer: string
    readonly totalVc: number; readonly workerBps: number; readonly reviewerBps: number
  }): Promise<unknown> {
    const path = `${CHARACTER_PREFIX}/studios/${encodeURIComponent(input.studioId)}/contracts`
    return await this.write<unknown>(path, { ...input, requestId: newRequestId() })
  }

  /** Fund one contract from the organizer's wallet. 由组织者钱包为一份合同注资。 */
  async fundContract(contractId: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/contracts/${encodeURIComponent(contractId)}/fund`, { requestId: newRequestId() })
  }

  /** Accept one funded contract as its worker. 以执行者身份接受一份已注资合同。 */
  async acceptContract(contractId: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/contracts/${encodeURIComponent(contractId)}/accept`)
  }

  /** Settle one accepted contract in favour of or against its worker. 结算一份已接受合同，判定执行者成败。 */
  async settleContract(contractId: string, success: boolean): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/contracts/${encodeURIComponent(contractId)}/settle`, { success, requestId: newRequestId() })
  }

  /** Cancel one studio contract; the server refunds its escrow. 取消一份工作室合同；托管资金由服务端退回。 */
  async cancelContract(contractId: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/contracts/${encodeURIComponent(contractId)}/cancel`)
  }

  /** Approve one proposed studio decision. 批准一条提议中的工作室决议。 */
  async approveDecision(studioId: string, decisionId: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/studios/${encodeURIComponent(studioId)}/decisions/${encodeURIComponent(decisionId)}/approve`)
  }

  /** Reject one proposed studio decision. 拒绝一条提议中的工作室决议。 */
  async rejectDecision(studioId: string, decisionId: string): Promise<unknown> {
    return await this.write<unknown>(`${CHARACTER_PREFIX}/studios/${encodeURIComponent(studioId)}/decisions/${encodeURIComponent(decisionId)}/reject`)
  }
}
