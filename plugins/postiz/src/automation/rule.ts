/**
 * 订阅源规则执行（automation.md §4）：先去重后生成，**提交成功才写去重标记**——
 * 提交失败不能让条目被永久跳过。自动发布用 `creationMethod: AUTOPOST` 与人工区分。
 * The feed-rule run (automation.md §4): dedupe first, generate second, and only
 * mark an entry seen **after** the submission succeeded — a failed submit must not
 * skip the entry forever. Auto-published content carries `creationMethod: AUTOPOST`
 * so it stays auditable against manual work.
 * @module @veren/postiz/automation/rule
 */
import { randomUUID } from 'node:crypto'
import { DomainError } from '../domain/errors.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { AutopostRuleRow } from '../store/rows.ts'
import type { FeedEntry, FeedSource } from './feed.ts'
import type { SubmitInput } from '../domain/inputs.ts'
import type { PlanTier } from '../billing/quota.ts'

/** 规则执行依赖 / the rule run's faces */
export interface RuleFaces {
  readonly store: PublishingStorage
  readonly feeds: FeedSource
  /** 建议时隙（`useNextSlot` 时用）/ the suggested slot (used by `useNextSlot`) */
  readonly suggestSlot: (organizationId: string, fromUtc: string) => { readonly publishAtUtc: string }
  /** 内容提交（走完整的复核链）/ the submission (through the full review chain) */
  readonly submit: (input: SubmitInput) => Promise<{ readonly group: string }>
  /** 渠道的 provider（设置判别字段）/ the channel's provider (the settings discriminator) */
  readonly providerOf: (channelId: string, organizationId: string) => string | undefined
  /** 模型改写（可选；缺省用条目摘要）/ the model rewrite (optional; the entry summary otherwise) */
  readonly rewrite?: (entry: FeedEntry) => Promise<string>
  readonly nowUtc: () => string
  readonly plan: PlanTier
  readonly logger: { warn: (message: string) => void }
}

/** 一次规则执行结果 / one rule run's result */
export interface RuleRunResult {
  readonly created: string[]
  readonly skipped: string[]
}

/** 规则投影（工具与网关展示用）/ the rule's projection (for tools and the gateway) */
export function publicRuleOf(row: AutopostRuleRow): Record<string, string | number | boolean | readonly string[]> {
  return {
    id: row.id,
    feedUrl: row.feedUrl,
    title: row.title,
    channelIds: row.channelIds,
    useNextSlot: row.useNextSlot,
    onlyNew: row.onlyNew,
    addPicture: row.addPicture,
    rewriteWithModel: row.rewriteWithModel,
    active: row.active,
    createdAt: row.createdAt,
    ...(row.lastRunAt === undefined ? {} : { lastRunAt: row.lastRunAt }),
    ...(row.lastError === undefined ? {} : { lastError: row.lastError }),
  }
}

/** 缺省 id / the default id */
export function newRuleId(): string {
  return `ap-${randomUUID()}`
}

/**
 * 跑一条规则：未启用或没有渠道 → 什么也不做；订阅源取不到 → 记 lastError 等下一轮；
 * 条目看过去重表，命中即进跳过列表；提交成功才标记已发布。
 * Runs one rule: inactive or channel-less → nothing; an unreachable feed → record
 * lastError and wait for the next round; an entry already seen goes to the skip
 * list; only a successful submit marks the entry published.
 */
export async function runRule(faces: RuleFaces, ruleId: string): Promise<RuleRunResult> {
  const rule = faces.store.autopostRules().find((row) => row.id === ruleId)
  if (rule === undefined || !rule.active || rule.channelIds.length === 0) return { created: [], skipped: [] }
  const entries = await fetchEntries(faces, rule)
  if (entries === undefined) return { created: [], skipped: [] }
  const seen = seenKeysOf(faces, rule.id)
  const created: string[] = []
  const skipped: string[] = []
  for (const entry of entries) {
    if (seen.has(entry.id)) { skipped.push(entry.id); continue }
    const group = await publishEntry(faces, rule, entry)
    if (group === undefined) continue
    await faces.store.putAutopostSeen({
      ruleId: rule.id, entryId: entry.id, organizationId: rule.organizationId, groupId: group, createdAt: faces.nowUtc(),
    })
    created.push(group)
  }
  return { created, skipped }
}

