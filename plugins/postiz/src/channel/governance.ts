/**
 * 渠道生命周期与令牌治理（channel.md §2/§4，C4–C6/SY7/SY8）：
 * 状态转移守卫、到期续期扫描、投递时未授权的"刷新一次再试一次"。
 * 令牌失效前置为可提示状态——绝不等到发布那一刻才发现。
 * The channel lifecycle and token governance (channel.md §2/§4, C4–C6 /
 * SY7 / SY8): the guarded state transitions, the expiry renewal scan, and the
 * "refresh once, retry once" path for an unauthorized response at delivery
 * time. A dead token becomes a visible state before a publish moment, never at
 * that moment.
 * @module @veren/postiz/channel/governance
 */
import { DomainError } from '../domain/errors.ts'
import type { ChannelCredential, ChannelContext } from '../domain/contract.ts'
import type { ChannelRegistry } from './registry.ts'
import type { IntegrationRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'

/** 适配器调用上下文：自建实例地址随渠道行一起交给适配器 / the adapter call context: the custom instance url travels with the channel row */
function contextOf(row: IntegrationRow): ChannelContext {
  return row.instanceUrl === undefined ? {} : { instanceUrl: row.instanceUrl }
}

/** 治理面依赖 / the governance faces */
export interface GovernanceFaces {
  readonly store: PublishingStorage
  readonly registry: ChannelRegistry
  /** 需重连通知（站内）/ the reconnect notice (in-site) */
  readonly notifyReconnect: (row: IntegrationRow, reason: string) => Promise<void>
  readonly nowMs: () => number
  readonly nowUtc: () => string
}

/** 允许的用户动作（与 states.md 的渠道状态机一致）/ the user actions (the channel state machine of states.md) */
export type ChannelAction = 'disable' | 'enable' | 'disconnect' | 'reconnect'

/** 非法转移 → 结构化拒绝（states.md 非法转移表）/ an illegal transition → the structured refusal */
const ILLEGAL: Readonly<Record<string, string>> = {
  'DISABLED:enable': 'ok',
  'ACTIVE:disable': 'ok',
  'ACTIVE:disconnect': 'ok',
  'DISABLED:disconnect': 'ok',
  'REFRESH_NEEDED:disconnect': 'ok',
}

/**
 * 用户动作的状态守卫：非法转移一律以 `VALIDATION_FAILED` 拒绝并说明原因。
 * The state guard for user actions: an illegal transition is refused with
 * `VALIDATION_FAILED` and a reason.
 */
export async function applyChannelAction(
  faces: GovernanceFaces,
  input: { readonly organizationId: string, readonly channelId: string, readonly action: ChannelAction },
): Promise<IntegrationRow> {
  const row = liveChannel(faces.store, input.organizationId, input.channelId)
  if (row === undefined) {
    throw new DomainError('CHANNEL_NOT_FOUND', { message: `渠道 ${input.channelId} 不存在或已解除连接` })
  }
  if (input.action === 'reconnect') return await reconnect(faces, row)
  const key = `${row.state}:${input.action}`
  if (ILLEGAL[key] === undefined) {
    throw new DomainError('VALIDATION_FAILED', {
      message: `渠道当前状态 ${row.state} 不允许「${actionLabel(input.action)}」，请先重新授权或解除连接`,
    })
  }
  const next: IntegrationRow = input.action === 'disconnect'
    ? { ...row, state: 'DELETED', deletedAt: faces.nowUtc() }
    : { ...row, state: input.action === 'disable' ? 'DISABLED' : 'ACTIVE' }
  await faces.store.putIntegration(next)
  return next
}

/** 动作标签（文案用）/ the action label (for copy) */
function actionLabel(action: ChannelAction): string {
  return action === 'disable' ? '停用' : action === 'enable' ? '启用' : action === 'disconnect' ? '解除连接' : '重新授权'
}

/** 存活渠道行 / the live channel row */
export function liveChannel(store: PublishingStorage, organizationId: string, channelId: string): IntegrationRow | undefined {
  return store.integrations().find((row) => row.id === channelId && row.organizationId === organizationId && row.deletedAt === undefined)
}

/**
 * 重新授权：同一渠道记录换令牌回 ACTIVE（C2/SY8——历史内容仍归属该渠道）。
 * Re-authorizes: the same record swaps its token and returns to ACTIVE (C2 /
 * SY8 — the history keeps belonging to this channel).
 */
async function reconnect(faces: GovernanceFaces, row: IntegrationRow): Promise<IntegrationRow> {
  if (row.state !== 'REFRESH_NEEDED' && row.state !== 'DISABLED') {
    throw new DomainError('VALIDATION_FAILED', { message: '渠道当前可用，无需重新授权' })
  }
  const adapter = faces.registry.adapterOf(row.providerIdentifier)
  const credential = await adapter?.refresh?.(row.refreshToken, contextOf(row))
  if (credential === undefined) {
    throw new DomainError('RECONNECT_REQUIRED', { message: '渠道授权已失效，请重新发起授权流程' })
  }
  return await storeCredential(faces, row, credential)
}

/** 写回新凭据（单写覆盖旧令牌，状态回 ACTIVE）/ writes the fresh credential back (single write; state returns to ACTIVE) */
export async function storeCredential(faces: GovernanceFaces, row: IntegrationRow, credential: ChannelCredential): Promise<IntegrationRow> {
  const next: IntegrationRow = {
    ...row,
    token: credential.accessToken,
    state: 'ACTIVE',
    ...(credential.refreshToken === undefined ? {} : { refreshToken: credential.refreshToken }),
    ...(credential.expiresAtUtc === undefined ? {} : { tokenExpiration: credential.expiresAtUtc }),
  }
  await faces.store.putIntegration(next)
  return next
}

/**
 * 续期扫描（SY7/C4）：对即将到期的渠道续期一次；被拒即置 REFRESH_NEEDED 并通知。
 * 等待由宿主 tick 驱动（本仓没有函数级定时器内核），语义与设计稿的 renewLoop 一致。
 * The renewal scan (SY7 / C4): renew each channel that is close to expiry;
 * a refusal marks REFRESH_NEEDED and notifies. The waiting is driven by the
 * host tick (this repo has no function-level timer kernel); the semantics
 * match the design's renewLoop.
 */
export async function renewExpiring(faces: GovernanceFaces, windowMs = 5 * 60_000): Promise<string[]> {
  const renewed: string[] = []
  for (const row of faces.store.integrations()) {
    if (!isRenewable(row, faces.nowMs(), windowMs)) continue
    const adapter = faces.registry.adapterOf(row.providerIdentifier)
    const credential = await adapter?.refresh?.(row.refreshToken, contextOf(row))
    if (credential === undefined) {
      await faces.store.putIntegration({ ...row, state: 'REFRESH_NEEDED' })
      await faces.notifyReconnect(row, 'TOKEN_REFRESH_FAILED')
      continue
    }
    await storeCredential(faces, row, credential)
    renewed.push(row.id)
  }
  return renewed
}

/** 是否该续期：ACTIVE、有刷新令牌、有到期时刻且窗口内 / whether to renew: ACTIVE, renewable, expiring within the window */
function isRenewable(row: IntegrationRow, nowMs: number, windowMs: number): boolean {
  if (row.state !== 'ACTIVE' || row.refreshToken === undefined || row.tokenExpiration === undefined) return false
  const expiry = Date.parse(row.tokenExpiration)
  if (!Number.isFinite(expiry)) return false
  return expiry - nowMs <= windowMs
}

/**
 * 投递时命中未授权：刷新一次再试一次（C6）。刷新被拒 → 需重连。
 * An unauthorized response at delivery time: refresh once and retry once
 * (C6). A refused refresh moves the channel to "reconnect needed".
 */
export async function refreshForRetry(
  faces: GovernanceFaces,
  row: IntegrationRow,
): Promise<{ readonly integration: IntegrationRow, readonly retryable: boolean }> {
  const adapter = faces.registry.adapterOf(row.providerIdentifier)
  const credential = await adapter?.refresh?.(row.refreshToken, contextOf(row))
  if (credential === undefined) {
    await faces.store.putIntegration({ ...row, state: 'REFRESH_NEEDED' })
    await faces.notifyReconnect(row, 'USER_REVOKED')
    return { integration: { ...row, state: 'REFRESH_NEEDED' }, retryable: false }
  }
  return { integration: await storeCredential(faces, row, credential), retryable: true }
}
