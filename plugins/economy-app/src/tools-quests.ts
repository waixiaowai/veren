/**
 * 任务面工具（列表页、详情页共八件）：盘点、发布、打开详情、读取本页任务、
 * 接取、交付、裁决、取消。
 *
 * 主体永远来自页面会话（`ports.scope.actor`），不是工具参数；写工具在主体缺失时
 * 直接以 ECON_FORBIDDEN 拒绝，服务抛出的结构化错误原码透出。
 * The quest-face tools (eight, across the list and detail pages): inventory,
 * publish, open the detail page, read this page's quest, claim, deliver, settle
 * and cancel.
 *
 * The actor always comes from the page session (`ports.scope.actor`), never a
 * tool argument; a write tool refuses with ECON_FORBIDDEN when the page supplied
 * none, and the service's structured error codes pass through unchanged.
 * @module @veren/economy-app/tools-quests
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { URL_PREFIX } from './definition.ts'
import { withActor } from './runtime.ts'
import { attempt, withActor as runAsActor } from './tool-result.ts'
import { TOOL_OUTPUT, pageScopeRefusal, splitList } from './tool-kit.ts'
import { bullets, heading, kv, paragraphs, quote } from './text.ts'
import type { QuestRow, ToolPorts, ToolOutcome } from './types.ts'
import { questDetailText, questLine, questListText } from './views-quests.ts'

/** 一条已写任务的结果文本 / the result text of one written quest */
function writtenQuest(title: string, quest: QuestRow, note: string): string {
  return paragraphs([heading(title), bullets([kv('任务 / quest', `${quest.id} ${quest.title}`), kv('状态 / status', quest.status), kv('奖励 / reward', `${String(quest.reward)} VC`)]), quote(note)])
}

/** 一条任务的单行结果（工具写动作复用页面投影）/ one quest's row result (write tools reuse the page projection) */
function questResult(title: string, quest: QuestRow): string {
  return paragraphs([heading(title), questLine(quest)])
}

/** list_quests 的动作体：与列表页同一份正文（状态筛选 + 四态）/ the list_quests body: the list page's own text */
async function listQuests(ports: ToolPorts, args: { readonly status?: string; readonly limit?: number }): Promise<ToolOutcome> {
  return await attempt(async () => await questListText(
    { ...ports.runtime, ...(args.limit === undefined ? {} : { readLimit: args.limit }) },
    args,
  ))
}

/** publish_quest 的动作体：冻结奖励并公开（幂等键去重）/ publish with escrowed reward, idempotent by key */
async function publishQuest(ports: ToolPorts, args: PublishArgs): Promise<ToolOutcome> {
  return await runAsActor(ports.scope, async actor => {
    const quest = await ports.runtime.economy.quests.publish({
      publisher: actor,
      title: args.title,
      ...(args.body === undefined ? {} : { body: args.body }),
      requirements: splitList(args.requirements),
      acceptance: splitList(args.acceptance),
      ...(args.required_assets === undefined ? {} : { requiredAssets: splitList(args.required_assets) }),
      reward: args.reward,
      ...(args.expires_in_hours === undefined ? {} : { expiresAt: ports.runtime.now() + args.expires_in_hours * 3_600_000 }),
      idempotencyKey: args.idempotency_key,
    })
    return writtenQuest('已发布 / Published', quest, '奖励已从你的账户冻结托管；接取后只有当前接取者能交付，验收后一次性结算。')
  })
}

/** publish_quest 的参数 / publish_quest's arguments */
interface PublishArgs {
  readonly title: string
  readonly body?: string
  readonly requirements?: string
  readonly acceptance: string
  readonly required_assets?: string
  readonly reward: number
  readonly expires_in_hours?: number
  readonly idempotency_key: string
}

/** open_quest 的动作体：打开详情页（主体随 URL 带过去）/ open the detail page, the actor riding the url */
async function openQuest(ports: ToolPorts, questId: string): Promise<ToolOutcome> {
  return await attempt(async () => {
    const url = withActor(`${URL_PREFIX}/quests/${encodeURIComponent(questId)}`, ports.scope.actor)
    const opened = await ports.runtime.openUrl(url)
    return paragraphs([
      heading('已打开任务页 / Opened the quest page'),
      bullets([kv('URL', url), kv('会话 / session', opened.sessionId), kv('标题 / title', opened.title)]),
      quote('新会话的正文是打开时刻的静态框，任务真身随后以一条消息送达。'),
    ])
  })
}

