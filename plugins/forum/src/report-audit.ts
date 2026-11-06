/**
 * Adjudicating a report: the action `dashboard.userReport.audit` names.
 *
 * The rule has existed with the list rule since the console was sketched, but only the list was
 * served — an operator could see a queue and not resolve anything in it. This module serves the
 * decision.
 *
 * A report records three things when it is judged: the verdict, when, and who. Writing only the
 * verdict would leave a queue where "who decided this" is unanswerable, which is the question an
 * appeal asks first.
 *
 * 裁决一条举报：`dashboard.userReport.audit` 所指的那个动作。
 *
 * 这条规则与列表规则一起写在运营台还是草图的时候就存在了，但只有列表被服务——运营者能看到一队待办，却无法处理其中
 * 任何一条。本模块服务这个决定。
 *
 * 一条举报被裁决时记录三件事：结论、时间、以及是谁。只写结论会让队列里「这是谁定的」无法回答，而这正是申诉先问的。
 *
 * @module @veren/forum/report-audit
 */

import type { DataSource } from '@veren/orm'
import { domainError } from '@veren/forum-domain'

/** The verdicts a report can carry. 一条举报可以带的结论。 */
export const REPORT_VERDICTS = ['confirmed', 'rejected'] as const

/** One verdict. 一个结论。 */
export type ReportVerdict = typeof REPORT_VERDICTS[number]

/** The content status a confirmed report would act on, for the response. 被确认的举报所指向的内容状态，用于响应。 */
const STATUS_OF: Readonly<Record<ReportVerdict, number>> = { confirmed: 1, rejected: 2 }

/**
 * Decide whether a value names a verdict.
 * @param value - the candidate.
 * @returns whether it is one.
 */
function isVerdict(value: unknown): value is ReportVerdict {
  return typeof value === 'string' && (REPORT_VERDICTS as readonly string[]).includes(value)
}

/**
 * Adjudicate one report.
 *
 * The verdict is a two-word state rather than a boolean because "rejected" is not "not yet
 * confirmed": a rejected report is closed, and a pending one is open. A boolean would collapse the
 * queue's three states into two.
 * 裁决一条举报。
 *
 * 结论是两个字的状态而不是布尔值，因为「已驳回」不等于「尚未确认」：驳回的举报已经关闭，待处理的还开着。布尔值会把队列
 * 的三个状态压成两个。
 * @param source - the data source, or `undefined` when the site has no database.
 * @param reportId - the report to judge.
 * @param verdict - the decision.
 * @param judgeId - the member who decided, so an appeal can name them.
 * @returns what was recorded.
 */
export async function judgeReport(
  source: DataSource | undefined,
  reportId: string,
  verdict: unknown,
  judgeId: string,
): Promise<unknown> {
  if (reportId === '') throw domainError('举报编号不能为空')
  if (!isVerdict(verdict)) throw domainError('结论只能是 confirmed 或 rejected')
  const manager = source?.manager
  if (manager === undefined) throw domainError('站点尚未连接数据库')
  const row = await manager.findOne('Report', { where: { id: reportId } as never }) as { id?: unknown, audit_status?: unknown } | undefined
  // 先确认举报存在：对不存在的编号「写入零行成功」无法与「裁决生效」区分。
  // Confirm the report exists first: "wrote zero rows successfully" cannot be told apart from
  // "the verdict took effect" for an id that names nothing.
  if (row === undefined || row === null) throw domainError('举报不存在')
  // 已裁决的举报不再接受第二次裁决：重复裁决会覆盖掉第一次的记录，包括是谁定的。
  // A judged report accepts no second verdict: a repeat would overwrite the first record,
  // including who made it.
  if (Number(row.audit_status ?? 0) !== 0) throw domainError('该举报已经裁决过')
  await manager.update('Report', { id: reportId } as never, {
    audit_status: STATUS_OF[verdict],
    audit_time: Date.now(),
    audit_user_id: judgeId,
  } as never)
  return { reportId, verdict, auditStatus: STATUS_OF[verdict] }
}
