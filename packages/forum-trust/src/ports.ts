/**
 * The trust module's storage seam: reports, mutes and the audit trail.
 *
 * Narrow on purpose — three operations, each one a transaction the design names.
 * `muteWithAudit` exists as a single call precisely because trust.md requires the
 * disposition and its audit entry to commit together; splitting them into two
 * store methods would let a later refactor commit one without the other.
 *
 * 治理模块的存储接缝：举报、禁言与审计。刻意窄——三个操作，每个都是设计点名的事务。
 * `muteWithAudit` 之所以是单次调用，正因为 trust.md 要求处置与审计一起提交；拆成两个存储方法会
 * 让后来的重构有机会只提交其中一半。
 *
 * @module @veren/forum-trust/ports
 */

import type {
  MemberId, OperateLogRecord, ReportId, ReportRecord,
} from '@veren/forum-domain'

/** Where reports, mutes and audit entries live. 举报、禁言与审计记录的去处。 */
export interface ModerationStore {
  /**
   * Insert a new report.
   * @param report - the report to store.
   * @returns the stored report.
   */
  insertReport(report: ReportRecord): Promise<ReportRecord>
  /**
   * Find one report.
   * @param id - the report id.
   * @returns the report, or `undefined`.
   */
  findReport(id: ReportId): Promise<ReportRecord | undefined>
  /**
   * Update a report's verdict fields.
   * @param id - the report id.
   * @param patch - the fields to change.
   * @returns the updated report.
   */
  updateReport(id: ReportId, patch: Partial<ReportRecord>): Promise<ReportRecord>
  /**
   * Set a member's mute deadline and append the audit entry in one transaction.
   * @param memberId - the member being muted or unmuted.
   * @param forbiddenUntil - the new deadline; `0` lifts the mute.
   * @param audit - the entry to append alongside.
   */
  muteWithAudit(memberId: MemberId, forbiddenUntil: number, audit: OperateLogRecord): Promise<void>
}