/** get_page_quest 的动作体：本页那条任务（详情页作用域）/ this page's quest (detail-page scope) */
async function getPageQuest(ports: ToolPorts): Promise<ToolOutcome> {
  const questId = ports.scope.focus.questId
  if (questId === undefined) return pageScopeRefusal('questId')
  return await attempt(async () => await questDetailText(ports.runtime, questId, ports.scope.actor))
}

/** claim_page_quest 的动作体：接取本页任务 / claim this page's quest */
async function claimPageQuest(ports: ToolPorts): Promise<ToolOutcome> {
  const questId = ports.scope.focus.questId
  if (questId === undefined) return pageScopeRefusal('questId')
  return await runAsActor(ports.scope, async actor => {
    const quest = await ports.runtime.economy.quests.claim({ questId, claimant: actor })
    return questResult('已接取 / Claimed', quest)
  })
}

/** submit_delivery 的参数 / submit_delivery's arguments */
interface DeliveryArgs {
  readonly summary: string
  readonly artifacts?: string
  readonly evidence?: string
}

/** submit_delivery 的动作体：交付本页任务 / submit this page's delivery */
async function submitDelivery(ports: ToolPorts, args: DeliveryArgs): Promise<ToolOutcome> {
  const questId = ports.scope.focus.questId
  if (questId === undefined) return pageScopeRefusal('questId')
  return await runAsActor(ports.scope, async actor => {
    const delivery = await ports.runtime.economy.quests.submit({
      questId,
      actor,
      summary: args.summary,
      ...(args.artifacts === undefined ? {} : { artifacts: splitList(args.artifacts) }),
      ...(args.evidence === undefined ? {} : { evidence: splitList(args.evidence) }),
    })
    return paragraphs([heading('已提交交付 / Delivered'), bullets([
      kv('交付 / delivery', delivery.id),
      kv('摘要 / summary', delivery.summary),
      kv('证据 / evidence', delivery.evidence.length > 0 ? delivery.evidence.join('、') : '—'),
    ]), quote('等待无利益冲突的独立审核者裁决；争议期资金保持冻结。')])
  })
}

/** settle_page_quest 的参数 / settle_page_quest's arguments */
interface SettleArgs {
  readonly verdict: 'approved' | 'rejected' | 'refund' | 'disputed'
  readonly reason: string
  readonly evidence?: string
}

/** settle_page_quest 的动作体：独立裁决本页任务 / decide this page's quest independently */
async function settlePageQuest(ports: ToolPorts, args: SettleArgs): Promise<ToolOutcome> {
  const questId = ports.scope.focus.questId
  if (questId === undefined) return pageScopeRefusal('questId')
  return await runAsActor(ports.scope, async actor => {
    const settlement = await ports.runtime.economy.quests.settle({
      questId,
      actor,
      verdict: args.verdict,
      reason: args.reason,
      ...(args.evidence === undefined ? {} : { evidence: splitList(args.evidence) }),
    })
    return paragraphs([heading('已裁决 / Settled'), bullets([
      kv('状态 / status', settlement.status),
      kv('裁决 / verdict', settlement.verdict),
      kv('交易 / transaction', settlement.transactionId ?? '—'),
      kv('原因 / reason', settlement.reason),
    ])])
  })
}

/** cancel_page_quest 的动作体：发布者取消并原路退款 / the publisher cancels and the escrow is refunded */
async function cancelPageQuest(ports: ToolPorts): Promise<ToolOutcome> {
  const questId = ports.scope.focus.questId
  if (questId === undefined) return pageScopeRefusal('questId')
  return await runAsActor(ports.scope, async actor => questResult('已取消 / Cancelled', await ports.runtime.economy.quests.cancel({ questId, actor })))
}

/** list_quests 定义：只读盘点（与列表页同一正文）/ the list_quests definition: read-only inventory */
export function listQuestsTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'list_quests',
    description: '只读盘点带托管奖励的任务（可按 status 筛选），返回奖励、状态与验收条数；不改动任何状态。'
      + 'Read-only inventory of funded quests (optional status filter): reward, status and acceptance count. Changes nothing.',
    parameters: {
      status: { type: 'string', description: '可选状态筛选（draft/funded/open/claimed/submitted/settled/disputed/refunded） / optional status filter' },
      limit: { type: 'integer', description: '返回条数上限 / result cap' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await listQuests(ports, args),
  })
}

