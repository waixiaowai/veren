/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 治理面的两页：讨论（P-FORUM，围绕经济对象讨论并生成确认请求）与政策
 * （P-POLICY，参数、风险与聚合健康）。
 * The governance face's two pages: discussions (P-FORUM) and policy (P-POLICY).
 * @module @veren/economy-app/pages-governance
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { FORUM_URL, POLICY_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { FORUM_TOOLS, POLICY_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { forumText, policyText } from './views-governance.ts'

/** 讨论页组件体（一次性渲染）/ the discussion body */
export const ForumPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of FORUM_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:forum:first-screen', scope, async () => await forumText(runtime, props))
  return (
    <PageFrame
      title="讨论与协商 / Discussions"
      summary="围绕经济对象讨论：提议挂在具体版本上，对方接受并显式应用后才产生正式新版本——聊天本身不改账。"
      tools={FORUM_TOOLS}
      notes={[
        '用 ?referenceKind=quest|listing&referenceId=<id>&revision=<n> 打开具体讨论对象',
        'propose_change 记录提议；decide_proposal 由对方决定；apply_proposal 才写入新版本',
        '未确认的聊天不改任何账目，也不扣款',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 讨论页契约面 / the discussion page's contract face */
export const ForumMeta: ComponentPageMeta = {
  name: 'forum',
  url: FORUM_URL,
  description: '讨论与协商：围绕任务或资产讨论，接受后生成正式版本',
  writes: true,
  instructions: '这是讨论页。首屏以一条消息送达：URL 里讨论对象的当前事实（任务：标题、版本、状态、奖励；资产：标题、固定版本、售价）；'
    + '未指定 referenceId 时如实说"尚无数据"，不要编造对象。正文给出"提议→对方接受→显式应用"的流程与权利边界。'
    + '提出变更用 economy__propose_change（reference_kind/reference_id/revision/body 必填，可带拟议金额）；'
    + '决定用 economy__decide_proposal（自己不能决定自己的提议，返回 ECON_CONFLICT_OF_INTEREST）；'
    + '应用用 economy__apply_proposal（只对已接受的议价提议生效，写入新任务版本并调整托管差额）。'
    + '铁律：讨论不直接改账，确认才产生新版本；未确认的聊天不得承诺成交。'
    + '四态：ready 数据行；no data 未指定讨论对象；unavailable 引用类型没有读取面；failed 给原因。',
  instanceTitle: () => '讨论',
}

/** 政策页组件体（一次性渲染）/ the policy body */
export const PolicyPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of POLICY_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:policy:first-screen', scope, async () => await policyText(runtime))
  return (
    <PageFrame
      title="政策与健康 / Policy and health"
      summary="运营参数与聚合健康：参数是版本化行，旧订单仍按报价快照结算；本页只读，没有改余额的入口。"
      tools={POLICY_TOOLS}
      notes={[
        'get_health 返回聚合：发行、回收、任务状态计数、订单、结算奖励、争议与 token（未报告如实标记）',
        'get_parameters 返回最新参数版本，不返回私有流水',
        '本页没有写工具：本应用不提供改余额或提额度的能力',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 政策页契约面 / the policy page's contract face */
export const PolicyMeta: ComponentPageMeta = {
  name: 'policy',
  url: POLICY_URL,
  description: '政策与健康：已发布参数、风险与聚合运营指标',
  instructions: '这是政策页（只读）。首屏以一条消息送达：聚合健康（发行总量、回收账户、任务状态计数、已授权订单、关联成交、'
    + '已结算奖励、争议、模型 token 与未报告调用数）与已发布参数（版本、市场手续费 bps、生产审核费、起始预算、发布者）。'
    + '读健康用 economy__get_health；读参数用 economy__get_parameters。本页没有写工具：本应用不提供直接改余额或提额度的能力，'
    + '风险处置与调参走服务侧的版本化接口并由运营者双人复核。'
    + '聚合指标不返回私有流水；未报告用量写"未报告"，未知不当作零。'
    + '四态：ready 数据行；no data 尚无成交/争议（零是事实，不是失败）；unavailable 用量未报告；failed 给原因。',
  instanceTitle: () => '政策',
}
