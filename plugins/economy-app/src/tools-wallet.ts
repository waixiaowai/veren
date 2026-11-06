/**
 * 钱包面工具（钱包页共四件）：读预算、设用户额度、给个人拨款、记录模型用量。
 *
 * 资金流出方永远是页面会话的主体：拨款把钱从主体账户转给目标人，模型无法指定
 * 付款人；VC 与 token 两类额度分开设置、分开拒绝。
 * The wallet-face tools (four, on the wallet page): read the budget, set a user
 * allowance, fund a person and record model usage.
 *
 * The money source is always the page session's actor: funding moves money from
 * the actor's account to the target person, and a model cannot name the payer; the
 * VC and token limits are set and refused independently.
 * @module @veren/economy-app/tools-wallet
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { usageFromHost } from '@veren/economy-domain'
import type { BudgetPeriod } from '@veren/economy-domain'
import { refusal, withActor } from './tool-result.ts'
import { TOOL_OUTPUT, optional } from './tool-kit.ts'
import { bullets, formatTime, formatVc, heading, kv, paragraphs } from './text.ts'
import type { AllowanceRow, ReceiptRow, ToolPorts, ToolOutcome, UsageRow } from './types.ts'
import { walletText } from './views-wallet.ts'

/** 额度的模型可读结果 / one allowance's model-readable result */
function allowanceText(allowance: AllowanceRow): string {
  return paragraphs([heading('额度已保存 / Allowance saved'), bullets([
    kv('额度 / allowance', allowance.id),
    kv('人 / person', allowance.person_id),
    kv('用户 / user', allowance.user_id),
    kv('VC 上限 / VC limit', formatVc(allowance.vc_limit)),
    kv('token 上限 / token limit', `${allowance.model_token_limit.toLocaleString('en-US')} tokens`),
    kv('超过即需批准 / approval above', formatVc(allowance.requires_approval_above)),
    kv('周期 / period', allowance.period),
    kv('到期 / expires', formatTime(allowance.expires_at)),
  ])])
}

/** 转账收据的模型可读结果 / one transfer receipt's model-readable result */
function receiptText(receipt: ReceiptRow): string {
  const balances = receipt.balances.map(balance => `${balance.accountId}：可用 ${formatVc(balance.available)} / 托管 ${formatVc(balance.held)}`)
  return paragraphs([heading('已拨款 / Funded'), bullets([
    kv('交易 / transaction', receipt.transactionId),
    kv('业务键 / business key', receipt.businessKey),
    ...balances.map(balance => `- ${balance}`),
  ])])
}

/** 用量的模型可读结果 / one usage aggregate's model-readable result */
function usageText(usage: UsageRow): string {
  return paragraphs([heading('用量已记录 / Usage recorded'), bullets([
    kv('记录 / usage', usage.id),
    kv('会话 / session', usage.session_id),
    kv('报告状态 / reported', usage.reported ? '已报告 / reported' : '未报告 / not reported'),
    kv('未命中输入 / uncached input', usage.uncached_input_tokens.toLocaleString('en-US')),
    kv('输出 / output', usage.output_tokens.toLocaleString('en-US')),
  ])])
}

/** set_allowance 的参数 / set_allowance's arguments */
interface AllowanceArgs {
  readonly person_id: string
  readonly person_controller_id: string
  readonly vc_limit: number
  readonly model_token_limit: number
  readonly requires_approval_above: number
  readonly period: BudgetPeriod
  readonly expires_in_hours?: number
}

/** set_allowance 的动作体：授权用户 = 本页主体 / the allowance action: the granting user is the page actor */
async function setAllowance(ports: ToolPorts, args: AllowanceArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => allowanceText(await ports.runtime.economy.patron.setAllowance({
    userId: actor.personId,
    userControllerId: actor.controllerId,
    personId: args.person_id,
    personControllerId: args.person_controller_id,
    vcLimit: args.vc_limit,
    modelTokenLimit: args.model_token_limit,
    requiresApprovalAbove: args.requires_approval_above,
    period: args.period,
    ...optional('expiresAt', args.expires_in_hours === undefined
      ? undefined : ports.runtime.now() + args.expires_in_hours * 3_600_000),
  })))
}

/** fund_person 的参数 / fund_person's arguments */
interface FundArgs {
  readonly person_id: string
  readonly person_controller_id: string
  readonly amount: number
  readonly idempotency_key: string
}

/** fund_person 的动作体：从主体账户转给目标人 / the funding action: from the actor's account to the person */
async function fundPerson(ports: ToolPorts, args: FundArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => receiptText(await ports.runtime.economy.patron.fund({
    userId: actor.personId,
    userControllerId: actor.controllerId,
    personId: args.person_id,
    personControllerId: args.person_controller_id,
    amount: args.amount,
    idempotencyKey: args.idempotency_key,
  })))
}

