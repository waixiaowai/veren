/**
 * 生产与权利面的模型可读正文：生产页（P-CRAFT）与库存页（P-INVENTORY）。
 *
 * 验收要求（AC-10）：成本与失败后果必须可见——审核费不可退、被拒保留草稿、
 * 发布版本不可变；AC-06：授权按次数与状态显示，装配结果不伪造成"已完成"。
 * The model-readable bodies of the production and rights face: the production
 * page (P-CRAFT) and the inventory page (P-INVENTORY).
 *
 * Acceptance (AC-10): the cost and the failure consequences must be visible — the
 * review fee is non-refundable, a rejection keeps the draft, a published version
 * is immutable; AC-06: licenses show uses and status, and mount results are never
 * faked as "done".
 * @module @veren/economy-app/views-work
 */
import type { Actor } from '@veren/economy'
import { failed, readOr } from './read.ts'
import type { ReadResult } from './read.ts'
import {
  bullets, failureText, formatTime, formatVc, heading, kv, noData, paragraphs, quote, statusOf, unavailable,
} from './text.ts'
import type { AppRuntime, CraftRow, LicenseRow, ParametersRow } from './types.ts'

/** 一条生产单的下一步（作者视角）/ one production order's next step (the author's view) */
function nextStepOf(craft: CraftRow): string {
  switch (craft.status) {
    case 'draft': return '下一步：fund_craft 支付不可退的审核费（draft → funded）'
    case 'funded': return '下一步：advance_craft 到 testing（先自测）'
    case 'testing': return '下一步：advance_craft 到 review，交给独立审核者'
    case 'review': return '等待独立审核者 review_craft（作者不能审自己的作品）'
    case 'published': return `已发布版本 ${craft.version_id ?? '—'}——版本不可变，修订要新建版本`
    case 'rejected': return `被拒：${craft.reject_reason ?? '未给原因'}；草稿与证据保留，审核费已消耗不退`
    default: return '未知状态 / unknown status'
  }
}

/** 一条生产单的单行投影 / one production order's row projection */
export function craftLine(craft: CraftRow): string {
  return `**${craft.id}** ${craft.title} · ${statusOf(craft.kind)} · ${statusOf(craft.status)}`
    + ` · 售价 ${formatVc(craft.price)} · 审核费 ${formatVc(craft.review_fee)} · 依赖 ${String(craft.dependencies.length)} 项`
    + ` · 更新 ${formatTime(craft.update_time)}`
}

/** 生产单分区（含每条下一步与失败后果）/ the production section (with each next step and failure consequence) */
export async function craftSection(runtime: AppRuntime, actor: Actor): Promise<string> {
  const result = await readOr(() => runtime.economy.crafts.list({ authorId: actor.personId }))
  if (failed(result)) return failureText('生产单 / production orders', result.error)
  if (result.value.length === 0) {
    return noData('尚无生产单——用 create_craft 建立草稿（道具或技能），再付款进入审核流程。')
  }
  return paragraphs([
    heading('我的生产单 / My production orders'),
    bullets(result.value.map(craftLine)),
    bullets(result.value.slice(0, runtime.readLimit).map(craft => `${craft.id}：${nextStepOf(craft)}`)),
  ])
}

/** 审核费（成本必须可见，读失败也如实说）/ the review fee (cost must be visible; a failed read says so) */
async function feeSection(runtime: AppRuntime): Promise<string> {
  const parameters: ReadResult<ParametersRow> = await readOr(() => runtime.economy.policy.parameters())
  if (failed(parameters)) return failureText('审核费 / review fee', parameters.error)
  return paragraphs([
    heading('成本与失败后果 / Cost and consequences'),
    bullets([
      kv('审核费 / review fee', formatVc(parameters.value.craft_review_fee)),
      kv('退款规则 / refund', '审核费在资助时收取，被拒也不退——审核资源已消耗 / charged on funding and never refunded'),
      kv('被拒之后 / after rejection', '草稿与测试证据保留，可修复后重新送审 / the draft and evidence stay, fix and resubmit'),
      kv('发布之后 / after publishing', '写入不可变版本；修订是新版本，绝不静默替换已售版本 / immutable version; a fix is a new version'),
    ]),
  ])
}

