/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 任务面的两页：任务列表（P-QUEST，比较奖励/成本/验收）与任务详情
 * （P-QUEST-DETAIL，证据、验收、退款与争议）。
 * The quest face's two pages: the list (P-QUEST, comparing reward/cost/acceptance)
 * and the detail page (P-QUEST-DETAIL: evidence, acceptance, refund and dispute).
 * @module @veren/economy-app/pages-quests
 */
import type { ComponentPageMeta, PageFC, PageParams } from '@veren/prompt-page'
import { QUEST_DETAIL_URL, QUESTS_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { QUEST_DETAIL_TOOLS, QUEST_LIST_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { questDetailText, questListText } from './views-quests.ts'

/** 任务列表组件体（一次性渲染）/ the quest list body */
export const QuestListPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of QUEST_LIST_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:quests:first-screen', scope, async () => await questListText(runtime, props))
  return (
    <PageFrame
      title="任务列表 / Quests"
      summary="比较奖励、成本与验收：奖励已托管，接取后只有当前接取者能交付，验收由无利益冲突的独立审核者裁决。"
      tools={QUEST_LIST_TOOLS}
      notes={[
        '发布即冻结奖励：publish_quest 从本页主体账户托管 reward，幂等键去重',
        'URL 的 ?status= 是唯一筛选：非法值如实报"筛选无效"，合法但无命中报"筛选无结果"',
        '打开任务详情用 open_quest，主体随 URL 带到详情页；详情页才有接取/交付/裁决/取消',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 任务列表契约面 / the quest list's contract face */
export const QuestListMeta: ComponentPageMeta = {
  name: 'quests',
  url: QUESTS_URL,
  description: '任务列表：按状态盘点带托管奖励的任务，比较奖励、验收条件与状态',
  writes: true,
  instructions: '这是任务列表页。首屏以一条消息送达：每条任务带 id、标题、已托管奖励、状态、验收条数与首条验收、截止时间。'
    + '盘点/询问用 economy__list_quests（可带 status 筛选）后回答；发布用 economy__publish_quest（title/acceptance/reward/'
    + 'idempotency_key 必填，奖励从本页主体账户冻结托管）；打开某条任务用 economy__open_quest（打开详情页，主体随 URL 带过去）。'
    + '写工具的行为主体来自 URL 查询串 personId/controllerId，缺主体时以 ECON_FORBIDDEN 拒绝——如实告知用户从带主体的入口打开。'
    + '发布前先读验收条件：验收必须可观察；奖励不足返回 ECON_INSUFFICIENT_FUNDS，超用户额度返回 ECON_ALLOWANCE_EXCEEDED。'
    + '四态：ready 数据行；no data 尚无任务（给发布入口）；filter matched nothing 筛选无结果（与空分开）；'
    + 'unavailable / failed 给原因并保留筛选。正文是打开时刻的静态框，数据随后送达。',
  instanceTitle: () => '任务列表',
}

/** 任务详情页的路径参数 / the quest detail page's path params */
type QuestDetailProps = PageParams & { readonly questId: string }

/** 任务详情组件体（一次性渲染）/ the quest detail body */
export const QuestDetailPage: PageFC<QuestDetailProps> = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of QUEST_DETAIL_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:quest:first-screen', scope, async () => await questDetailText(runtime, props.questId, scope.actor))
  return (
    <PageFrame
      title={`任务 ${props.questId} / Quest ${props.questId}`}
      summary="本页只处理 URL 里这一条任务：先读奖励、验收与状态，再按状态接取、交付、裁决或取消。"
      tools={QUEST_DETAIL_TOOLS}
      notes={[
        '读本页任务用 get_page_quest（无参数，读的就是 params.questId）',
        '接取与交付的主体是页面会话的人；settle_page_quest 需独立审核者，自审会返回 ECON_CONFLICT_OF_INTEREST',
        '取消只对未终局任务有效，退款原路返回；争议期的取消返回 ECON_STATE_CONFLICT',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 任务详情契约面 / the quest detail's contract face */
export const QuestDetailMeta: ComponentPageMeta<QuestDetailProps> = {
  name: 'quest',
  url: QUEST_DETAIL_URL,
  description: '任务详情：读取本页任务的奖励、验收、交付证据与结算，并接取/交付/裁决/取消',
  writes: true,
  instructions: '这是任务详情页，只处理 params.questId 指定的这一条任务——这一页只干这一件事。'
    + '首屏以一条消息送达：奖励、状态、发布者与接取者、验收条件、前置要求、交付证据与结算；动作建议按主体与状态给出。'
    + '读取用 economy__get_page_quest（无参数）；接取用 economy__claim_page_quest（无参数，非 open 返回 ECON_STATE_CONFLICT）；'
    + '交付用 economy__submit_delivery（summary 必填，证据可复核；非接取者返回 ECON_NOT_CLAIMANT）；'
    + '裁决用 economy__settle_page_quest（独立审核者，approved/rejected/refund/disputed + reason）；'
    + '取消用 economy__cancel_page_quest（仅发布者）。写主体来自 URL 查询串，不是参数——模型无法替别人动钱。'
    + '做不下去用 economy__propose_change 与对方协商，或取消退款；绝不无声悬置。'
    + '四态：ready 数据行；no data 尚无论述（如尚未交付/尚未结算）；unavailable 主体缺失或该区不可用；'
    + 'failed 读取失败给原因。正文是打开时刻的静态框，数据随后送达。',
  instanceTitle: params => `任务 #${params.questId}`,
}
