/**
 * 钱包面的模型可读正文（P-WALLET）：VC 桶、用户额度、模型 token 用量与已发布参数。
 *
 * 验收要求（AC-11）：VC 与 token 两类额度独立呈现、各自命名；AC-15：提供方未
 * 报告用量时写"未报告"，绝不伪记为零。
 * The model-readable body of the wallet page (P-WALLET): VC buckets, user
 * allowances, model-token usage and published parameters.
 *
 * Acceptance (AC-11): the VC and token limits are presented independently and
 * named as such; AC-15: when the provider reported no usage the text says "not
 * reported" and never records a fake zero.
 * @module @veren/economy-app/views-wallet
 */
import type { Actor } from '@veren/economy'
import { failed, readOr } from './read.ts'
import type { ReadResult } from './read.ts'
import { startOfDay } from './runtime.ts'
import {
  bullets, failureText, formatTime, formatTokens, formatVc, heading, kv, paragraphs, quote, unavailable,
} from './text.ts'
import type { AppRuntime, BalanceRow, BudgetViewRow, ParametersRow } from './types.ts'

/** 余额分区（VC 的可用与托管）/ the balance section (VC available and held) */
function balanceSection(result: ReadResult<BalanceRow>): string {
  if (failed(result)) return failureText('VC 余额 / VC balance', result.error)
  return paragraphs([heading('VC 余额 / VC balance'), bullets([
    kv('可用 / available', formatVc(result.value.available)),
    kv('托管 / held', formatVc(result.value.held)),
  ])])
}

/** 额度分区（VC 与 token 两类额度分开，AC-11）/ the allowance section (VC and token limits apart) */
function allowanceSection(budget: BudgetViewRow): string {
  const allowance = budget.allowance
  if (allowance === null) {
    return paragraphs([
      heading('用户额度 / Allowance'),
      kv('额度 / allowance', '未设置——自筹 / not set — self-funded'),
    ])
  }
  return paragraphs([
    heading('用户额度 / Allowance'),
    bullets([
      kv('用户 VC 上限 / VC limit', `${formatVc(allowance.vcLimit)}（单次动作上限 / per action, period ${allowance.period}）`),
      kv('模型 token 上限 / token limit', formatTokens(allowance.modelTokenLimit)),
      kv('超过即需批准 / approval above', formatVc(allowance.requiresApprovalAbove)),
      kv('额度到期 / expires', formatTime(allowance.expiresAt)),
    ]),
    quote('两类额度互不折算：VC 是承诺资金，token 是资源用量；超限返回 ECON_ALLOWANCE_EXCEEDED / ECON_TOKEN_BUDGET_EXCEEDED，不是任意换算。'),
  ])
}

/** 用量分区（四桶 + 未报告标记，AC-15）/ the usage section (four buckets plus the unreported flag) */
function usageSection(budget: BudgetViewRow): string {
  const sample = budget.usage
  if (!sample.reported) {
    return paragraphs([
      heading('模型 token 用量 / Model token usage'),
      unavailable('本周期 token 用量 / token usage this period', '提供方未报告本次用量——未知不等于零 / not reported; unknown is not zero'),
    ])
  }
  const usage = sample.usage
  const total = usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  return paragraphs([heading('模型 token 用量 / Model token usage'), bullets([
    kv('合计 / total', formatTokens(total)),
    kv('未命中输入 / uncached input', formatTokens(usage.uncachedInputTokens)),
    kv('输出（含推理）/ output (reasoning included)', formatTokens(usage.outputTokens)),
    kv('缓存读 / cache read', formatTokens(usage.cacheReadTokens)),
    kv('缓存写 / cache write', formatTokens(usage.cacheWriteTokens)),
    kv('报告状态 / reported', '已报告 / reported'),
  ])])
}

/** 参数正文（价格与限额的当前版本）/ the parameter body (the current price and limit version) */
export function parametersBody(parameters: ParametersRow): string {
  return bullets([
    kv('参数版本 / version', `v${String(parameters.version)}`),
    kv('市场手续费 / market fee', `${String(parameters.market_fee_bps)} bps`),
    kv('生产审核费 / craft review fee', formatVc(parameters.craft_review_fee)),
    kv('起始预算 / starter budget', formatVc(parameters.starter_budget)),
    kv('发布者 / published by', `${parameters.updated_by} · ${formatTime(parameters.create_time)}`),
  ])
}

/** 参数分区（价格与限额的当前版本）/ the parameter section (the current price and limit version) */
export function parametersSection(result: ReadResult<ParametersRow>): string {
  if (failed(result)) return failureText('已发布参数 / published parameters', result.error)
  return paragraphs([heading('已发布参数 / Published parameters'), parametersBody(result.value)])
}

/**
 * 钱包正文（P-WALLET）：余额、额度、用量与参数；局部读取失败只降级本区。
 * The wallet body: balance, allowance, usage and parameters; a local read
 * failure degrades only its own section.
 * @param runtime - the page runtime.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function walletText(runtime: AppRuntime, actor: Actor | undefined): Promise<string> {
  if (actor === undefined) {
    return unavailable('钱包 / wallet', '本页 URL 未提供 personId/controllerId；余额与额度按人读取，没有主体就没有事实')
  }
  const budget = await readOr(() => runtime.economy.patron.budget({
    personId: actor.personId, controllerId: actor.controllerId, since: startOfDay(runtime.now()),
  }))
  if (failed(budget)) return failureText('预算 / budget', budget.error)
  const [balance, parameters] = await Promise.all([
    readOr(() => runtime.economy.ledger.balance({ accountId: budget.value.account })),
    readOr(() => runtime.economy.policy.parameters()),
  ])
  return paragraphs([
    heading('钱包 / Wallet', 1),
    quote('只读事实面：余额、额度与用量。拨款与设限用 fund_person / set_allowance；改参数用政策页。'),
    balanceSection(balance),
    allowanceSection(budget.value),
    usageSection(budget.value),
    parametersSection(parameters),
  ])
}
