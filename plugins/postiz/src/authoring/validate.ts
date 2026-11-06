/**
 * 服务端复核（authoring.md 四项复核链）：设置 / 字数 / 媒体 / 空内容，
 * 逐渠道返回拒绝项；复核只读，不产生任何写入（复核先于写入的铁律）。
 * The server-side review (the four-item chain): settings / length / media /
 * empty content, one rejection per channel; the review is read-only (review
 * precedes any write).
 * @module @veren/postiz/authoring/validate
 */
import type { ChannelCapability } from '../domain/contract.ts'
import type { ChannelRegistry } from '../channel/registry.ts'
import type { Rejection } from '../domain/errors.ts'
import type { SubmitInput } from '../domain/inputs.ts'
import type { IntegrationRow } from '../store/rows.ts'

/** 复核面依赖 / the review face's dependencies */
export interface ReviewFaces {
  readonly store: PublishingStorageLite
  readonly registry: ChannelRegistry
}

/** store 的复核只读面 / the store's read-only review face */
export interface PublishingStorageLite {
  integrations(): readonly IntegrationRow[]
}

/**
 * 复核一份提交输入：草稿只拒空内容，其余意图四项全跑（authoring.md 规则 2）。
 * Reviews one submission: a draft only refuses empty content; every other
 * intent runs the whole four-item chain (authoring.md rule 2).
 */
export async function validateInput(faces: ReviewFaces, input: SubmitInput): Promise<Rejection[]> {
  if (input.channels.length === 0) {
    return [{ integrationId: '', providerName: '', code: 'EMPTY_CONTENT', message: '提交里没有选择任何渠道（每份内容至少一个渠道）' }]
  }
  const rejections: Rejection[] = []
  for (const channel of input.channels) {
    const rejection = await reviewChannel(faces, input, channel)
    if (rejection !== undefined) rejections.push(rejection)
  }
  return rejections
}

/** 复核一个渠道提交；任何一项不合即返回一条拒绝 / reviews one channel submission; any failing item becomes one rejection */
async function reviewChannel(
  faces: ReviewFaces,
  input: SubmitInput,
  channel: SubmitInput['channels'][number],
): Promise<Rejection | undefined> {
  const integration = faces.store.integrations().find(
    (row) => row.id === channel.integrationId && row.organizationId === input.organizationId && row.deletedAt === undefined,
  )
  if (integration === undefined) {
    return rejection(channel.integrationId, channel.integrationId, 'CHANNEL_NOT_FOUND', '该渠道不存在或已解除连接，请重新连接')
  }
  const capability = faces.registry.capabilityOf(integration.providerIdentifier)
  if (capability === undefined) {
    return rejection(channel.integrationId, integration.providerIdentifier, 'CHANNEL_NOT_FOUND', `找不到渠道 ${integration.providerIdentifier} 的适配器`)
  }
  const rejected = emptyContent(capability, channel)
    ?? tooLong(capability, integration, channel)
    ?? await invalidMedia(capability, integration, channel)
    ?? invalidSettings(integration, channel)
  if (rejected !== undefined) return rejected
  return undefined
}

/** 空内容检查（正文与媒体同时为空拒绝；草稿也拒空内容）/ the empty-content check (empty on both refuses; a draft refuses too) */
function emptyContent(capability: ChannelCapability, channel: SubmitInput['channels'][number]): Rejection | undefined {
  const root = channel.items[0]
  if (root === undefined || (root.content.length === 0 && root.media.length === 0)) {
    return rejection(channel.integrationId, capability.identifier, 'EMPTY_CONTENT', `请至少为 ${capability.name} 填写文字或添加媒体`)
  }
  return undefined
}

/** 字数检查（上限依设置）/ the length check (the limit depends on settings) */
function tooLong(capability: ChannelCapability, integration: IntegrationRow, channel: SubmitInput['channels'][number]): Rejection | undefined {
  const limit = capability.maxLength(channel.settings)
  const body = channel.items[0]?.content ?? ''
  if (body.length <= limit) return undefined
  return rejection(integration.id, integration.providerIdentifier, 'TOO_LONG', `上限 ${limit} 字，当前 ${body.length} 字`)
}

/** 媒体检查（规则由适配器声明）/ the media check (the rules come from the adapter) */
async function invalidMedia(
  capability: ChannelCapability,
  integration: IntegrationRow,
  channel: SubmitInput['channels'][number],
): Promise<Rejection | undefined> {
  const verdict = await capability.validateMedia(channel.items[0]?.media ?? [], channel.settings)
  if (verdict === true) return undefined
  return rejection(integration.id, integration.providerIdentifier, 'MEDIA_INVALID', verdict)
}

/** 设置检查：判别字段必须匹配渠道标识 / the settings check: the discriminator must match the channel identifier */
function invalidSettings(integration: IntegrationRow, channel: SubmitInput['channels'][number]): Rejection | undefined {
  if (channel.settings.__type === integration.providerIdentifier) return undefined
  return rejection(
    integration.id,
    integration.providerIdentifier,
    'SETTINGS_INVALID',
    `渠道设置判别字段 ${String(channel.settings.__type)} 与渠道 ${integration.providerIdentifier} 不符`,
  )
}

/** 一条拒绝项 / one rejection line */
function rejection(integrationId: string, providerName: string, code: Rejection['code'], message: string): Rejection {
  return { integrationId, providerName, code, message }
}