/** 取条目；失败记为 lastError 并返回 undefined（等下一轮）/ reads the entries; a failure records lastError and answers undefined */
async function fetchEntries(faces: RuleFaces, rule: AutopostRuleRow): Promise<FeedEntry[] | undefined> {
  try {
    const entries = await faces.feeds.fetch(rule.feedUrl)
    await faces.store.putAutopostRule({ ...rule, lastRunAt: faces.nowUtc(), lastError: '' })
    return entries
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    faces.logger.warn(`postiz: the feed rule ${rule.id} could not read its source: ${reason}`)
    await faces.store.putAutopostRule({ ...rule, lastRunAt: faces.nowUtc(), lastError: reason.slice(0, 300) })
    return undefined
  }
}

/** 已发布条目标识集合 / the set of already-published entry ids */
function seenKeysOf(faces: RuleFaces, ruleId: string): ReadonlySet<string> {
  return new Set(faces.store.autopostSeen().filter((row) => row.ruleId === ruleId).map((row) => row.entryId))
}

/** 提交一条条目；失败返回 undefined（不写去重标记，下一轮重试）/ submits one entry; a failure answers undefined (no seen mark, so the next round retries) */
async function publishEntry(faces: RuleFaces, rule: AutopostRuleRow, entry: FeedEntry): Promise<string | undefined> {
  const content = await contentOf(faces, rule, entry)
  const publishAt = publishAtOf(faces, rule)
  try {
    const result = await faces.submit(inputOf(faces, rule, content, publishAt))
    return result.group
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    faces.logger.warn(`postiz: the feed rule ${rule.id} could not submit entry ${entry.id}: ${reason}`)
    await faces.store.putAutopostRule({ ...rule, lastRunAt: faces.nowUtc(), lastError: reason.slice(0, 300) })
    return undefined
  }
}

/** 提交失败的原因：复核拒绝时把逐条拒绝并进句子，排查不用再去猜 / the submission failure: a review refusal folds its per-channel lines in, so diagnostics never guess */
function submitReasonOf(error: unknown): string {
  if (error instanceof DomainError && error.rejections !== undefined && error.rejections.length > 0) {
    const lines = error.rejections.map((rejection) => rejection.message).join('；')
    return `${error.message}：${lines}`
  }
  return error instanceof Error ? error.message : String(error)
}

/** 正文：需要改写且有能力才改写，否则用摘要 / the content: rewritten when asked and capable, the summary otherwise */
async function contentOf(faces: RuleFaces, rule: AutopostRuleRow, entry: FeedEntry): Promise<string> {
  if (rule.rewriteWithModel && faces.rewrite !== undefined) return await faces.rewrite(entry)
  return entry.summary.length > 0 ? entry.summary : entry.title
}

/** 发布时刻：占推荐时隙或当前时刻 / the moment: the suggested slot or now */
function publishAtOf(faces: RuleFaces, rule: AutopostRuleRow): string {
  if (!rule.useNextSlot) return faces.nowUtc()
  return faces.suggestSlot(rule.organizationId, faces.nowUtc()).publishAtUtc
}

/** 规则 → 提交入参（每个渠道一条根，创建方法 AUTOPOST）/ the rule → the submission input (one root per channel, AUTOPOST creation) */
function inputOf(faces: RuleFaces, rule: AutopostRuleRow, content: string, publishAt: string): SubmitInput {
  return {
    organizationId: rule.organizationId,
    intent: 'schedule',
    publishAt,
    shortLinks: false,
    creationMethod: 'AUTOPOST',
    channels: rule.channelIds.map((channelId) => ({
      integrationId: channelId,
      /** 设置判别字段按渠道行补齐（与手动提交同一规则）/ the settings discriminator comes from the channel row (the same rule as a manual submit) */
      settings: { __type: faces.providerOf(channelId, rule.organizationId) ?? 'mock' },
      items: [{ content, delayMinutes: 0, media: [] }],
    })),
  }
}