/** record_usage 的参数 / record_usage's arguments */
interface UsageArgs {
  readonly reported: boolean
  readonly uncached_input_tokens?: number
  readonly output_tokens?: number
  readonly cache_read_tokens?: number
  readonly cache_write_tokens?: number
  readonly quest_id?: string
}

/** record_usage 的动作体：未报告就标记未报告，不伪记零 / record honestly; an unreported call stays unreported */
async function recordUsage(ports: ToolPorts, args: UsageArgs, sessionId: string | undefined): Promise<ToolOutcome> {
  if (args.reported && sessionId === undefined) {
    return refusal('economy/session-required', '记录已报告的用量需要会话 id（页面会话会自动提供）。/ a reported usage needs a session id.')
  }
  return await withActor(ports.scope, async actor => usageText(await ports.runtime.economy.patron.recordUsage({
    personId: actor.personId,
    sessionId: sessionId ?? 'page-session',
    ...optional('questId', args.quest_id),
    reported: args.reported,
    usage: usageFromHost({
      uncachedInputTokens: args.uncached_input_tokens ?? 0,
      outputTokens: args.output_tokens ?? 0,
      cacheReadTokens: args.cache_read_tokens ?? 0,
      cacheWriteTokens: args.cache_write_tokens ?? 0,
    }),
  })))
}

/** get_budget 定义：读取预算与用量 / the get_budget definition */
export function getBudgetTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'get_budget',
    description: '只读读取本页主体的钱包事实：VC 可用/托管、用户 VC 与 token 两类额度、本周期用量（未报告写未报告）。'
      + 'Read-only wallet facts of the page actor: VC buckets, both allowance kinds and this period\'s usage.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await withActor(ports.scope, async actor => await walletText(ports.runtime, actor)),
  })
}

/** set_allowance 定义：用户设额度 / the set_allowance definition */
export function setAllowanceTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'set_allowance',
    description: '以本页授权用户身份给某个设置 VC 与模型 token 两类上限（超过阈值需用户批准）；授权用户 = 页面主体，不能替别人设额度。'
      + 'Set both limits for one person as the page\'s granting user; the user is the page actor, never a parameter.',
    parameters: {
      person_id: { type: 'string', description: '被授权的个人 id / the person receiving the budget', required: true },
      person_controller_id: { type: 'string', description: '被授权人的控制主体 / that person\'s controller', required: true },
      vc_limit: { type: 'integer', description: '单次动作 VC 上限 / VC ceiling per action', required: true },
      model_token_limit: { type: 'integer', description: '周期模型 token 上限 / token ceiling per period', required: true },
      requires_approval_above: { type: 'integer', description: '超过该金额需用户批准 / approval threshold', required: true },
      period: { type: 'string', enum: ['task', 'day', 'month'], description: '额度周期 / the budget period', required: true },
      expires_in_hours: { type: 'integer', description: '可选：多少小时后过期 / optional expiry in hours' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await setAllowance(ports, args),
  })
}

/** fund_person 定义：从主体账户拨款 / the fund_person definition */
export function fundPersonTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'fund_person',
    description: '把 VC 从本页主体账户转给一个人（幂等键去重）：付款人固定是页面主体，模型不能指定付款人；余额不足返回 ECON_INSUFFICIENT_FUNDS。'
      + 'Transfer VC from the page actor to one person; the payer is fixed to the actor.',
    parameters: {
      person_id: { type: 'string', description: '收款人 id / recipient person id', required: true },
      person_controller_id: { type: 'string', description: '收款人的控制主体 / the recipient\'s controller', required: true },
      amount: { type: 'integer', description: '转账金额（正整数 VC）/ amount in VC', required: true },
      idempotency_key: { type: 'string', description: '幂等键：一个键一笔转账 / idempotency key', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await fundPerson(ports, args),
  })
}

/** record_usage 定义：记录模型用量归集 / the record_usage definition */
export function recordUsageTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'record_usage',
    description: '记录一次模型用量归集（四桶 token）：主体固定是页面主体；提供方未报告时 reported=false，不要把未知伪记为零。'
      + 'Record one model-usage aggregate; the actor is the page actor and unreported usage stays unreported.',
    parameters: {
      reported: { type: 'boolean', description: '提供方是否报告了用量 / whether the provider reported usage', required: true },
      uncached_input_tokens: { type: 'integer', description: '未命中输入 token / uncached input tokens' },
      output_tokens: { type: 'integer', description: '输出 token（含推理）/ output tokens (reasoning included)' },
      cache_read_tokens: { type: 'integer', description: '缓存读 token / cache-read tokens' },
      cache_write_tokens: { type: 'integer', description: '缓存写 token / cache-write tokens' },
      quest_id: { type: 'string', description: '可选：关联任务 id / optional related quest id' },
    },
    output: TOOL_OUTPUT,
    execute: async (args, exec) => await recordUsage(ports, args, exec.agent?.session.header.id),
  })
}