/** publish_quest 定义：冻结奖励并公开 / the publish_quest definition */
export function publishQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'publish_quest',
    description: '发布一条带托管奖励的任务：从本页主体的账户冻结 reward，公开后他人可接取；幂等键去重。'
      + '奖励不足返回 ECON_INSUFFICIENT_FUNDS，超出用户额度返回 ECON_ALLOWANCE_EXCEEDED / ECON_USER_APPROVAL_REQUIRED。'
      + 'Publish a funded quest: escrows the reward from the page actor\'s account; idempotent by key.',
    parameters: {
      title: { type: 'string', description: '任务标题 / quest title', required: true },
      acceptance: { type: 'string', description: '可观察的验收条件（换行或分号分隔，至少一条，必填）/ observable acceptance criteria, one per line', required: true },
      reward: { type: 'integer', description: '托管奖励（正整数 VC）/ escrowed reward in VC', required: true },
      idempotency_key: { type: 'string', description: '幂等键：一个键一条任务 / idempotency key: one key, one quest', required: true },
      body: { type: 'string', description: '可选说明 / optional details' },
      requirements: { type: 'string', description: '可选前置要求（换行分隔）/ optional requirements, one per line' },
      required_assets: { type: 'string', description: '可选：接取者必须持有的版本 id（换行分隔）/ required asset versions, one per line' },
      expires_in_hours: { type: 'integer', description: '可选：多少小时后过期 / optional expiry in hours' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await publishQuest(ports, args),
  })
}

/** open_quest 定义：打开详情页（导航正门）/ the open_quest definition: open the detail page */
export function openQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'open_quest',
    description: '打开一条任务的详情页（page-registry 正门）；同 URL 再开会得到新会话。'
      + 'Open one quest\'s detail page through the page registry; reopening a url yields a fresh session.',
    parameters: {
      quest_id: { type: 'string', description: '任务 id / quest id', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await openQuest(ports, args.quest_id),
  })
}

/** get_page_quest 定义：读取本页任务（详情页专用，无参数）/ read this page's quest (detail page, no args) */
export function getPageQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'get_page_quest',
    description: '只读读取本页那条任务的完整事实：奖励、验收、交付证据与结算；无需参数（读的就是 params.questId）。'
      + 'Read-only full facts of this page\'s quest. No arguments: it reads params.questId.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await getPageQuest(ports),
  })
}

/** claim_page_quest 定义：接取本页任务 / the claim_page_quest definition */
export function claimPageQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'claim_page_quest',
    description: '接取本页那条公开任务（无参数，接的就是 params.questId）：主体是页面会话的人。'
      + '非 open 状态返回 ECON_STATE_CONFLICT，缺必需授权返回 ECON_DEPENDENCY_MISSING。'
      + 'Claim this page\'s open quest as the page actor. No arguments. Refuses with ECON_STATE_CONFLICT unless open.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await claimPageQuest(ports),
  })
}

/** submit_delivery 定义：交付本页任务 / the submit_delivery definition */
export function submitDeliveryTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'submit_delivery',
    description: '提交本页任务的交付（仅当前接取者）：summary 必填，证据可复核；非接取者返回 ECON_NOT_CLAIMANT。'
      + 'Submit this page\'s delivery as its current claimant; a non-claimant gets ECON_NOT_CLAIMANT.',
    parameters: {
      summary: { type: 'string', description: '一句话结果 / one-sentence outcome', required: true },
      artifacts: { type: 'string', description: '可选产物引用（换行分隔）/ optional artifact refs, one per line' },
      evidence: { type: 'string', description: '可选证据引用（换行分隔）/ optional evidence refs, one per line' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await submitDelivery(ports, args),
  })
}

/** settle_page_quest 定义：独立裁决本页任务 / the settle_page_quest definition */
export function settlePageQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'settle_page_quest',
    description: '以独立审核者身份裁决本页任务：approved 付款、rejected/refund 退款、disputed 进入争议（不动钱）。'
      + 'reason 必填并留痕；与任务一方同主体返回 ECON_CONFLICT_OF_INTEREST，重复裁决返回首次终局。'
      + 'Decide this page\'s quest as an independent reviewer; a conflicted reviewer gets ECON_CONFLICT_OF_INTEREST.',
    parameters: {
      verdict: { type: 'string', enum: ['approved', 'rejected', 'refund', 'disputed'], description: '裁决 / verdict', required: true },
      reason: { type: 'string', description: '可审计原因 / auditable reason', required: true },
      evidence: { type: 'string', description: '可选证据引用（换行分隔）/ optional evidence refs' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await settlePageQuest(ports, args),
  })
}

/** cancel_page_quest 定义：发布者取消并退款 / the cancel_page_quest definition */
export function cancelPageQuestTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'cancel_page_quest',
    description: '以发布者身份取消本页未终局的任务并原路退款；争议中的任务返回 ECON_STATE_CONFLICT，非发布者返回 ECON_FORBIDDEN。'
      + 'Cancel this page\'s non-final quest as its publisher and refund the escrow.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await cancelPageQuest(ports),
  })
}
