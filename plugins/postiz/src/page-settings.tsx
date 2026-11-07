/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 设置页（settings 档，`/apps/postiz/settings`）：渠道与配额、邮件偏好、Webhook、
 * 接口密钥、成员——每个分区独立保存。URL 参数 `tab`（闭集，回落到常规）是本页视图状态。
 * The settings page: channels and quota, mail preferences, webhooks, API keys and
 * members — every section saves on its own. The `tab` query parameter (a closed
 * set, falls back to the general tab) is this page's view state.
 * @module @veren/postiz/page-settings
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, pageLink, requireRuntime, toolOf, URL_PREFIX } from './pages.ts'
import type { ChannelRowLite, MemberRowLite, QuotaLite } from './pages.ts'

/** 本页工具（矩阵的行）：渠道治理 + 偏好 + Webhook + 密钥 + 成员 / this page's matrix rows */
function registerPageTools(agent: Agent): void {
  for (const localName of ['list_channels', 'channel_action', 'renew_channels', 'set_mail_preference', 'list_mail_outbox',
    'set_webhook', 'list_webhooks', 'delete_webhook', 'create_api_key', 'list_api_keys', 'revoke_api_key',
    'list_members', 'invite_member', 'set_member_state']) {
    agent.ctx.tools.register(toolOf(localName))
  }
}

/** 首屏生命周期：名册与配额随消息送达 / the first screen: the roster and the quota ride the message */
async function settingsFirstScreen(agent: Agent): Promise<() => Promise<void>> {
  const store = requireRuntime().store
  const channels = store.channels().filter((row) => row.deletedAt === undefined)
  const quota = store.quota()
  const members = store.members()
  followupText(agent, ['[postiz] 设置页已打开 / the settings page is open',
    `套餐 ${quota.plan}：渠道 ${quota.channelUsed}/${quota.channelLimit}`,
    `渠道 ${channels.length} 个：${channels.map((channel) => `${channel.name}（${channel.state}）`).join('、') || '（无）'}`,
    `成员 ${members.length} 人：${members.map((member) => `${member.email}（${member.role}/${member.state}）`).join('、') || '（无）'}`,
    '分区：常规（渠道与配额）/ 通知（邮件偏好）/ 集成（Webhook 与接口密钥）/ 成员。每个分区独立保存。',
    pageLink('settings')].join('\n'))
  return async () => undefined
}

/** 设置页组件体 / the settings page's body */
export const SettingsPage: PageFC = (_props, agent) => {
  registerPageTools(agent)
  agent.ctx.effect(() => settingsFirstScreen(agent), 'postiz:settings-first-screen')
  const store = requireRuntime().store
  return (
    <>
      <h1>内容排期发布 · 设置</h1>
      <p>URL 状态：<code>?tab=general|notifications|integrations|members</code>（闭集，非法值回落到 general）。</p>
      <ChannelsSection channels={store.channels().filter((row) => row.deletedAt === undefined)} quota={store.quota()} />
      <section>
        <h2>通知 · 邮件偏好</h2>
        <p>用 set_mail_preference 改单个事件（published / failed / digest）的开关与目的地；发件箱用 list_mail_outbox 查。</p>
      </section>
      <section>
        <h2>集成 · Webhook 与接口密钥</h2>
        <p>Webhook：list_webhooks / set_webhook / delete_webhook，端点做内网地址拦截，投递带 HMAC 签名。</p>
        <p>接口密钥：list_api_keys / create_api_key / revoke_api_key；密钥只在创建时返回一次明文，库里只留哈希。</p>
      </section>
      <MembersSection members={store.members()} />
    </>
  )
}

/** 渠道与配额分区 / the channels and quota section */
function ChannelsSection({ channels, quota }: {
  readonly channels: readonly ChannelRowLite[]
  readonly quota: QuotaLite
}) {
  return (
    <section>
      <h2>常规 · 渠道与配额</h2>
      <p>套餐 {quota.plan}：已连接 {quota.channelUsed}/{quota.channelLimit} 条渠道。</p>
      {channels.length === 0
        ? <p>还没有渠道。接入后内容才有地方可发；重新授权既有渠道不占配额。</p>
        : <ul>{channels.map((channel) => <li key={channel.id}>{channel.name}（{channel.providerIdentifier} · {channel.state}）</li>)}</ul>}
    </section>
  )
}

/** 成员分区 / the members section */
function MembersSection({ members }: { readonly members: readonly MemberRowLite[] }) {
  return (
    <section>
      <h2>成员</h2>
      <p>成员 {members.length} 人；单人档再邀请会被席位上限拒绝；成员是停用而不是删除。</p>
      {members.length === 0 ? null : <ul>{members.map((member) => <li key={member.membershipId}>{member.email}（{member.role} · {member.state}）</li>)}</ul>}
    </section>
  )
}

export const SettingsMeta: ComponentPageMeta = {
  name: 'settings',
  url: `${URL_PREFIX}/settings`,
  description: '设置页：渠道与配额、邮件偏好、Webhook、接口密钥、成员，每个分区独立保存',
  writes: true,
  instructions: '这是设置页。分区各自独立保存：渠道治理用 channel_action/renew_channels，'
    + '邮件偏好用 set_mail_preference，Webhook 用 set_webhook（内网地址会被拒），'
    + '接口密钥用 create_api_key（明文只返回一次）/revoke_api_key，成员用 invite_member/set_member_state。'
    + '保存失败就地说明原因并保留输入，不静默丢弃。',
}
