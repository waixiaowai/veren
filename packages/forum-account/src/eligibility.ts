/**
 * The write-eligibility check: the one gate every writing module calls.
 *
 * account.md key decision 5 separates a mute from a disable — a mute blocks
 * writing only, a disable blocks everything — and key decision 6 derives the
 * observation window from the registration time instead of storing a flag. Both
 * rules live here, in the order the design fixes, so publish, discuss and engage
 * cannot each re-derive them differently.
 *
 * 写入资格检查：每个写入模块都会调用的唯一闸门。
 *
 * account.md 关键决策 5 把禁言与禁用分开——禁言只拦写入，禁用拦一切——关键决策 6 由注册时间
 * 推导观察期而不存储标记。两条规则按设计固定的顺序住在这里，因此发布、讨论与互动不会各自
 * 推导出不同结果。
 *
 * @module @veren/forum-account/eligibility
 */

import type { Principal } from '@veren/forum-access'
import { ForumError } from '@veren/forum-domain'

/**
 * Refuse a write when the principal is not eligible.
 *
 * The check order is fixed and must not be reordered: not-logged-in before
 * disabled, disabled before muted, muted before observing. Each state has its
 * own code so the client can offer the right next step (log in, wait for the
 * mute, wait out the window) instead of a generic failure.
 * 主体无写入资格时拒绝。检查顺序是固定的，不可调换：未登录先于禁用，禁用先于禁言，禁言先于
 * 观察期。每个状态有自己的码，客户端因此能给出正确的下一步（去登录、等禁言结束、等观察期结束）
 * 而不是一个笼统的失败。
 * @param principal - the resolved principal, or `null` for a guest.
 * @param now - current epoch milliseconds.
 * @throws ForumError - `1` guest, `1002` disabled, `1001` muted, `1003` observing.
 */
export function assertWritable(principal: Principal | null, now: number): void {
  if (principal === null) throw new ForumError('notLogin', '请先登录')
  if (principal.status !== 'active') throw new ForumError('disabled', '账号已被禁用')
  if (principal.forbiddenUntil > now) throw new ForumError('forbidden', '你已被禁言，暂时无法操作')
  if (principal.observedUntil > now) throw new ForumError('observing', '账号注册时间过短，请稍后再试')
}

/**
 * Refuse a write when the site requires a verified mailbox and this member has
 * none. Split from `assertWritable` because it is a per-content-kind policy the
 * trust gate applies, not a member state.
 * 站点要求邮箱已验证而该成员未验证时拒绝。它与 `assertWritable` 拆开，因为它是治理门按内容类型
 * 施加的策略，而不是成员状态。
 * @param principal - the principal whose mailbox state matters.
 * @param required - whether this content kind requires verification.
 * @throws ForumError - `1004` when verification is required and missing.
 */
export function assertMailboxVerified(principal: Principal, required: boolean): void {
  if (required && !principal.emailVerified) throw new ForumError('emailUnverified', '请先验证邮箱')
}

/**
 * Whether a member is currently inside the observation window.
 *
 * Derived, never stored (account.md key decision 6): the window is a comparison
 * of the registration instant against the configured length, so it cannot drift
 * from the clock.
 * 成员当前是否处于观察期内。派生而非存储（account.md 关键决策 6）：观察期是注册时刻与配置时长的
 * 比较，因此不会与时钟漂移。
 * @param createTime - registration instant.
 * @param observeSeconds - configured window length; `0` disables it.
 * @param now - current epoch milliseconds.
 * @returns the deadline, or `0` when the member is past the window.
 */
export function observationDeadline(createTime: number, observeSeconds: number, now: number): number {
  if (observeSeconds <= 0) return 0
  const deadline = createTime + observeSeconds * 1000
  return deadline > now ? deadline : 0
}

/**
 * Whether a mute is still in force.
 * @param forbiddenUntil - the mute deadline; `0` means never muted.
 * @param now - current epoch milliseconds.
 * @returns true while the mute blocks writes.
 */
export function isMuted(forbiddenUntil: number, now: number): boolean {
  return forbiddenUntil > now
}
