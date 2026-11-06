/**
 * 内容提交（authoring.md §2–§4）：复核 → 整组落库 → 作业登记。
 * 幂等键与护栏：同 organization+item.id 走就地更新（不新增行）；已发布根
 * 不带重发意图一律拒绝；草稿不登记作业。登记失败不回滚，交补偿扫描。
 * The submission (authoring.md §2–§4): review → whole-group landing → job
 * registration. Idempotency keys and guards: the same organization and item
 * id updates in place; a published root without republish intent is refused;
 * a draft registers no job; a failed registration never rolls back — it
 * falls to the compensation sweep.
 * @module @veren/postiz/authoring/submit
 */
import { DomainError, type Rejection } from '../domain/errors.ts'
import type { SubmitInput, SubmitResult } from '../domain/inputs.ts'
import type { PostRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'
import { truncateToMinute, normalizeUtcMoment } from '../domain/time.ts'
import { validateInput, type ReviewFaces } from './validate.ts'
import { composeRow, newPostId } from './compose.ts'
import { assertMediaReady } from '../media/readiness.ts'

/** 提交面依赖 / the submission's faces */
export interface SubmitFaces extends ReviewFaces {
  readonly store: PublishingStorage
  /** 作业登记（每渠道根一条）；失败由补偿扫描兜底 / job registration (one per root); a failure falls to the sweep */
  readonly startWorkflows: (rootPostIds: readonly string[], publishAtUtc: string, intervalInDays?: number) => Promise<boolean[]>
  /** 可注入时钟 / the injectable clock */
  readonly nowUtc: () => string
  /** 内容组月配额判定（P2；缺省=本部署不计） / the monthly content-group quota (P2; absent = this deployment does not count) */
  readonly assertContentQuota?: (organizationId: string) => void
}

/**
 * 提交一份内容组；返回组标识、每渠道根标识与状态。
 * Submits one content group; answers the group, one root id per channel and the state.
 */
export async function submit(faces: SubmitFaces, input: SubmitInput): Promise<SubmitResult> {
  await guardInput(faces, input)
  const group = input.group ?? `g-${newPostId()}`
  const rootPostIds: string[] = []
  for (const channel of input.channels) {
    const ids = await landChannel(faces, input, channel, group)
    rootPostIds.push(ids[0] ?? '')
  }
  const publishAt = publishAtOf(faces, input)
  let workflowStarted = false
  if (input.intent === 'schedule' || input.intent === 'now') {
    rootPostIds[0] ??= ''
    const started = await faces.startWorkflows(rootPostIds, publishAt)
    workflowStarted = started.length > 0 && started.every(Boolean)
  }
  return { group, rootPostIds, publishAtUtc: publishAt, state: input.intent === 'draft' ? 'DRAFT' : 'QUEUE', workflowStarted }
}

/** 媒体可用性闸门（M3：处理中/失败/已删的素材不能投递，草稿不受限）/ the media readiness gate (M3: processing, failed or deleted assets cannot be delivered; drafts are exempt) */
function guardMediaReady(faces: SubmitFaces, input: SubmitInput): void {
  for (const channel of input.channels) {
    const refs = channel.items.flatMap((item) => item.media)
    assertMediaReady(faces.store, refs)
  }
}

/** 提交前的复核（复核先于任何写入）/ the pre-landing review (review precedes any write) */
async function guardInput(faces: SubmitFaces, input: SubmitInput): Promise<void> {
  if (input.channels.length === 0) {
    rejectionThrow([{ integrationId: '', providerName: '', code: 'EMPTY_CONTENT', message: '提交里没有选择任何渠道（每份内容至少一个渠道）' }])
  }
  const rejections = await validateInput(faces, input)
  const relevant = input.intent === 'draft'
    ? rejections.filter((rejection) => rejection.code === 'EMPTY_CONTENT' || rejection.code === 'CHANNEL_NOT_FOUND')
    : rejections
  if (relevant.length > 0) rejectionThrow(relevant)
  if (input.intent !== 'draft') guardMediaReady(faces, input)
  faces.assertContentQuota?.(input.organizationId)
  await guardPublished(faces, input)
}

/** 复核失败 → 422 VALIDATION_FAILED（携带全部拒绝项）/ a failed review → the 422 carrying every rejection */
function rejectionThrow(rejections: readonly Rejection[]): never {
  throw new DomainError('VALIDATION_FAILED', { rejections, message: '内容复核未通过，请修正标出的问题' })
}

/** 已发布根不带重发意图拒绝（A4 / ALREADY_PUBLISHED 403）/ a published root without republish intent is refused (A4, a 403) */
async function guardPublished(faces: SubmitFaces, input: SubmitInput): Promise<void> {
  if (input.intent !== 'schedule' && input.intent !== 'now') return
  if (input.republish === true) return
  for (const channel of input.channels) {
    const existingId = channel.items[0]?.id
    if (existingId === undefined) continue
    const existing = faces.store.posts().find((row) => row.id === existingId && row.organizationId === input.organizationId && row.deletedAt === undefined)
    if (existing?.state === 'PUBLISHED') {
      throw new DomainError('ALREADY_PUBLISHED', { message: `内容 ${existing.id} 已发布于 ${existing.publishAtUtc}，如需再次发布请选择重发` })
    }
  }
}

/** 一个渠道的整组落库：items[0] 为根，其余为转发链子行（parent = 前一项的行 id）/
 * lands one channel: items[0] is the root, the rest are chain children (parent = the previous row's id) */
async function landChannel(faces: SubmitFaces, input: SubmitInput, channel: SubmitInput['channels'][number], group: string): Promise<string[]> {
  const ids: string[] = []
  let parentPostId: string | undefined
  let elapsed = 0
  for (let index = 0; index < channel.items.length; index++) {
    const item = channel.items[index]!
    const isRoot = index === 0
    const row = await landOne(faces, input, channel, group, item, index, isRoot, elapsed, parentPostId)
    if (isRoot && row.intervalInDays !== undefined && row.anchorPublishAt === undefined) {
      await faces.store.putPost({ ...row, anchorPublishAt: row.publishAtUtc })
    }
    parentPostId = row.id
    elapsed += item.delayMinutes
    ids.push(row.id)
  }
  return ids
}

/** 落库一行：既有行就地更新，新行初始 DRAFT，排期意图统一 QUEUE / lands one row: an existing row updates in place; a fresh row starts DRAFT; scheduling intents uniformly QUEUE */
async function landOne(
  faces: SubmitFaces,
  input: SubmitInput,
  channel: SubmitInput['channels'][number],
  group: string,
  item: SubmitInput['channels'][number]['items'][number],
  index: number,
  isRoot: boolean,
  elapsedBefore: number,
  parentPostId: string | undefined,
): Promise<PostRow> {
  const publishAt = publishAtOf(faces, input)
  const existing = findExisting(faces, input, item.id)
  if (existing?.state === 'ERROR' && input.intent === 'update') {
    throw new DomainError('VALIDATION_FAILED', { message: '失败内容只改设置无效，请先重新排期' })
  }
  const row = composeRow({
    organizationId: input.organizationId,
    providerIdentifier: providerOf(faces, input, channel),
    integrationId: channel.integrationId,
    group,
    content: item.content,
    media: item.media,
    settings: channel.settings,
    delayMinutes: item.delayMinutes,
    offsetMinutes: elapsedBefore + item.delayMinutes,
    rootPublishAt: publishAt,
    isRoot,
    parentPostId,
    intervalInDays: inputIntervalOf(input),
    creationMethod: input.creationMethod,
    existing,
    nowUtc: faces.nowUtc,
  })
  const queued: PostRow = { ...row, state: stateOf(input, row, existing) }
  await faces.store.putPost(queued)
  return queued
}

/** 提交时刻：schedule/now 用请求（非法格式抛 422），draft/update 保留当前 /
 * the submission moment: schedule/now uses the request (an invalid format throws 422); draft/update keeps the current */
function publishAtOf(faces: SubmitFaces, input: SubmitInput): string {
  if (input.intent === 'schedule' || input.intent === 'now') {
    return normalizeUtcMoment(input.publishAt)
  }
  return truncateToMinute(new Date(faces.nowUtc()))
}

/** 重复间隔的输入透传（组级属性）/
 * passes the repeat interval through (a group-level fact) */
function inputIntervalOf(input: SubmitInput): number | undefined {
  return input.intervalInDays
}

/** 状态走向：schedule/now ⇒ QUEUE；update 保留既有；新鲜行（草稿）⇒ DRAFT /
 * the state move: schedule/now ⇒ QUEUE; update keeps the existing; a fresh row (draft) ⇒ DRAFT */
function stateOf(input: SubmitInput, row: PostRow, existing: PostRow | undefined): PostRow['state'] {
  if (input.intent === 'schedule' || input.intent === 'now') return 'QUEUE'
  if (input.intent === 'draft') return 'DRAFT'
  return row.state === 'PUBLISHED' && existing !== undefined ? 'PUBLISHED' : 'DRAFT'
}

/** 判别渠道提供的 provider 行 / resolves the provider identifier of the submitted channel */
function providerOf(faces: SubmitFaces, input: SubmitInput, channel: SubmitInput['channels'][number]): string {
  return faces.store.integrations().find((row) => row.id === channel.integrationId && row.organizationId === input.organizationId)?.providerIdentifier ?? channel.settings.__type
}

/** 找既有行（就地更新；跨组织视为不存在）/ finds an existing row (in-place; cross-organization counts as absent) */
function findExisting(faces: SubmitFaces, input: SubmitInput, itemId: string | undefined): PostRow | undefined {
  if (itemId === undefined) return undefined
  return faces.store.posts().find((row) => row.id === itemId && row.organizationId === input.organizationId && row.deletedAt === undefined)
}
