/**
 * 渠道的对外投影：机密字段（令牌、刷新令牌）永不出现。
 * HTTP 网关、页面与工具共用这一份投影，避免三处各写一遍漏字段。
 * The channel's outward projection: secret fields (token, refresh token) never
 * appear. The HTTP gateway, the pages and the tools share this one projection,
 * so no surface can leak a field by forgetting to strip it.
 * @module @veren/postiz/channel/view
 */
import type { IntegrationRow } from '../store/rows.ts'

/** 渠道对外行 / the channel's outward row */
export interface ChannelPublicView {
  readonly id: string
  readonly provider: string
  readonly internalId: string
  readonly name: string
  readonly state: IntegrationRow['state']
  readonly createdAt: string
  readonly tokenExpiration: string
  readonly refreshable: 'yes' | 'no'
  /** 自建实例地址（缺省=平台官方实例）/ the custom instance url (absent = the platform's own instance) */
  readonly instanceUrl?: string
}

/** 投影一行渠道（无令牌）/ projects one channel row (no token) */
export function publicChannelOf(row: IntegrationRow): ChannelPublicView {
  return {
    id: row.id,
    provider: row.providerIdentifier,
    internalId: row.internalId,
    name: row.name,
    state: row.state,
    createdAt: row.createdAt,
    tokenExpiration: row.tokenExpiration ?? '',
    refreshable: row.refreshToken === undefined ? 'no' : 'yes',
    ...(row.instanceUrl === undefined ? {} : { instanceUrl: row.instanceUrl }),
  }
}
