/**
 * 发布库的类型化访问器：域句柄开关 + 每表一个显式方法集（照 zhihu-ops 惯例，
 * 不写泛型访问器）。键形状在这里定死——post 按内容 id，组扫描靠内存过滤，
 * 因此"同组重复提交"天然可读出整组既有根，且天然幂等。
 * The publishing store's typed accessor: the domain handle plus one explicit
 * method set per table (the zhihu-ops convention; no generic accessor). The
 * key shapes pin here — a post keys by its id, group scans filter in memory —
 * so a resubmitted group reads out its existing roots and stays idempotent.
 * @module @veren/postiz/store/store
 */
import type { Context } from '@deepseek-ai/cordis'
import { POSTIZ_DOMAIN_NAME, postizDomain } from './schema.ts'
import type { PostizStore } from './schema.ts'
import type {
  AiUsageRow,
  ApiKeyRow,
  AutopostRuleRow,
  AutopostSeenRow,
  CommentRow,
  MembershipRow,
  AttemptRow, IntegrationRow, MailOutboxRow, MailPreferenceRow, MediaRow, OauthStateRow,
  PostErrorRow, PostRow, WebhookDeliveryRow, WebhookRow,
} from './rows.ts'
import type { EffectRow } from '@veren/effects'

/**
 * 错误账的键：`内容 id + 分隔符 + 时刻戳`（追加写天然稳定）。
 * The error-ledger key: content id + separator + moment (append-only is naturally stable).
 */
export function postErrorKey(postId: string, atUtc: string): string {
  return `${postId}::${atUtc}`
}

/** 尝试账键 / the attempt ledger key */
export function attemptKey(postId: string, attemptNo: number): string {
  return `${postId}::${attemptNo}`
}

/**
 * 发布库。
 * The publishing store.
 */
export class PublishingStorage {
  private domain: PostizStore | undefined

  /** 打开域；上次激活留下的句柄先关 / opens the domain; closes a stale handle first */
  async open(ctx: Context): Promise<void> {
    const stale = ctx.storageDomain.get(POSTIZ_DOMAIN_NAME)
    if (stale !== undefined) {
      try {
        await stale.close()
        ctx.logger.warn('postiz: closed the storage domain left open by a previous activation')
      } catch (error: unknown) {
        ctx.logger.warn(`postiz: the previous storage domain could not close: ${String(error)}`)
      }
    }
    this.domain = await ctx.storageDomain.open(postizDomain)
  }

  /** 关闭域；可重复调用 / closes the domain; safe to call twice */
  async close(): Promise<void> {
    const domain = this.domain
    this.domain = undefined
    await domain?.close()
  }

  /** 指定组织全部内容行（含已软删；调用方自行过滤）/ every post row of an organization (deleted included) */
  posts(): PostRow[] {
    return [...this.opened().table('posts').entries()].map(([, row]) => row)
  }

  /** 一次 write / one put */
  async putPost(row: PostRow): Promise<void> {
    await this.opened().table('posts').put(row.id, row)
  }

  /** 指定组织全部渠道行 / every integration row of an organization */
  integrations(): IntegrationRow[] {
    return [...this.opened().table('integrations').entries()].map(([, row]) => row)
  }

  /** 一次渠道 write / one put */
  async putIntegration(row: IntegrationRow): Promise<void> {
    await this.opened().table('integrations').put(row.id, row)
  }

  /** 全部错误账行（最新 sort 交给调用方）/ every error-ledger row (sorting is the caller's) */
  postErrors(): PostErrorRow[] {
    return [...this.opened().table('post_errors').entries()].map(([, row]) => row)
  }

  /** 追加一条失败记录 / appends one failure record */
  async putPostError(row: PostErrorRow): Promise<void> {
    await this.opened().table('post_errors').put(postErrorKey(row.postId, row.createdAt), row)
  }

  /** 全部 OAuth 状态 / every OAuth state */
  oauthStates(): OauthStateRow[] {
    return [...this.opened().table('oauth_states').entries()].map(([, row]) => row)
  }

  /** 一次 OAuth 状态 write / one put */
  async putOauthState(row: OauthStateRow): Promise<void> {
    await this.opened().table('oauth_states').put(row.state, row)
  }

  /** 删一条一次性状态（消费即失效）/ deletes a one-time state (consumed ⇒ dead) */
  async deleteOauthState(state: string): Promise<void> {
    await this.opened().table('oauth_states').delete(state)
  }

  /** 全部尝试账行 / every attempt ledger row */
  attempts(): AttemptRow[] {
    return [...this.opened().table('attempts').entries()].map(([, row]) => row)
  }

  /** 一次尝试账 write / one put */
  async putAttempt(row: AttemptRow): Promise<void> {
    await this.opened().table('attempts').put(attemptKey(row.postId, row.attemptNo), row)
  }

  /** 全部作业账行 / every job row */
  jobs(): EffectRow[] {
    return [...this.opened().table('jobs').entries()].map(([, row]) => row)
  }

  /**
   * 作业账表句柄（effects 介质的绑定面；供 openDeliverQueue 传入）。
   * The job-ledger table handle (the effects medium's binding face; for openDeliverQueue).
   */
  jobsTable(): Parameters<typeof import('@veren/effects').kvEffectStorage>[0] {
    return this.opened().table('jobs') as unknown as Parameters<typeof import('@veren/effects').kvEffectStorage>[0]
  }

