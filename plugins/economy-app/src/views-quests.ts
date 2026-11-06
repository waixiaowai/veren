/**
 * 任务面的模型可读正文：经济首页（P-HOME）、任务列表（P-QUEST）、任务详情
 * （P-QUEST-DETAIL）。每个分区都把四态说清楚：ready 由数据行表达，no data /
 * filter matched nothing / unavailable / failed 各有固定措辞。
 *
 * 验收要求（AC-08）：奖励、验收条件与状态在任何任务视图里都清晰可见。
 * The model-readable bodies of the quest face: the home page (P-HOME), the quest
 * list (P-QUEST) and the quest detail page (P-QUEST-DETAIL). Every section states
 * the four states: ready is carried by data rows, while no data / filter matched
 * nothing / unavailable / failed each keep their own fixed wording.
 *
 * Acceptance (AC-08): reward, acceptance criteria and status stay clear in every
 * quest view.
 * @module @veren/economy-app/views-quests
 */
import type { Actor } from '@veren/economy'
import { QUEST_STATUSES } from '@veren/economy-domain'
import type { QuestStatus } from '@veren/economy-domain'
import { PAGE_URLS } from './definition.ts'
import { failed, readOr } from './read.ts'
import type { ReadResult } from './read.ts'
import { startOfDay, textParam, withActor } from './runtime.ts'
import {
  bullets, failureText, filteredEmpty, formatTime, formatTokens, formatVc, heading, kv, noData, paragraphs, quote,
  statusOf, unavailable,
} from './text.ts'
import type { AppRuntime, BalanceRow, BudgetViewRow, DeliveryRow, HealthRow, QuestRow, SettlementRow } from './types.ts'

/** 任务状态筛选的合法值（闭集校验，非法值不猜）/ the valid status filter (closed-set validated, never guessed) */
const STATUSES: readonly string[] = QUEST_STATUSES

/** 状态筛选：空 = 全部；非法 = 只回显非法值 / the status filter: absent = all, invalid = echo only */
function statusFilterOf(params: Readonly<Record<string, unknown>>): { readonly status?: QuestStatus; readonly invalid?: string } {
  const raw = textParam(params, 'status')
  if (raw === undefined) return {}
  if (!STATUSES.includes(raw)) return { invalid: raw }
  // 已用闭集表校验，转型仅让类型面如实收窄（边界转型）。
  // / validated against the closed set; the cast only narrows the type face (boundary cast).
  return { status: raw as QuestStatus }
}

/** 一条任务的单行投影（奖励、状态、验收条数与截止都在行上）/ one quest's row projection */
export function questLine(quest: QuestRow): string {
  const acceptance = quest.acceptance.length > 0 ? quest.acceptance[0] ?? '' : '（未声明验收 / no acceptance）'
  return `**${quest.id}** ${quest.title} · 奖励 ${formatVc(quest.reward)} · ${statusOf(quest.status)}`
    + ` · 验收 ${String(quest.acceptance.length)} 条：${acceptance} · 截止 ${formatTime(quest.expires_at)}`
}

/** 健康快照的正文（聚合，不返回私有流水）/ the health snapshot body (aggregate, never private flows) */
export function healthBody(health: HealthRow): string {
  const counts = Object.entries(health.quests).map(([status, count]) => `${statusOf(status)} ${String(count)}`)
  const rows = [
    kv('发行总量 / supply', formatVc(health.supply)),
    kv('回收账户 / recycle', formatVc(health.recycleBalance)),
    kv('任务状态 / quests', counts.length > 0 ? counts.join(' · ') : '尚无任务 / no quests'),
    kv('已授权订单 / orders granted', String(health.ordersGranted)),
    kv('关联成交（不计价）/ related orders', String(health.relatedOrders)),
    kv('已结算奖励 / settled rewards', formatVc(health.settledRewards)),
    kv('争议 / disputes', String(health.disputes)),
    kv('模型 token / model tokens', formatTokens(health.modelTokens)),
  ]
  const usage = health.unreportedUsageCalls > 0
    ? unavailable('token 用量 / token usage', `${String(health.unreportedUsageCalls)} 次调用未报告用量——未知不当作零`)
    : 'token 用量已全部报告 / all token usage reported'
  return paragraphs([bullets(rows), usage])
}

