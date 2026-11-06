/**
 * 权威存储域 `postiz`：发布库的持久面（十张表；第十张起是外围触达面：Webhook 与邮件）。
 * posts 表主键=内容 id；integrations 主键=渠道 id；post_errors 键=`内容id::时刻`；
 * oauth_states 键=一次性状态；attempt 账键=尝试步进 id。
 * The authoritative storage domain `postiz`: the publishing store's durable
 * face (six tables). posts keys by content id; integrations by channel id;
 * post_errors by `contentId::moment`; oauth_states by the one-time state; the
 * attempt ledger by the attempt's stepping id.
 * @module @veren/postiz/store/schema
 */
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type { EffectRow } from '@veren/effects'
import { z } from 'zod'
import {
  aiUsageRowSchema,
  apiKeyRowSchema,
  autopostRuleRowSchema,
  autopostSeenRowSchema,
  commentRowSchema,
  attemptRowSchema,
  integrationRowSchema,
  mailOutboxRowSchema,
  mailPreferenceRowSchema,
  mediaRowSchema,
  membershipRowSchema,
  oauthStateRowSchema,
  postErrorRowSchema,
  postRowSchema,
  webhookDeliveryRowSchema,
  webhookRowSchema,
} from './rows.ts'

/** 作业账行：与 @veren/effects 的 EffectRow 同形（持久计时器与补偿都住在里面）/
 * the job-ledger row: field-for-field `@veren/effects`' EffectRow (the persistent timer and the compensation both live here) */
const effectRowSchema = z.object({
  kind: z.string().min(1),
  key: z.string().min(1),
  value: z.string(),
  seq: z.number().int().min(0),
  generation: z.number().int().min(0),
  attempts: z.number().int().min(0),
  due: z.number().int().min(0),
  error: z.string(),
})

/**
 * 权威存储域。
 * The authoritative storage domain.
 */
export const postizDomain = defineDomain({
  name: 'postiz',
  version: 1,
  tables: {
    posts: domainTable<string, z.infer<typeof postRowSchema>>(postRowSchema),
    integrations: domainTable<string, z.infer<typeof integrationRowSchema>>(integrationRowSchema),
    post_errors: domainTable<string, z.infer<typeof postErrorRowSchema>>(postErrorRowSchema),
    oauth_states: domainTable<string, z.infer<typeof oauthStateRowSchema>>(oauthStateRowSchema),
    attempts: domainTable<string, z.infer<typeof attemptRowSchema>>(attemptRowSchema),
    jobs: domainTable<string, z.infer<typeof effectRowSchema>>(effectRowSchema),
    webhooks: domainTable<string, z.infer<typeof webhookRowSchema>>(webhookRowSchema),
    webhook_deliveries: domainTable<string, z.infer<typeof webhookDeliveryRowSchema>>(webhookDeliveryRowSchema),
    mail_preferences: domainTable<string, z.infer<typeof mailPreferenceRowSchema>>(mailPreferenceRowSchema),
    mail_outbox: domainTable<string, z.infer<typeof mailOutboxRowSchema>>(mailOutboxRowSchema),
    api_keys: domainTable<string, z.infer<typeof apiKeyRowSchema>>(apiKeyRowSchema),
    media: domainTable<string, z.infer<typeof mediaRowSchema>>(mediaRowSchema),
    autopost_rules: domainTable<string, z.infer<typeof autopostRuleRowSchema>>(autopostRuleRowSchema),
    autopost_seen: domainTable<string, z.infer<typeof autopostSeenRowSchema>>(autopostSeenRowSchema),
    memberships: domainTable<string, z.infer<typeof membershipRowSchema>>(membershipRowSchema),
    comments: domainTable<string, z.infer<typeof commentRowSchema>>(commentRowSchema),
    ai_usage: domainTable<string, z.infer<typeof aiUsageRowSchema>>(aiUsageRowSchema),
  },
})

export const POSTIZ_DOMAIN_NAME = postizDomain.name

/** 一个已打开的域 / one opened domain */
export type PostizStore = Domain<typeof postizDomain>
