/**
 * 外围触达工具面：Webhook 端点管理与邮件发件箱（模型可调）。
 * 密钥只回显前 4 位；邮件失败可重发；两者都不改发布结果。
 * The peripheral-reach tool face: webhook endpoint management and the mail
 * outbox (model-callable). A secret only echoes its first 4 chars; a failed
 * message is resendable; neither changes a publishing result.
 * @module @veren/postiz/tools-peripheral
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { MailOutboxRow, MailPreferenceRow, WebhookEvent, WebhookRow } from './store/rows.ts'
import { WEBHOOK_EVENTS } from './store/rows.ts'
import { publicWebhookOf } from './webhook/dispatch.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 外围触达工具绑定 / the peripheral-reach tool bindings */
export interface PeripheralToolBindings {
  readonly organizationId: string
  readonly webhooks: () => WebhookRow[]
  readonly putWebhook: (row: WebhookRow) => Promise<void>
  readonly deleteWebhook: (id: string) => Promise<void>
  readonly newWebhookId: () => string
  readonly newSecret: () => string
  readonly nowUtc: () => string
  readonly preferences: () => MailPreferenceRow[]
  readonly putPreference: (row: MailPreferenceRow) => Promise<void>
  readonly outbox: () => MailOutboxRow[]
  readonly resend: (outboxId: string) => Promise<{ queued: boolean }>
}

/** 装配外围触达工具 / assembles the peripheral-reach tools */
export function createPostizPeripheralTools(bindings: PeripheralToolBindings): Array<ReturnType<typeof defineTool>> {
  return [
    setWebhookTool(bindings),
    listWebhooksTool(bindings),
    deleteWebhookTool(bindings),
    setMailPreferenceTool(bindings),
    listMailOutboxTool(bindings),
    resendMailTool(bindings),
  ]
}