/**
 * 生产正文（P-CRAFT）：草稿到发布的状态面 + 审核费与失败后果。
 * The production body: the draft-to-published state face plus the review fee and
 * the failure consequences.
 * @param runtime - the page runtime.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function craftText(runtime: AppRuntime, actor: Actor | undefined): Promise<string> {
  if (actor === undefined) {
    return unavailable('生产单 / production orders', '本页 URL 未提供 personId/controllerId；写工具会以 ECON_FORBIDDEN 拒绝')
  }
  const [list, fee] = await Promise.all([craftSection(runtime, actor), feeSection(runtime)])
  return paragraphs([
    heading('道具与技能生产 / Production', 1),
    quote('四个动作刻意分开：建草稿 → 付审核费 → 自测推进 → 独立审核；一次调用既提交又发布的经济体没有位置让审核费对抗垃圾供给。'),
    list,
    fee,
  ])
}

/** 授权行的投影（方式、剩余次数与状态）/ one license row (mode, remaining uses, status) */
function licenseLine(license: LicenseRow): string {
  const uses = license.mode === 'uses' ? `剩余 ${String(license.remaining_uses ?? 0)} 次` : '不限次数 / unlimited'
  return `**${license.id}** ${statusOf(license.kind)} · 版本 ${license.version_id} · ${statusOf(license.mode)} · ${uses}`
    + ` · ${statusOf(license.status)} · 到期 ${formatTime(license.expires_at)}`
}

/** 授权分区（空态与刷新分开）/ the license section (empty state distinct from a read) */
export async function licenseSection(runtime: AppRuntime, actor: Actor): Promise<string> {
  const result = await readOr(() => runtime.economy.rights.list({ ownerId: actor.personId }))
  if (failed(result)) return failureText('授权 / licenses', result.error)
  if (result.value.length === 0) {
    return noData('尚无授权——在市场页用 buy_listing 购买固定版本后，授权出现在这里。')
  }
  return paragraphs([heading('授权 / Licenses'), bullets(result.value.map(licenseLine))])
}

/** 作品分区（已发布版本可见）/ the production section (published versions visible) */
async function producedSection(runtime: AppRuntime, actor: Actor): Promise<string> {
  const result = await readOr(() => runtime.economy.crafts.list({ authorId: actor.personId }))
  if (failed(result)) return failureText('作品 / produced assets', result.error)
  if (result.value.length === 0) return noData('尚无作品——生产页的 create_craft 从这里开始。')
  const rows = result.value.map(craft => `**${craft.id}** ${craft.title} · ${statusOf(craft.status)} · 版本 ${craft.version_id ?? '—'}`)
  return paragraphs([heading('作品 / Produced assets'), bullets(rows)])
}

/** 装配分区：服务不提供装配结果列表，如实说明而非给空白 / the mount section: the service lists no mounts, say so */
function mountsSection(): string {
  return unavailable(
    '装配结果 / mount results',
    '服务只回答单次装配请求（assemble），不提供装配结果列表；以会话实际装配与授权剩余次数为准',
  )
}

/**
 * 库存正文（P-INVENTORY）：授权、剩余次数、作品与装配结果；部分读取失败只降级本区。
 * The inventory body: licenses, remaining uses, produced assets and mounts; a
 * local read failure degrades only its own section.
 * @param runtime - the page runtime.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function inventoryText(runtime: AppRuntime, actor: Actor | undefined): Promise<string> {
  if (actor === undefined) {
    return unavailable('库存 / inventory', '本页 URL 未提供 personId/controllerId；授权按人查询，没有主体就没有事实')
  }
  const [licenses, produced] = await Promise.all([licenseSection(runtime, actor), producedSection(runtime, actor)])
  return paragraphs([
    heading('库存 / Inventory', 1),
    quote('购买的是固定版本授权（永久 / 次数 / 期限），不是"一次装备"；装配与授权分开。'),
    licenses,
    produced,
    mountsSection(),
  ])
}