  /** 指定组织的全部 Webhook 端点 / every webhook endpoint of an organization */
  webhooks(): WebhookRow[] {
    return [...this.opened().table('webhooks').entries()].map(([, row]) => row)
  }

  /** 一次 Webhook 端点 write / one webhook endpoint put */
  async putWebhook(row: WebhookRow): Promise<void> {
    await this.opened().table('webhooks').put(row.id, row)
  }

  /** 删一条 Webhook 端点（投递记录保留留痕）/ deletes an endpoint (its delivery records stay as evidence) */
  async deleteWebhook(id: string): Promise<void> {
    await this.opened().table('webhooks').delete(id)
  }

  /** 全部 Webhook 投递记录 / every webhook delivery record */
  webhookDeliveries(): WebhookDeliveryRow[] {
    return [...this.opened().table('webhook_deliveries').entries()].map(([, row]) => row)
  }

  /** 一次投递记录 write / one delivery record put */
  async putWebhookDelivery(row: WebhookDeliveryRow): Promise<void> {
    await this.opened().table('webhook_deliveries').put(row.id, row)
  }

  /** 全部邮件偏好 / every mail preference */
  mailPreferences(): MailPreferenceRow[] {
    return [...this.opened().table('mail_preferences').entries()].map(([, row]) => row)
  }

  /** 一次邮件偏好 write / one preference put */
  async putMailPreference(row: MailPreferenceRow): Promise<void> {
    await this.opened().table('mail_preferences').put(row.userId, row)
  }

  /** 全部发件箱行 / every outbox row */
  mailOutbox(): MailOutboxRow[] {
    return [...this.opened().table('mail_outbox').entries()].map(([, row]) => row)
  }

  /** 一次发件箱 write / one outbox put */
  async putMail(row: MailOutboxRow): Promise<void> {
    await this.opened().table('mail_outbox').put(row.id, row)
  }

  /** 指定组织的全部接口密钥 / every API key of an organization */
  apiKeys(): ApiKeyRow[] {
    return [...this.opened().table('api_keys').entries()].map(([, row]) => row)
  }

  /** 一次接口密钥 write / one API key put */
  async putApiKey(row: ApiKeyRow): Promise<void> {
    await this.opened().table('api_keys').put(row.id, row)
  }

  /** 指定组织的全部媒体素材（含软删，调用方过滤）/ every media asset of an organization (deleted included; the caller filters) */
  media(): MediaRow[] {
    return [...this.opened().table('media').entries()].map(([, row]) => row)
  }

  /** 一次媒体素材 write / one media asset put */
  async putMedia(row: MediaRow): Promise<void> {
    await this.opened().table('media').put(row.id, row)
  }

  /** 全部自动发布规则 / every auto-publish rule */
  autopostRules(): AutopostRuleRow[] {
    return [...this.opened().table('autopost_rules').entries()].map(([, row]) => row)
  }

  /** 一次规则 write / one rule put */
  async putAutopostRule(row: AutopostRuleRow): Promise<void> {
    await this.opened().table('autopost_rules').put(row.id, row)
  }

  /** 删一条规则（已发布条目留痕）/ deletes one rule (the published-entry rows stay) */
  async deleteAutopostRule(id: string): Promise<void> {
    await this.opened().table('autopost_rules').delete(id)
  }

  /** 全部已发布条目 / every published entry */
  autopostSeen(): AutopostSeenRow[] {
    return [...this.opened().table('autopost_seen').entries()].map(([, row]) => row)
  }

  /** 记一条已发布条目（幂等键=规则+条目）/ marks one published entry (the key is rule + entry) */
  async putAutopostSeen(row: AutopostSeenRow): Promise<void> {
    await this.opened().table('autopost_seen').put(`${row.ruleId}::${row.entryId}`, row)
  }

  /** 指定组织的成员关系 / the memberships of one organization */
  memberships(): MembershipRow[] {
    return [...this.opened().table('memberships').entries()].map(([, row]) => row)
  }

  /** 一次成员关系 write / one membership put */
  async putMembership(row: MembershipRow): Promise<void> {
    await this.opened().table('memberships').put(row.membershipId, row)
  }

  /** 全部评论（按内容过滤交给调用方）/ every comment (content filtering is the caller's) */
  comments(): CommentRow[] {
    return [...this.opened().table('comments').entries()].map(([, row]) => row)
  }

  /** 一次评论 write / one comment put */
  async putComment(row: CommentRow): Promise<void> {
    await this.opened().table('comments').put(row.id, row)
  }

  /** 全部生成用量行 / every AI usage row */
  aiUsage(): AiUsageRow[] {
    return [...this.opened().table('ai_usage').entries()].map(([, row]) => row)
  }

  /** 一次用量 write / one usage put */
  async putAiUsage(row: AiUsageRow): Promise<void> {
    await this.opened().table('ai_usage').put(`${row.organizationId}::${row.period}`, row)
  }

  /** 取已开域；没开=内部错误 / the opened domain; unopened ⇒ internal error */
  private opened(): PostizStore {
    const domain = this.domain
    if (domain === undefined) throw new Error('[postiz] the storage domain is not open')
    return domain
  }
}
