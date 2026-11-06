/**
 * 渠道授权（channel.md §3–§4）：一次性状态绑定组织、换取凭据、过期即失效。
 * 同一组织同一平台账号只保留一条渠道记录——重复授权更新而非新建（C2）。
 * The channel authorization (channel.md §3–§4): a one-time state bound to the
 * organization, the credential exchange, and expiry as a hard stop. One record
 * per platform account per organization — a re-authorization updates instead
 * of creating (C2).
 * @module @veren/postiz/channel/authorization
 */
import { randomUUID } from 'node:crypto'
import { DomainError } from '../domain/errors.ts'
import type { AuthGrant, ChannelCredential } from '../domain/contract.ts'
import type { ChannelRegistry } from './registry.ts'
import type { IntegrationRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'

/** 授权面依赖 / the authorization faces */
export interface AuthorizationFaces {
  readonly store: PublishingStorage
  readonly registry: ChannelRegistry
  /** 配额判定（C1：free 档一条渠道上限）/ the quota judgement (C1: the free tier's channel cap) */
  readonly assertQuota?: (organizationId: string, reauthorizing: boolean) => void
  readonly nowUtc: () => string
}

/** 发起授权：生成授权地址与一次性状态（状态与组织绑定、有有效期）/
 * begins authorization: the url plus a one-time state (bound to the org, with a lifetime) */
export async function beginAuthorization(
  faces: AuthorizationFaces,
  input: { readonly organizationId: string, readonly providerIdentifier: string, readonly instanceUrl?: string },
): Promise<AuthGrant> {
  const adapter = faces.registry.adapterOf(input.providerIdentifier)
  if (adapter === undefined) {
    throw new DomainError('CHANNEL_NOT_FOUND', { message: `找不到渠道 ${input.providerIdentifier} 的适配器` })
  }
  if (adapter.beginAuthorization === undefined) {
    throw new DomainError('VALIDATION_FAILED', { message: `渠道 ${input.providerIdentifier} 不支持授权接入` })
  }
  const grant = await adapter.beginAuthorization(input.organizationId, input.instanceUrl)
  const expiresAt = new Date(Date.parse(faces.nowUtc()) + grant.expiresInSeconds * 1000).toISOString()
  await faces.store.putOauthState({
    state: grant.stateToken,
    organizationId: input.organizationId,
    providerIdentifier: input.providerIdentifier,
    expiresAt,
    ...(input.instanceUrl === undefined ? {} : { instanceUrl: input.instanceUrl }),
  })
  return grant
}

/** 授权结果 / the authorization completion's answer */
export interface AuthorizedChannel {
  readonly integration: IntegrationRow
  /** 是否更新了既有渠道（C2） / whether an existing channel was updated (C2) */
  readonly updated: boolean
}

/**
 * 完成授权：消费一次性状态（过期/跨组织/复用一律拒绝，C3），换取凭据并
 * 按"组织 + 平台账号"更新或新建渠道记录。
 * Completes authorization: consumes the one-time state (expired, cross-org and
 * replayed states are all refused, C3), exchanges the code for a credential,
 * and updates or creates the record keyed by organization + platform account.
 */
export async function completeAuthorization(
  faces: AuthorizationFaces,
  input: { readonly organizationId: string, readonly stateToken: string, readonly code: string },
): Promise<AuthorizedChannel> {
  const state = faces.store.oauthStates().find((row) => row.state === input.stateToken)
  if (state === undefined || state.organizationId !== input.organizationId) {
    throw new DomainError('OAUTH_STATE_INVALID', { message: '授权状态无效或不属于当前组织，请重新发起授权' })
  }
  if (Date.parse(state.expiresAt) <= Date.parse(faces.nowUtc())) {
    await faces.store.deleteOauthState(state.state)
    throw new DomainError('OAUTH_STATE_INVALID', { message: '授权已过期，请重新发起授权' })
  }
  /** 消费即失效：先删状态再换取凭据（重放不会创建第二条渠道）/ consuming kills it: delete before the exchange */
  await faces.store.deleteOauthState(state.state)
  const credential = await exchange(faces, state.providerIdentifier, input.code, state.instanceUrl)
  const existing = findAccount(faces.store, input.organizationId, state.providerIdentifier, credential.internalId)
  faces.assertQuota?.(input.organizationId, existing !== undefined)
  const integration = rowFrom(credential, existing, {
    organizationId: input.organizationId,
    providerIdentifier: state.providerIdentifier,
    nowUtc: faces.nowUtc,
    ...(state.instanceUrl === undefined ? {} : { instanceUrl: state.instanceUrl }),
  })
  await faces.store.putIntegration(integration)
  return { integration, updated: existing !== undefined }
}

/** 换取凭据（适配器失败 → 结构化拒绝）/ exchanges the credential (an adapter failure becomes a structured refusal) */
async function exchange(faces: AuthorizationFaces, providerIdentifier: string, code: string, instanceUrl: string | undefined): Promise<ChannelCredential> {
  const adapter = faces.registry.adapterOf(providerIdentifier)
  if (adapter === undefined || adapter.completeAuthorization === undefined) {
    throw new DomainError('CHANNEL_NOT_FOUND', { message: `渠道 ${providerIdentifier} 不支持授权接入` })
  }
  try {
    return await adapter.completeAuthorization(code, instanceUrl === undefined ? {} : { instanceUrl })
  } catch (error: unknown) {
    throw new DomainError('OAUTH_SCOPE_MISSING', {
      message: `授权换取凭据失败：${error instanceof Error ? error.message : String(error)}`,
    })
  }
}

/** 找同组织同平台账号的既有渠道 / finds the existing channel of the same account in the organization */
function findAccount(store: PublishingStorage, organizationId: string, providerIdentifier: string, internalId: string): IntegrationRow | undefined {
  return store.integrations().find((row) => row.organizationId === organizationId
    && row.providerIdentifier === providerIdentifier
    && row.internalId === internalId
    && row.deletedAt === undefined)
}

/** 凭据 → 渠道行（既有行保留其 id/时隙/创建时刻，只换令牌）/ credential → the channel row (an existing row keeps id/slots/createdAt; only the token swaps) */
function rowFrom(
  credential: ChannelCredential,
  existing: IntegrationRow | undefined,
  meta: { organizationId: string, providerIdentifier: string, nowUtc: () => string, instanceUrl?: string },
): IntegrationRow {
  const fresh: IntegrationRow = {
    id: existing?.id ?? `i-${randomUUID().slice(0, 12)}`,
    organizationId: meta.organizationId,
    internalId: credential.internalId,
    providerIdentifier: meta.providerIdentifier,
    name: credential.profileName ?? credential.internalId,
    token: credential.accessToken,
    state: 'ACTIVE',
    postingTimes: existing?.postingTimes ?? [540, 600, 660],
    createdAt: existing?.createdAt ?? meta.nowUtc(),
    ...(credential.refreshToken === undefined ? {} : { refreshToken: credential.refreshToken }),
    ...(credential.expiresAtUtc === undefined ? {} : { tokenExpiration: credential.expiresAtUtc }),
    ...(existing?.customName === undefined ? {} : { customName: existing.customName }),
    ...(meta.instanceUrl === undefined ? {} : { instanceUrl: meta.instanceUrl }),
  }
  return fresh
}
