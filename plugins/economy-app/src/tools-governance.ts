/**
 * 治理面工具（讨论页、政策页共五件）：提出变更、决定提议、应用提议、读健康、
 * 读参数。
 *
 * 协商本身不动钱：提议挂在具体版本上，对方接受后还要显式应用才写入新任务版本；
 * 政策读取只返回聚合与参数版本，本应用没有任何改余额或提额度的工具。
 * The governance-face tools (five, across the discussions and policy pages):
 * propose a change, decide a proposal, apply it, read health and read parameters.
 *
 * Negotiation moves no money by itself: a proposal is recorded against a revision,
 * the counterparty accepts, and an explicit apply writes the new quest revision;
 * the policy reads return aggregates and parameter versions only, and this app has
 * no tool that edits a balance or raises a limit.
 * @module @veren/economy-app/tools-governance
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { withActor } from './tool-result.ts'
import { TOOL_OUTPUT, optional } from './tool-kit.ts'
import { bullets, formatTime, formatVc, heading, kv, paragraphs } from './text.ts'
import type { ProposalRow, ToolPorts, ToolOutcome } from './types.ts'
import { healthBody } from './views-quests.ts'
import { parametersBody } from './views-wallet.ts'

/** 引用类型（与服务闭集一致）/ the reference kinds (the service's closed set) */
type ReferenceKind = 'quest' | 'listing' | 'order' | 'settlement'

/** 提议的模型可读结果 / one proposal's model-readable result */
function proposalText(proposal: ProposalRow): string {
  return paragraphs([heading('提议 / Proposal'), bullets([
    kv('提议 / proposal', proposal.id),
    kv('对象 / reference', `${proposal.reference_kind} ${proposal.reference_id}`),
    kv('针对版本 / revision', `v${String(proposal.revision)}`),
    kv('提议人 / proposer', proposal.proposer_id),
    kv('拟议金额 / amount', proposal.amount === null ? '—' : formatVc(proposal.amount)),
    kv('状态 / status', proposal.status),
    kv('正文 / body', proposal.body),
    kv('决定时间 / decided', formatTime(proposal.decided_at)),
  ])])
}

/** propose_change 的参数 / propose_change's arguments */
interface ProposeArgs {
  readonly reference_kind: ReferenceKind
  readonly reference_id: string
  readonly revision: number
  readonly body: string
  readonly amount?: number
}

/** propose_change 的动作体：记录提议（不动钱）/ the propose action: record the proposal (no money moves) */
async function proposeChange(ports: ToolPorts, args: ProposeArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => proposalText(await ports.runtime.economy.social.propose({
    actor,
    referenceKind: args.reference_kind,
    referenceId: args.reference_id,
    revision: args.revision,
    body: args.body,
    ...optional('amount', args.amount),
  })))
}

/** decide_proposal 的动作体：对方接受或拒绝 / the decide action: the counterparty accepts or rejects */
async function decideProposal(ports: ToolPorts, negotiationId: string, accepted: boolean): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => proposalText(await ports.runtime.economy.social.decide({
    negotiationId, actor, accepted,
  })))
}

/** apply_proposal 的动作体：已接受提议写入新版本 / the apply action: an accepted proposal writes the new revision */
async function applyProposal(ports: ToolPorts, negotiationId: string): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => {
    const quest = await ports.runtime.economy.social.apply({ negotiationId, actor })
    return paragraphs([heading('已应用 / Applied'), bullets([
      kv('任务 / quest', `${quest.id} ${quest.title}`),
      kv('新版本 / revision', `v${String(quest.revision)}`),
      kv('奖励 / reward', formatVc(quest.reward)),
      kv('状态 / status', quest.status),
    ])])
  })
}

/** get_health 定义：读聚合健康 / the get_health definition */
export function getHealthTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'get_health',
    description: '只读读取聚合健康：发行量、回收账户、任务状态计数、订单、结算奖励、争议与模型 token（未报告如实标记）。'
      + 'Read the aggregate health snapshot; unreported usage stays flagged.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await withActor(ports.scope, async () => paragraphs([
      heading('聚合健康 / Aggregate health'), healthBody(await ports.runtime.economy.policy.health()),
    ])),
  })
}

/** get_parameters 定义：读已发布参数 / the get_parameters definition */
export function getParametersTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'get_parameters',
    description: '只读读取最新已发布参数：市场手续费、生产审核费、起始预算与发布者；旧订单仍按报价快照结算。'
      + 'Read the newest published parameters; old orders keep their quote snapshot.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await withActor(ports.scope, async () => paragraphs([
      heading('已发布参数 / Published parameters'), parametersBody(await ports.runtime.economy.policy.parameters()),
    ])),
  })
}

/** propose_change 定义：提出变更 / the propose_change definition */
export function proposeChangeTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'propose_change',
    description: '针对一个经济对象的具体版本提出变更（可带拟议金额）：只记录提议，不移动任何资金；未确认的聊天不改账。'
      + 'Record a proposal against one revision (optionally a proposed amount); nothing moves until acceptance and apply.',
    parameters: {
      reference_kind: { type: 'string', enum: ['quest', 'listing', 'order', 'settlement'], description: '对象类型 / reference kind', required: true },
      reference_id: { type: 'string', description: '对象 id / reference id', required: true },
      revision: { type: 'integer', description: '针对的版本号 / the revision argued about', required: true },
      body: { type: 'string', description: '提议正文 / proposal body', required: true },
      amount: { type: 'integer', description: '可选：拟议金额 / optional proposed amount' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await proposeChange(ports, args),
  })
}

/** decide_proposal 定义：对方决定提议 / the decide_proposal definition */
export function decideProposalTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'decide_proposal',
    description: '以对方身份接受或拒绝一条提议：自己不能决定自己的提议（ECON_CONFLICT_OF_INTEREST）；已决定的返回 ECON_STATE_CONFLICT。'
      + 'Accept or reject a proposal as the counterparty; deciding one\'s own proposal is refused.',
    parameters: {
      negotiation_id: { type: 'string', description: '提议 id / proposal id', required: true },
      accepted: { type: 'boolean', description: '接受为 true，拒绝为 false / true accepts, false rejects', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await decideProposal(ports, args.negotiation_id, args.accepted),
  })
}

/** apply_proposal 定义：应用已接受提议 / the apply_proposal definition */
export function applyProposalTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'apply_proposal',
    description: '应用一条已接受的议价提议，写入新任务版本（奖励托管差额随之调整）；未接受返回 ECON_STATE_CONFLICT，非任务对象返回 ECON_STATE_CONFLICT。'
      + 'Apply an accepted quest price proposal, writing the new revision; unaccepted ones are refused.',
    parameters: {
      negotiation_id: { type: 'string', description: '提议 id / proposal id', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await applyProposal(ports, args.negotiation_id),
  })
}