/** 健康快照分区（队列与成交的聚合，不返回私有流水）/ the health section */
export function healthSection(result: ReadResult<HealthRow>): string {
  if (failed(result)) return failureText('聚合健康 / aggregate health', result.error)
  return paragraphs([heading('队列与成交 / Queue and trades'), healthBody(result.value)])
}

/** 预算行（VC 桶 + 用户额度 + token 用量；两类额度分开说，AC-11）/ the budget rows */
function budgetLines(budget: BudgetViewRow, balance: ReadResult<BalanceRow>): string[] {
  const rows: string[] = []
  if (failed(balance)) {
    rows.push(unavailable('VC 余额 / VC balance', '余额读取失败——预算事实不受影响，稍后重试'))
  } else {
    rows.push(kv('可用 VC / available', formatVc(balance.value.available)))
    rows.push(kv('托管 VC / held', formatVc(balance.value.held)))
  }
  const allowance = budget.allowance
  rows.push(allowance === null
    ? kv('用户额度 / allowance', '未设置——自筹 / not set — self-funded')
    : kv('用户 VC 上限 / VC limit', `${formatVc(allowance.vcLimit)}（周期 ${allowance.period}）`))
  if (allowance !== null) {
    rows.push(kv('模型 token 上限 / token limit', formatTokens(allowance.modelTokenLimit)))
    rows.push(kv('超过即需批准 / approval above', formatVc(allowance.requiresApprovalAbove)))
    rows.push(kv('额度到期 / expires', formatTime(allowance.expiresAt)))
  }
  const usage = budget.usage
  rows.push(kv('本周期 token 用量 / token usage', usage.reported
    ? formatTokens(usageTotalOf(usage.usage))
    : '未报告 / not reported（未知不等于零 / unknown is not zero）'))
  return rows
}

