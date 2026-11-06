/**
 * 治理面的模型可读正文：讨论页（P-FORUM）与政策页（P-POLICY）。
 *
 * 验收要求（AC-13）：论坛讨论不直接改账——提议挂在具体版本上，对方接受后还要
 * 显式应用才写入新版本；政策页只读聚合指标与参数版本，不提供改余额的入口。
 * The model-readable bodies of the governance face: the discussions page
 * (P-FORUM) and the policy page (P-POLICY).
 *
 * Acceptance (AC-13): a discussion never moves money by itself — a proposal is
 * recorded against a revision, the counterparty accepts it, and an explicit apply
 * writes the new version; the policy page reads aggregates and parameter
 * versions only and offers no path to edit a balance.
 * @module @veren/economy-app/views-governance
 */
import { failed, readOr } from './read.ts'
import { textParam } from './runtime.ts'
import { bullets, failureText, formatTime, formatVc, heading, kv, noData, paragraphs, quote, statusOf, unavailable } from './text.ts'
import type { AppRuntime } from './types.ts'
import { healthSection } from './views-quests.ts'
import { parametersSection } from './views-wallet.ts'

/** 讨论引用的可解析类型 / the reference kinds this page can resolve */
const REFERENCE_KINDS: readonly string[] = ['quest', 'listing']

/** 任务引用分区（当前版本、状态与奖励）/ the quest-reference section (current revision, status, reward) */
async function questReference(runtime: AppRuntime, referenceId: string): Promise<string> {
  const quest = await readOr(() => runtime.economy.quests.read({ questId: referenceId }))
  if (failed(quest)) return failureText(`任务引用 ${referenceId} / quest reference`, quest.error)
  return paragraphs([heading('讨论对象：任务 / Reference: quest'), bullets([
    kv('任务 / quest', `${quest.value.id} ${quest.value.title}`),
    kv('当前版本 / revision', `v${String(quest.value.revision)}`),
    kv('状态 / status', statusOf(quest.value.status)),
    kv('奖励 / reward', formatVc(quest.value.reward)),
  ])])
}

/** 目录引用分区（固定版本与售价）/ the listing-reference section (frozen version and price) */
async function listingReference(runtime: AppRuntime, referenceId: string): Promise<string> {
  const found = await readOr(async () => {
    const listings = await runtime.economy.market.search({})
    return listings.find(listing => listing.id === referenceId)
  })
  if (failed(found)) return failureText(`目录引用 ${referenceId} / listing reference`, found.error)
  if (found.value === undefined) return unavailable('讨论对象 / reference', `${referenceId} 不在可见目录里`)
  return paragraphs([heading('讨论对象：目录 / Reference: listing'), bullets([
    kv('目录 / listing', `${found.value.id} ${found.value.title}`),
    kv('固定版本 / frozen version', found.value.current_version_id ?? '—'),
    kv('作者价 / price', formatVc(found.value.price)),
    kv('状态 / status', statusOf(found.value.status)),
  ])])
}

/** 引用分区：按类型解析讨论对象；不可解析的类型如实说明 / resolve the discussed object, honestly refusing unknown kinds */
async function referenceSection(runtime: AppRuntime, kind: string | undefined, referenceId: string | undefined): Promise<string> {
  if (referenceId === undefined) {
    return noData('尚未指定讨论对象——用 ?referenceKind=quest&referenceId=<id> 打开本页。')
  }
  if (kind === 'quest') return await questReference(runtime, referenceId)
  if (kind === 'listing') return await listingReference(runtime, referenceId)
  return unavailable(
    '讨论对象 / reference',
    `referenceKind=${kind ?? '(missing)'}；本服务可解析 ${REFERENCE_KINDS.join(' / ')}，其余引用没有按 id 的读取面`,
  )
}

/** 协商流程说明（聊天不改账，应用才产生新版本）/ the negotiation flow (chat moves nothing, apply writes the revision) */
function flowSection(revision: string | undefined): string {
  return paragraphs([
    heading('从讨论到正式版本 / From discussion to a formal revision'),
    bullets([
      kv('提议 / propose', 'propose_change 把提议挂在具体版本上（带 amount 时是议价）；聊天里说"成交"本身不移动任何资金'),
      kv('接受 / decide', 'decide_proposal 由对方接受或拒绝；作者不能自己决定自己的提议（ECON_CONFLICT_OF_INTEREST）'),
      kv('应用 / apply', 'apply_proposal 只在提议已被接受后写入新任务版本；未接受时返回 ECON_STATE_CONFLICT'),
      kv('讨论版本 / revision', revision ?? '以提议记录的 revision 为准'),
    ]),
    quote('返回本页保留讨论位置：同一引用再次打开仍是同一个对象，提议按版本追加，不覆盖历史。'),
  ])
}

/**
 * 讨论正文（P-FORUM）：讨论对象 + 协商流程；未指定引用时如实说"尚无数据"。
 * The discussion body: the discussed object plus the negotiation flow; without a
 * reference it honestly says "no data".
 * @param runtime - the page runtime.
 * @param params - the page params (query carries referenceKind/referenceId/revision).
 * @returns the Markdown body.
 */
export async function forumText(runtime: AppRuntime, params: Readonly<Record<string, unknown>>): Promise<string> {
  const reference = await referenceSection(runtime, textParam(params, 'referenceKind'), textParam(params, 'referenceId'))
  return paragraphs([
    heading('讨论与协商 / Discussions', 1),
    quote('讨论围绕经济对象展开；只有"接受 + 显式应用"才产生正式版本，未确认的聊天不改任何账目。'),
    reference,
    flowSection(textParam(params, 'revision')),
  ])
}

/**
 * 政策正文（P-POLICY）：聚合健康与已发布参数；只读，不提供改余额的入口。
 * The policy body: aggregate health and published parameters; read-only, with no
 * path to edit a balance.
 * @param runtime - the page runtime.
 * @returns the Markdown body.
 */
export async function policyText(runtime: AppRuntime): Promise<string> {
  const [health, parameters] = await Promise.all([
    readOr(() => runtime.economy.policy.health()),
    readOr(() => runtime.economy.policy.parameters()),
  ])
  return paragraphs([
    heading('政策与健康 / Policy and health', 1),
    quote('只读运营视图：参数是版本化行，旧订单仍按其报价时的条款结算；本页没有改余额的能力。'),
    healthSection(health),
    parametersSection(parameters),
    bullets([
      kv('费用快照 / fee snapshot', '每笔订单保存价格、手续费与版本快照，之后的改价无法改写历史'),
      kv('参数发布 / publishing', '改参数会写入新版本（setParameters），旧版本保留可追溯'),
      kv('风险处置 / risk actions', `下架与处置需要可审计原因，时间为 ${formatTime(new Date(runtime.now()).getTime())}`),
    ]),
  ])
}
