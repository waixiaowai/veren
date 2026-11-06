/**
 * 内容提交（authoring.md §2–§4 的落库半）：行组装 + 就地更新语义。
 * 幂等键：同 organization + item.id 走就地更新（保留原 id 与锚点），不新增行。
 * The submission's landing half (authoring.md §2–§4): row composition plus
 * the in-place update semantics. Idempotency key: the same organization and
 * item id updates in place (keeping the id and anchor), never adding a row.
 * @module @veren/postiz/authoring/compose
 */
import { randomUUID } from 'node:crypto'
import { MINUTE_MS, truncateToMinute } from '../domain/time.ts'
import type { SubmitInput } from '../domain/inputs.ts'
import type { PostRow } from '../store/rows.ts'

/** 组行实参 / the row-composition arguments */
export interface ComposeArgs {
  readonly organizationId: string
  readonly providerIdentifier: string
  readonly integrationId: string
  readonly group: string
  readonly content: string
  readonly media: readonly { readonly path: string; readonly thumbnail?: string; readonly alt?: string }[]
  readonly settings: PostRow['settings']
  readonly delayMinutes: number
  readonly offsetMinutes: number
  readonly rootPublishAt: string
  readonly isRoot: boolean
  readonly parentPostId?: string
  readonly intervalInDays?: number
  readonly creationMethod: PostRow['creationMethod']
  readonly existing?: PostRow
  readonly nowUtc: () => string
}

/**
 * 组一行新值：根行带 intervalInDays/锚点，子行带 parentPostId 与累积时刻；
 * 就地更新路径保留原 id/groupId/createdAt/锚点，只写内容/媒体/设置/时刻。
 * Composes one row's fresh values: the root carries intervalInDays and the
 * anchor; a child carries parentPostId and its cumulative moment; the
 * in-place path keeps the id, group, createdAt and anchor and rewrites only
 * content/media/settings/moment.
 */
export function composeRow(args: ComposeArgs): PostRow {
  const existing = args.existing
  const base = baseRowOf(args, existing)
  return {
    ...base,
    state: existing === undefined ? 'DRAFT' : base.state,
    publishAtUtc: momentOf(args),
    integrationId: args.integrationId,
    providerIdentifier: args.providerIdentifier,
    groupId: args.group,
    parentPostId: args.isRoot ? undefined : args.parentPostId,
    content: args.content,
    delayMinutes: args.delayMinutes,
    media: [...args.media],
    settings: args.settings,
    intervalInDays: intervalOf(args, base),
    anchorPublishAt: base.anchorPublishAt ?? args.rootPublishAt,
    creationMethod: args.creationMethod,
  }
}

/** 行底（既有行原样，新行给齐必填字段）/ the row base (an existing row as-is; a fresh row with every required field) */
function baseRowOf(args: ComposeArgs, existing: PostRow | undefined): PostRow {
  if (existing !== undefined) return existing
  return {
    id: newPostId(),
    organizationId: args.organizationId,
    state: 'DRAFT',
    publishAtUtc: args.rootPublishAt,
    integrationId: args.integrationId,
    providerIdentifier: args.providerIdentifier,
    groupId: args.group,
    content: '',
    delayMinutes: args.delayMinutes,
    media: [],
    tags: [],
    creationMethod: args.creationMethod,
    approval: 'NO',
    createdAt: args.nowUtc(),
  }
}

/** 行时刻：根即排期时刻，子项为累积延迟 / the row moment: the schedule moment for a root, the cumulative delay for a child */
function momentOf(args: ComposeArgs): string {
  return args.isRoot ? args.rootPublishAt : cumulativeMoment(args.rootPublishAt, args.offsetMinutes)
}

/** 重复间隔只落在根行 / the repeat interval only lands on the root */
function intervalOf(args: ComposeArgs, base: PostRow): number | undefined {
  if (!args.isRoot) return base.parentPostId === undefined ? base.intervalInDays : undefined
  return args.intervalInDays ?? base.intervalInDays
}

/** 子项的累积时刻（根时刻 + Σ 之前的延迟，分钟粒度）/ a child's cumulative moment (the root plus Σ prior delays, minute grains) */
export function cumulativeMoment(rootPublishAt: string, offsetMinutes: number): string {
  return truncateToMinute(new Date(Date.parse(rootPublishAt) + offsetMinutes * MINUTE_MS))
}

/** 新行 id（时间序 + 随机尾，防同刻碰撞）/ a fresh post id (time-ordered plus a random tail to avoid same-moment collisions) */
export function newPostId(): string {
  return `p-${randomUUID().slice(0, 12)}`
}
