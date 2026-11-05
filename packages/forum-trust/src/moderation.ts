/**
 * Reports and member moderation: the human half of trust.
 *
 * A report never changes content state — trust.md key decision 5 is explicit
 * that a malicious report must not be able to take content down. A mute does
 * take effect immediately, and its audit entry is written in the same
 * transaction as the mute itself, so a ban can never exist without a trace.
 *
 * 举报与成员处置：治理的人工那一半。
 *
 * 举报永不改变内容状态——trust.md 关键决策 5 明确一条恶意举报不能下架内容。禁言则立即生效，
 * 且其审计记录与禁言本身同事务写入，因此封禁不可能没有痕迹地存在。
 *
 * @module @veren/forum-trust/moderation
 */

import { can, type Principal } from '@veren/forum-access'
import {
  domainError, ForumError, type MemberId, type ReportId, type ReportRecord,
  type ReportStatus, type OperateLogRecord,
} from '@veren/forum-domain'
import type { ModerationStore } from './ports.ts'

/** What a member reports against (trust.md §3). 成员举报的对象（trust.md §3）。 */
export interface ReportInput {
  readonly reporterId: MemberId
  readonly targetKind: 'topic' | 'article' | 'comment'
  readonly targetId: string
  readonly reason: string
  readonly now: number
}

/** A mute instruction (trust.md §3). 禁言指令（trust.md §3）。 */
export interface MuteInput {
  /** The administrator issuing it. 执行的管理员。 */
  readonly operator: Principal
  readonly memberId: MemberId
  /** Days to mute; `0` means permanent. 禁言天数，`0` 表示永久。 */
  readonly days: number
  /** A mandatory explanation, mirrored into the audit log. 必填理由，同时写入审计日志。 */
  readonly reason: string
  readonly now: number
}

/** Longest accepted report reason. 举报理由最大长度。 */
export const REPORT_REASON_MAX_CHARS = 500

/**
 * File a report.
 *
 * "Pending" is the only state a new report can have, and the target's own state
 * is untouched — the console decides what happens next (report-states.md).
 * 提交举报。新建举报只能是「待处理」状态，且目标自身状态不受影响——接下来怎么办由运营台决定
 * （report-states.md）。
 * @param store - persistence.
 * @param input - who reports what, and why.
 * @returns the stored report.
 * @throws ForumError - generic when the reason is empty or too long.
 */
export async function submitReport(store: ModerationStore, input: ReportInput): Promise<ReportRecord> {
  const reason = input.reason.trim()
  if (reason === '') throw domainError('请填写举报理由', { field: 'reason' })
  if ([...reason].length > REPORT_REASON_MAX_CHARS) {
    throw domainError(`举报理由不得超过 ${REPORT_REASON_MAX_CHARS} 字符`, { field: 'reason' })
  }
  return store.insertReport({
    id: `rp_${input.now.toString(36)}_${Math.random().toString(36).slice(2, 8)}` as ReportId,
    targetKind: input.targetKind,
    targetId: input.targetId,
    reporterId: input.reporterId,
    reason,
    auditStatus: 'pending',
    auditTime: 0,
    auditUserId: null,
    createTime: input.now,
  })
}

/**
 * Hand down a verdict on a report.
 *
 * Both directions are allowed, because report-states.md lets an administrator
 * correct a mistake in either direction; the verdict still does not touch the
 * target's own state.
 * 对一条举报下判定。两个方向都允许，因为 report-states.md 允许管理员双向纠错；判定仍然不碰目标
 * 自身状态。
 * @param store - persistence.
 * @param operator - the administrator deciding.
 * @param reportId - the report.
 * @param verdict - `confirmed` accepts it, `rejected` dismisses it.
 * @param now - current epoch milliseconds.
 * @returns the updated report.
 * @throws ForumError - `2` without the audit code, generic when the report is missing.
 */
export async function judgeReport(
  store: ModerationStore,
  operator: Principal,
  reportId: ReportId,
  verdict: 'confirmed' | 'rejected',
  now: number,
): Promise<ReportRecord> {
  if (!can(operator, 'dashboard.userReport.audit')) throw new ForumError('noPermission', '没有操作权限')
  const report = await store.findReport(reportId)
  if (report === undefined) throw domainError('举报记录不存在')
  return store.updateReport(reportId, {
    auditStatus: verdict,
    auditTime: now,
    auditUserId: operator.memberId,
  })
}

/**
 * Mute a member, or lift a mute, and write the audit entry alongside.
 *
 * trust.md key decision 6: the处置 and its audit entry commit together. A
 * permanent mute needs the stronger code, so holding the ordinary mute
 * permission cannot escalate to a permanent ban.
 * 禁言或解除禁言成员，并同步写入审计记录。trust.md 关键决策 6：处置与审计一起提交。永久禁言需要
 * 更强的权限码，因此只持有普通禁言权限无法升级为永久封禁。
 * @param store - persistence.
 * @param input - who is muted, for how long, and why.
 * @throws ForumError - `2` without the code, generic when the reason is blank.
 */
export async function muteMember(store: ModerationStore, input: MuteInput): Promise<void> {
  assertMutePermission(input.operator, input.days)
  const reason = input.reason.trim()
  if (reason === '') throw domainError('禁言必须填写理由', { field: 'reason' })
  const until = input.days === 0 ? 0 : input.now + input.days * 86_400_000
  const audit: OperateLogRecord = {
    operatorId: input.operator.memberId,
    opType: input.days === 0 ? 'forbidden.forever' : 'forbidden',
    dataType: 'member',
    dataId: input.memberId,
    description: reason,
    createTime: input.now,
  }
  await store.muteWithAudit(input.memberId, until, audit)
}

/**
 * Lift a mute; repeating the lift is not an error (TR-11).
 * 解除禁言；重复解除不算错误（TR-11）。
 * @param store - persistence.
 * @param operator - the administrator lifting it.
 * @param memberId - the muted member.
 * @param now - current epoch milliseconds.
 */
export async function unmuteMember(
  store: ModerationStore,
  operator: Principal,
  memberId: MemberId,
  now: number,
): Promise<void> {
  if (!can(operator, 'dashboard.user.forbidden')) throw new ForumError('noPermission', '没有操作权限')
  await store.muteWithAudit(memberId, 0, {
    operatorId: operator.memberId,
    opType: 'unforbidden',
    dataType: 'member',
    dataId: memberId,
    description: '',
    createTime: now,
  })
}

/**
 * Require the code that matches the length of the mute.
 * @param operator - the administrator acting.
 * @param days - the mute length; `0` is permanent.
 */
function assertMutePermission(operator: Principal, days: number): void {
  if (days === 0) {
    if (can(operator, 'dashboard.user.forbiddenForever')) return
    throw new ForumError('noPermission', '没有永久禁言的权限')
  }
  if (can(operator, 'dashboard.user.forbidden')) return
  throw new ForumError('noPermission', '没有操作权限')
}

/**
 * Count reports per verdict, as the console summary needs.
 * @param reports - every report.
 * @returns counts keyed by status.
 */
export function reportCounts(reports: readonly ReportRecord[]): Readonly<Record<ReportStatus, number>> {
  const counts = { pending: 0, confirmed: 0, rejected: 0 }
  for (const report of reports) counts[report.auditStatus] += 1
  return counts
}