/** set_webhook：新建或更新一个端点（events 取闭集子集）/ set_webhook: creates or updates an endpoint (a subset of the closed event set) */
function setWebhookTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'set_webhook',
    description: 'Create or update a webhook endpoint for this organization: the url, the subscribed events (published / failed / reconnect_required) and an optional signing secret (generated when omitted). Delivery failures never affect publishing. 端点连续失败会被自动停用，需要再次 set_webhook 重新启用。',
    parameters: {
      url: { type: 'string', required: true, description: '接收事件的服务端地址（http/https）' },
      events: { type: 'string', required: true, description: '订阅的事件，逗号分隔：published,failed,reconnect_required' },
      webhookId: { type: 'string', description: '已存在的端点 id（缺省=新建）' },
      secret: { type: 'string', description: '签名密钥（缺省自动生成 32 位）' },
      enabled: { type: 'boolean', description: '是否启用（缺省 true）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly url: string, readonly events: string, readonly webhookId?: string, readonly secret?: string, readonly enabled?: boolean }
        const events = parseEvents(input.events)
        const existing = bindings.webhooks().find((row) => row.id === input.webhookId && row.organizationId === bindings.organizationId)
        const row = webhookRowOf(bindings, input, events, existing)
        await bindings.putWebhook(row)
        return dataValue(canonicalRecord(publicWebhookOf(row)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 由入参组出端点行（更新时保留 id/失败计数/熔断痕迹；显式 enabled=true 会清掉熔断痕迹）/
 * builds the endpoint row (an update keeps id, failure count and the trip trace; an
 * explicit enabled=true clears the trip) */
function webhookRowOf(
  bindings: PeripheralToolBindings,
  input: { readonly url: string, readonly secret?: string, readonly enabled?: boolean },
  events: readonly WebhookEvent[],
  existing: WebhookRow | undefined,
): WebhookRow {
  const row: WebhookRow = {
    id: existing?.id ?? bindings.newWebhookId(),
    organizationId: bindings.organizationId,
    url: input.url,
    secret: input.secret ?? existing?.secret ?? bindings.newSecret(),
    events: [...events],
    enabled: input.enabled ?? existing?.enabled ?? true,
    failureCount: existing?.failureCount ?? 0,
    createdAt: existing?.createdAt ?? bindings.nowUtc(),
    ...(existing?.lastFailureAt === undefined ? {} : { lastFailureAt: existing.lastFailureAt }),
  }
  return existing?.disabledAt === undefined || input.enabled === true ? row : { ...row, disabledAt: existing.disabledAt }
}

/** 解析事件串（未知事件直接拒绝，不静默丢弃）/ parses the event list (an unknown event is refused, never silently dropped) */
function parseEvents(raw: string): WebhookEvent[] {
  const wanted = raw.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0)
  const events = wanted.filter((entry): entry is WebhookEvent => (WEBHOOK_EVENTS as readonly string[]).includes(entry))
  if (events.length === 0 || events.length !== wanted.length) {
    throw new Error(`VALIDATION_FAILED: events 只能是 ${WEBHOOK_EVENTS.join(',')} 的子集`)
  }
  return events
}

/** list_webhooks：列出本组织端点（密钥只给前 4 位）/ list_webhooks: lists the org's endpoints (the secret shows only 4 chars) */
function listWebhooksTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'list_webhooks',
    description: 'List this organization\'s webhook endpoints with their subscribed events, enabled flag, consecutive failure count and the circuit state. 返回值不含密钥原值。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async () => {
      try {
        const rows = bindings.webhooks().filter((row) => row.organizationId === bindings.organizationId).map(publicWebhookOf)
        return dataValue(canonicalRecord({ webhooks: rows.map((row) => canonicalRecord(row)) }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** delete_webhook：删端点（投递记录保留留痕）/ delete_webhook: deletes an endpoint (delivery records stay as evidence) */
function deleteWebhookTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'delete_webhook',
    description: 'Delete one webhook endpoint of this organization. 已产生的投递记录保留，便于排查历史上是否送达。',
    parameters: {
      webhookId: { type: 'string', required: true, description: '要删除的端点 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly webhookId: string }
        const row = bindings.webhooks().find((entry) => entry.id === input.webhookId && entry.organizationId === bindings.organizationId)
        if (row === undefined) throw new Error('CHANNEL_NOT_FOUND: 找不到该 Webhook 端点')
        await bindings.deleteWebhook(row.id)
        return dataValue(canonicalRecord({ deleted: row.id }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** set_mail_preference：三类必达邮件的开关（站内通知不受影响）/ set_mail_preference: the switches of the three mandatory mails (in-site notices are unaffected) */
function setMailPreferenceTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'set_mail_preference',
    description: 'Set which notification kinds also send mail: published / failed / reconnect_required / streak. In-site notifications are always written regardless. 关闭某类只影响邮件，不影响站内通知与发布结果。',
    parameters: {
      userId: { type: 'string', description: '用户 id（单组织部署缺省为组织 id）' },
      published: { type: 'boolean', description: '成功邮件' },
      failed: { type: 'boolean', description: '失败邮件' },
      reconnectRequired: { type: 'boolean', description: '需重连邮件' },
      streak: { type: 'boolean', description: '连续使用提醒邮件' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as Partial<MailPreferenceRow> & { readonly userId?: string }
        const userId = input.userId ?? bindings.organizationId
        const existing = bindings.preferences().find((row) => row.userId === userId)
        const next = preferenceRowOf(bindings, userId, input, existing)
        await bindings.putPreference(next)
        return dataValue(canonicalRecord({ userId: next.userId, published: next.published, failed: next.failed, reconnectRequired: next.reconnectRequired, streak: next.streak }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 由入参组出偏好行（缺省=三类必达开、提醒关）/ builds the preference row (default: the three mandatory on, the reminder off) */
function preferenceRowOf(
  bindings: PeripheralToolBindings,
  userId: string,
  input: Partial<MailPreferenceRow>,
  existing: MailPreferenceRow | undefined,
): MailPreferenceRow {
  return {
    userId,
    published: input.published ?? existing?.published ?? true,
    failed: input.failed ?? existing?.failed ?? true,
    reconnectRequired: input.reconnectRequired ?? existing?.reconnectRequired ?? true,
    streak: input.streak ?? existing?.streak ?? false,
    updatedAt: bindings.nowUtc(),
  }
}

/** list_mail_outbox：看发件箱（失败行可重发）/ list_mail_outbox: reads the outbox (a failed row is resendable) */
function listMailOutboxTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'list_mail_outbox',
    description: 'List recent outgoing mail with its status (queued / sent / failed), attempt count and the last error. 失败行可用 resend_mail 重发；发信失败从不回滚业务。',
    parameters: {
      status: { type: 'string', description: '只列某一状态：queued|sent|failed' },
      limit: { type: 'number', description: '最多返回多少行（缺省 20）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly status?: string, readonly limit?: number }
        const rows = outboxViewOf(bindings, input)
        return dataValue(canonicalRecord({ mails: rows.map((row) => canonicalRecord(row)) }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 发件箱视图 / the outbox view */
function outboxViewOf(bindings: PeripheralToolBindings, input: { readonly status?: string, readonly limit?: number }): Array<Record<string, string | number>> {
  const limit = input.limit ?? 20
  return bindings.outbox()
    .filter((row) => input.status === undefined || row.status === input.status)
    .sort((one, other) => other.createdAt.localeCompare(one.createdAt))
    .slice(0, limit)
    .map((row) => ({
      id: row.id, kind: row.kind, status: row.status, attempts: row.attempts,
      ...(row.lastError === undefined ? {} : { lastError: row.lastError }), createdAt: row.createdAt,
    }))
}

/** resend_mail：重发一封失败的邮件 / resend_mail: resends one failed message */
function resendMailTool(bindings: PeripheralToolBindings) {
  return defineTool({
    name: 'resend_mail',
    description: 'Queue one failed outgoing mail again. 只对发件箱里的失败行有意义；成功行重发是空操作。',
    parameters: {
      outboxId: { type: 'string', required: true, description: 'list_mail_outbox 给出的发件箱 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly outboxId: string }
        const result = await bindings.resend(input.outboxId)
        return dataValue(canonicalRecord({ queued: result.queued, outboxId: input.outboxId }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
