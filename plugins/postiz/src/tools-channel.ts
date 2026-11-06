/**
 * 渠道治理工具面：发起授权、完成授权、断开渠道、续期扫描（模型可调）。
 * 机密字段（令牌）永不出现在这些返回值里。
 * The channel-governance tool face: begin/complete authorization, disconnect,
 * and the renewal scan. Secret fields (tokens) never appear in these answers.
 * @module @veren/postiz/tools-channel
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { AuthGrant } from './domain/contract.ts'
import type { IntegrationRow } from './store/rows.ts'
import type { ChannelAction } from './channel/governance.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 渠道治理工具绑定 / the channel-governance tool bindings */
export interface ChannelToolBindings {
  /** 组织 id（单组织部署固定）/ the organization id (fixed on a single-tenant deployment) */
  readonly organizationId: string
  readonly beginAuthorization: (providerIdentifier: string) => Promise<AuthGrant>
  readonly completeAuthorization: (stateToken: string, code: string) => Promise<{ integration: IntegrationRow, updated: boolean }>
  readonly applyAction: (channelId: string, action: ChannelAction) => Promise<IntegrationRow>
  readonly renew: () => Promise<string[]>
  readonly quota: () => { plan: string, limit: number, used: number }
}

/** 装配渠道治理工具 / assembles the channel-governance tools */
export function createPostizChannelTools(bindings: ChannelToolBindings): Array<ReturnType<typeof defineTool>> {
  return [connectChannelTool(bindings), finishConnectTool(bindings), channelActionTool(bindings), renewChannelsTool(bindings)]
}

/** 渠道治理的组织上下文（工具内共用）/ the channel-governance org context (shared by the tools) */
interface ActionArgs {
  readonly channelId: string
  readonly action: 'disable' | 'enable' | 'disconnect' | 'reconnect'
}

/** connect_channel：发起授权（返回地址与一次性状态）/ connect_channel: begins authorization */
function connectChannelTool(bindings: ChannelToolBindings) {
  return defineTool({
    name: 'connect_channel',
    description: 'Begin connecting a channel: returns the authorization url to open and the one-time state token. 把 url 交给用户授权，随后用 finish_channel_connect 携带 code 与 state 完成。配额不足会以 QUOTA_EXCEEDED 拒绝。',
    parameters: {
      providerIdentifier: { type: 'string', required: true, description: '渠道标识（list_channels 的 catalog 里给）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly providerIdentifier: string }
        return dataValue(canonicalRecord(await bindings.beginAuthorization(input.providerIdentifier)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** finish_channel_connect：用一次性状态与授权码完成接入 / finish_channel_connect: completes the connection */
function finishConnectTool(bindings: ChannelToolBindings) {
  return defineTool({
    name: 'finish_channel_connect',
    description: 'Complete a channel connection with the one-time state token and the authorization code the platform returned. 状态一次性：过期、复用或跨组织一律 OAUTH_STATE_INVALID；同平台账号重复授权会更新既有渠道而不是新建。返回不含令牌。',
    parameters: {
      stateToken: { type: 'string', required: true, description: 'connect_channel 返回的一次性状态' },
      code: { type: 'string', required: true, description: '平台回调带回来的授权码' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly stateToken: string, readonly code: string }
        const result = await bindings.completeAuthorization(input.stateToken, input.code)
        return dataValue(canonicalRecord({ updated: result.updated, channel: publicChannelOf(result.integration) }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** channel_action：停用/启用/解除/重新授权 / channel_action: disable, enable, disconnect, reconnect */
function channelActionTool(bindings: ChannelToolBindings) {
  return defineTool({
    name: 'channel_action',
    description: 'Act on one connected channel: disable, enable, disconnect (soft delete, history kept), or reconnect (refresh the token of a REFRESH_NEEDED/DISABLED channel). 非法状态转移会被 VALIDATION_FAILED 拒绝并说明原因。',
    parameters: {
      channelId: { type: 'string', required: true },
      action: { type: 'string', required: true, description: 'disable|enable|disconnect|reconnect' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as ActionArgs
        const row = await bindings.applyAction(input.channelId, input.action)
        return dataValue(canonicalRecord({ channel: publicChannelOf(row), quota: bindings.quota() }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** renew_channels：立刻跑一轮到期续期（诊断/手动补跑）/ renew_channels: runs one renewal scan now */
function renewChannelsTool(bindings: ChannelToolBindings) {
  return defineTool({
    name: 'renew_channels',
    description: 'Run one token-renewal scan now: expiring channels renew, a refused renewal marks the channel REFRESH_NEEDED and sends the reconnect notice. 返回本次续期成功的渠道 id 与当前配额快照。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async () => {
      try {
        return dataValue(canonicalRecord({ renewed: await bindings.renew(), quota: bindings.quota() }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 渠道的对外投影（机密字段剔除）/ the channel's outward projection (secret fields stripped) */
export function publicChannelOf(row: IntegrationRow): Record<string, string> {
  return {
    id: row.id,
    provider: row.providerIdentifier,
    internalId: row.internalId,
    name: row.name,
    state: row.state,
    createdAt: row.createdAt,
    tokenExpiration: row.tokenExpiration ?? '',
    refreshable: row.refreshToken === undefined ? 'no' : 'yes',
  }
}