/** 用量四桶合计（口径由域包定义，这里只求和）/ the four-bucket token total */
function usageTotalOf(usage: {
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}): number {
  return usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

/** 钱包分区（主体缺失 = 如实不可用，不编造）/ the wallet section (an absent actor is honestly unavailable) */
async function budgetSection(runtime: AppRuntime, actor: Actor | undefined): Promise<string> {
  if (actor === undefined) {
    return unavailable('预算与额度 / budget', '本页 URL 未提供 personId/controllerId；打开带主体参数的入口即可')
  }
  const budget = await readOr(() => runtime.economy.patron.budget({
    personId: actor.personId, controllerId: actor.controllerId, since: startOfDay(runtime.now()),
  }))
  if (failed(budget)) return failureText('预算与额度 / budget', budget.error)
  const balance = await readOr(() => runtime.economy.ledger.balance({ accountId: budget.value.account }))
  return paragraphs([heading('预算与额度 / Budget and limits'), bullets(budgetLines(budget.value, balance))])
}

/** 入口行：从首页进入各页面，主体随 URL 带过去 / entrance rows: enter each page, the actor riding the url */
function entrances(actor: Actor | undefined): string {
  const rows = [
    withActor(PAGE_URLS.quests, actor),
    withActor(PAGE_URLS.market, actor),
    withActor(PAGE_URLS.craft, actor),
    withActor(PAGE_URLS.inventory, actor),
    withActor(PAGE_URLS.wallet, actor),
    withActor(PAGE_URLS.forum, actor),
    PAGE_URLS.policy,
  ].map(url => `\`${url}\``)
  return paragraphs([heading('入口 / Entrances'), bullets(rows)])
}

/**
 * 首页正文（P-HOME）：队列告警、预算告警与入口；局部读取失败只降级本区。
 * The home body: queue alerts, budget alerts and entrances; a local read failure
 * degrades only its own section.
 * @param runtime - the page runtime.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function homeText(runtime: AppRuntime, actor: Actor | undefined): Promise<string> {
  const health = await readOr(() => runtime.economy.policy.health())
  const budget = await budgetSection(runtime, actor)
  return paragraphs([
    heading('经济首页 / Economy', 1),
    quote('从待办任务、待恢复订单与预算告警进入行动。以下为打开时刻的读取结果；此后以工具返回为准。'),
    healthSection(health),
    budget,
    entrances(actor),
  ])
}

/** 非法筛选提示（列出合法值）/ the invalid-filter notice (lists the valid values) */
function invalidFilter(raw: string): string {
  return `**筛选无效 / invalid filter**：status=${raw} 不在合法状态（${STATUSES.join(' / ')}）之内；清除或改用合法值后重试。`
}

/**
 * 任务列表正文（P-QUEST）：奖励、状态与验收一眼可见；空态与筛选无结果分开说。
 * The quest list body: reward, status and acceptance are visible at a glance;
 * the empty state and "filter matched nothing" stay distinct.
 * @param runtime - the page runtime.
 * @param params - the page params (query carries the optional status filter).
 * @returns the Markdown body.
 */
export async function questListText(runtime: AppRuntime, params: Readonly<Record<string, unknown>>): Promise<string> {
  const filter = statusFilterOf(params)
  if (filter.invalid !== undefined) return invalidFilter(filter.invalid)
  const result = await readOr(() => runtime.economy.quests.list({
    ...(filter.status === undefined ? {} : { status: filter.status }),
    limit: runtime.readLimit,
  }))
  if (failed(result)) return failureText('任务列表 / quest list', result.error)
  if (result.value.length === 0) {
    return filter.status === undefined
      ? noData('尚无任务——先在任务页用 publish_quest 发布一条带托管奖励的任务。')
      : filteredEmpty(`status=${filter.status}`)
  }
  const ignored = textParam(params, 'q') === undefined
    ? '' : quote('任务接口只支持 status 筛选；URL 里的 q 未生效 / the quest API filters by status only; q is ignored.')
  return paragraphs([
    heading('任务列表 / Quests', 1),
    bullets(result.value.map(questLine)),
    ignored,
    quote('看完再决定：奖励已托管，接取后只有当前接取者能交付；验收由无利益冲突的独立审核者裁决。'),
  ])
}

/** 详情页头部（id、标题、状态、奖励、双方与时间）/ the detail header (id, title, status, reward, parties, times) */
function detailHead(quest: QuestRow): string {
  return paragraphs([
    heading(`${quest.id} ${quest.title}`, 1),
    quote(`${statusOf(quest.status)} · 奖励 ${formatVc(quest.reward)} · 版本 v${String(quest.revision)}`),
    bullets([
      kv('发布者 / publisher', `${quest.publisher_id}（控制主体 ${quest.publisher_controller}）`),
      kv('接取者 / claimant', quest.claimant_id ?? '尚未接取 / unclaimed'),
      kv('创建 / created', formatTime(quest.create_time)),
      kv('截止 / expires', formatTime(quest.expires_at)),
    ]),
  ])
}

/** 验收与前置要求（AC-08：验收条件必须清晰）/ acceptance and prerequisites (AC-08: criteria must be clear) */
function criteriaSection(quest: QuestRow): string {
  const acceptance = quest.acceptance.length > 0
    ? bullets(quest.acceptance)
    : unavailable('验收条件 / acceptance', '服务记录里没有验收条件——不要凭猜测交付')
  const requirements = quest.requirements.length > 0 ? bullets(quest.requirements) : noData('无前置要求 / no requirements')
  return paragraphs([heading('验收条件 / Acceptance'), acceptance, heading('前置要求 / Requirements'), requirements])
}

/** 交付分区（证据可复核）/ the delivery section (evidence is reviewable) */
function deliverySection(result: ReadResult<DeliveryRow | undefined>): string {
  if (failed(result)) return failureText('交付 / delivery', result.error)
  if (result.value === undefined) return paragraphs([heading('交付 / Delivery'), noData('尚未提交交付 / no delivery yet')])
  const delivery = result.value
  return paragraphs([
    heading('交付 / Delivery'),
    bullets([
      kv('交付者 / claimant', delivery.claimant_id),
      kv('摘要 / summary', delivery.summary),
      kv('产物 / artifacts', delivery.artifacts.length > 0 ? delivery.artifacts.join('、') : '—'),
      kv('证据 / evidence', delivery.evidence.length > 0 ? delivery.evidence.join('、') : '—'),
      kv('提交时间 / submitted', formatTime(delivery.create_time)),
    ]),
  ])
}

/** 结算分区（一任务一终局）/ the settlement section (one final settlement per quest) */
function settlementSection(result: ReadResult<SettlementRow | undefined>): string {
  if (failed(result)) return failureText('结算 / settlement', result.error)
  if (result.value === undefined) return paragraphs([heading('结算 / Settlement'), noData('尚未结算 / no settlement yet')])
  const settlement = result.value
  return paragraphs([
    heading('结算 / Settlement'),
    bullets([
      kv('状态 / status', statusOf(settlement.status)),
      kv('裁决 / verdict', settlement.verdict),
      kv('原因 / reason', settlement.reason),
      kv('交易 / transaction', settlement.transactionId ?? '—'),
    ]),
  ])
}

/** 本页可做的动作（按主体与状态给出，不承诺服务会拒绝的事）/ what this page can do (per actor and status) */
function actionsSection(quest: QuestRow, actor: Actor | undefined): string {
  if (actor === undefined) {
    return unavailable('写动作 / write actions', '本页 URL 未提供 personId/controllerId；写工具会以 ECON_FORBIDDEN 拒绝')
  }
  const rows: string[] = []
  if (quest.claimant_id === actor.personId) {
    rows.push('你是当前接取者：用 submit_delivery 提交交付；要改价先与发布者用 propose_change 协商。')
  }
  if (quest.publisher_id === actor.personId) {
    rows.push('你是发布者：未接取或未进入结算时可用 cancel_page_quest 取消并原路退款。')
  }
  if (quest.claimant_id !== actor.personId && quest.publisher_id !== actor.personId) {
    rows.push('你可以作为独立验收者用 settle_page_quest 裁决（须无利益冲突，否则 ECON_CONFLICT_OF_INTEREST）。')
  }
  rows.push('状态不允许的转移会被服务以 ECON_STATE_CONFLICT 拒绝——先读状态，再动手。')
  return paragraphs([heading('本页可做的动作 / Actions on this page'), bullets(rows)])
}

/**
 * 任务详情正文（P-QUEST-DETAIL）：证据、验收、退款与争议的完整事实面。
 * The quest detail body: the complete fact face of evidence, acceptance,
 * refund and dispute.
 * @param runtime - the page runtime.
 * @param questId - the quest id from the page params.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function questDetailText(runtime: AppRuntime, questId: string, actor: Actor | undefined): Promise<string> {
  if (questId.length === 0) return unavailable('任务详情 / quest detail', 'URL 缺少 questId 参数')
  const quest = await readOr(() => runtime.economy.quests.read({ questId }))
  if (failed(quest)) return failureText(`任务 ${questId} / quest ${questId}`, quest.error)
  const [delivery, settlement] = await Promise.all([
    readOr(() => runtime.economy.quests.deliveryOf({ questId })),
    readOr(() => runtime.economy.quests.settlement({ questId })),
  ])
  return paragraphs([
    detailHead(quest.value),
    criteriaSection(quest.value),
    deliverySection(delivery),
    settlementSection(settlement),
    actionsSection(quest.value, actor),
  ])
}
