/**
 * 设置页（settings 档，面板内）：渠道与配额、成员、接口密钥、Webhook。
 * 每个分区独立保存；失败就地说明并保留输入（pages.md §2.5 的状态）。
 * The settings page (the settings archetype, inside the panel): channels and quota,
 * members, API keys and webhooks. Every section saves on its own; a failure
 * explains itself in place and keeps the input (pages.md §2.5).
 * @module @veren/postiz-ui/client/page-settings
 */
import { useCallback, useEffect, useState } from 'react'
import { deleteWebhookOf, inviteMemberOf, mintKeyOf, readKeys, readMembers, readWebhooks, revokeKeyOf, setMemberStateOf, setWebhookOf } from './api-extra.ts'
import type { KeyView, MemberView, WebhookView } from './types-extra.ts'
import type { ChannelView, QuotaView } from './types.ts'
import type { PostizTranslate } from './panel-types.ts'
import { CopyButton, SettingsCard } from './settings-card.tsx'

/** Props of {@link SettingsPage}. {@link SettingsPage} 的 props。 */
export interface SettingsPageProps {
  readonly t: PostizTranslate
  readonly fetchImpl: typeof fetch
  readonly channels: readonly ChannelView[]
  readonly quota: QuotaView | undefined
}

/** 一页设置 / the settings page */
export function SettingsPage({ t, fetchImpl, channels, quota }: SettingsPageProps) {
  return (
    <div className="pz-page-body">
      <p className="pz-section-hint">{t('settingsHint')}</p>
      <ChannelsSection t={t} channels={channels} quota={quota} />
      <MembersSection t={t} fetchImpl={fetchImpl} />
      <KeysSection t={t} fetchImpl={fetchImpl} />
      <WebhooksSection t={t} fetchImpl={fetchImpl} />
    </div>
  )
}

/** 一次失败的句子：网关原句优先，传输失败给可读文案 / a failure's sentence: the gateway's own first, a transport failure gets readable copy */
function failureText(t: PostizTranslate, error: { readonly code: string, readonly message: string }): string {
  return error.code === 'NETWORK' || error.message.length === 0 ? t('loadFailed') : error.message
}

/** 渠道与配额（只读名册）/ channels and quota (the read-only roster) */
function ChannelsSection({ t, channels, quota }: {
  readonly t: PostizTranslate
  readonly channels: readonly ChannelView[]
  readonly quota: QuotaView | undefined
}) {
  return (
    <SettingsCard title={t('settingsChannels')} hint={t('settingsChannelsHint')}>
      {quota === undefined ? null : <p className="pz-note">{t('settingsQuotaLine', { plan: quota.plan, used: quota.used, limit: quota.limit })}</p>}
      {channels.length === 0
        ? <p className="pz-note">{t('channelsEmpty')}</p>
        : <ul className="pz-plain-list">{channels.map((channel) => <li key={channel.id}>{channel.name}（{channel.provider} · {channel.state}）</li>)}</ul>}
    </SettingsCard>
  )
}

/** 成员分区 / the members section */
function MembersSection({ t, fetchImpl }: { readonly t: PostizTranslate, readonly fetchImpl: typeof fetch }) {
  const [members, setMembers] = useState<readonly MemberView[]>([])
  const [email, setEmail] = useState('')
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const reload = useCallback(async () => {
    const result = await readMembers(fetchImpl)
    if (result.ok) setMembers(result.value)
    else setFailure(failureText(t, result.error))
  }, [fetchImpl, t])
  useEffect(() => { void reload() }, [reload])
  const invite = async (): Promise<void> => {
    setFailure(undefined)
    const result = await inviteMemberOf(fetchImpl, email, 'USER')
    if (!result.ok) { setFailure(failureText(t, result.error)); return }
    setEmail('')
    await reload()
  }
  const toggle = async (member: MemberView): Promise<void> => {
    await setMemberStateOf(fetchImpl, member.membershipId, member.state !== 'DISABLED')
    await reload()
  }
  return (
    <SettingsCard title={t('settingsMembers')} hint={t('settingsMembersHint')}>
      <MembersActions t={t} email={email} setEmail={setEmail} onInvite={invite} failure={failure} />
      <MembersList t={t} members={members} onToggle={toggle} />
    </SettingsCard>
  )
}

/** 成员邀请动作行 / the member-invite action row */
function MembersActions({ t, email, setEmail, onInvite, failure }: {
  readonly t: PostizTranslate
  readonly email: string
  readonly setEmail: (value: string) => void
  readonly onInvite: () => Promise<void>
  readonly failure: string | undefined
}) {
  return (
    <div className="pz-actions">
      <input className="pz-input" placeholder={t('memberEmail')} value={email} onChange={(event) => { setEmail(event.target.value) }} />
      <button type="button" className="pz-primary" onClick={() => { void onInvite() }}>{t('memberInvite')}</button>
      {failure === undefined ? null : <span className="pz-error" role="alert">{failure}</span>}
    </div>
  )
}

/** 成员名册 / the member roster */
function MembersList({ t, members, onToggle }: {
  readonly t: PostizTranslate
  readonly members: readonly MemberView[]
  readonly onToggle: (member: MemberView) => Promise<void>
}) {
  return (
    <ul className="pz-plain-list">
      {members.map((member) => (
        <li key={member.membershipId}>
          {member.email}（{member.role} · {member.state}）
          <button type="button" className="pz-row-action" onClick={() => { void onToggle(member) }}>
            {member.state === 'DISABLED' ? t('memberEnable') : t('memberDisable')}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** 接口密钥分区 / the API-key section */
function KeysSection({ t, fetchImpl }: { readonly t: PostizTranslate, readonly fetchImpl: typeof fetch }) {
  const [keys, setKeys] = useState<readonly KeyView[]>([])
  const [label, setLabel] = useState('')
  const [plaintext, setPlaintext] = useState<string | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const reload = useCallback(async () => {
    const result = await readKeys(fetchImpl)
    if (result.ok) setKeys(result.value)
    else setFailure(failureText(t, result.error))
  }, [fetchImpl, t])
  useEffect(() => { void reload() }, [reload])
  const mint = async (): Promise<void> => {
    setFailure(undefined)
    const result = await mintKeyOf(fetchImpl, label.length > 0 ? label : 'panel')
    if (!result.ok) { setFailure(failureText(t, result.error)); return }
    setPlaintext(result.value.key)
    setLabel('')
    await reload()
  }
  const revoke = async (keyId: string): Promise<void> => {
    await revokeKeyOf(fetchImpl, keyId)
    await reload()
  }
  return (
    <SettingsCard title={t('settingsKeys')} hint={t('settingsKeysHint')}>
      <KeysActions t={t} label={label} setLabel={setLabel} onMint={mint} failure={failure} plaintext={plaintext} />
      <KeysList t={t} keys={keys} onRevoke={revoke} />
    </SettingsCard>
  )
}

/** 密钥动作行（含一次性的明文提示）/ the key action row (with the one-time plaintext notice) */
function KeysActions({ t, label, setLabel, onMint, failure, plaintext }: {
  readonly t: PostizTranslate
  readonly label: string
  readonly setLabel: (value: string) => void
  readonly onMint: () => Promise<void>
  readonly failure: string | undefined
  readonly plaintext: string | undefined
}) {
  return (
    <>
      <div className="pz-actions">
        <input className="pz-input" placeholder={t('keyLabel')} value={label} onChange={(event) => { setLabel(event.target.value) }} />
        <button type="button" className="pz-primary" onClick={() => { void onMint() }}>{t('keyCreate')}</button>
        {failure === undefined ? null : <span className="pz-error" role="alert">{failure}</span>}
      </div>
      {plaintext === undefined ? null : <p className="pz-done" role="status">{t('keyOnce', { key: plaintext })}</p>}
    </>
  )
}

/** 密钥名册 / the key roster */
function KeysList({ t, keys, onRevoke }: {
  readonly t: PostizTranslate
  readonly keys: readonly KeyView[]
  readonly onRevoke: (keyId: string) => Promise<void>
}) {
  return (
    <ul className="pz-plain-list">
      {keys.map((key) => (
        <li key={key.keyId}>
          <span className="pz-key-label">{key.label}</span>
          <code className="pz-key-hint" title={key.hint}>{key.hint}</code>
          <CopyButton value={key.hint} label={t('keyCopy')} copiedLabel={t('keyCopied')} />
          <button type="button" className="pz-row-action" onClick={() => { void onRevoke(key.keyId) }}>{t('keyRevoke')}</button>
        </li>
      ))}
    </ul>
  )
}

/** Webhook 分区 / the webhook section */
function WebhooksSection({ t, fetchImpl }: { readonly t: PostizTranslate, readonly fetchImpl: typeof fetch }) {
  const [hooks, setHooks] = useState<readonly WebhookView[]>([])
  const [url, setUrl] = useState('')
  const [events, setEvents] = useState('published')
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const reload = useCallback(async () => {
    const result = await readWebhooks(fetchImpl)
    if (result.ok) setHooks(result.value)
    else setFailure(failureText(t, result.error))
  }, [fetchImpl, t])
  useEffect(() => { void reload() }, [reload])
  const save = async (): Promise<void> => {
    setFailure(undefined)
    const list = events.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0)
    const result = await setWebhookOf(fetchImpl, { url, events: list })
    if (!result.ok) { setFailure(failureText(t, result.error)); return }
    setUrl('')
    await reload()
  }
  const remove = async (id: string): Promise<void> => {
    await deleteWebhookOf(fetchImpl, id)
    await reload()
  }
  return (
    <SettingsCard title={t('settingsWebhooks')} hint={t('settingsWebhooksHint')}>
      <WebhooksActions t={t} url={url} setUrl={setUrl} events={events} setEvents={setEvents} onSave={save} failure={failure} />
      <WebhooksList t={t} hooks={hooks} onRemove={remove} />
    </SettingsCard>
  )
}

/** Webhook 动作行 / the webhook action row */
function WebhooksActions({ t, url, setUrl, events, setEvents, onSave, failure }: {
  readonly t: PostizTranslate
  readonly url: string
  readonly setUrl: (value: string) => void
  readonly events: string
  readonly setEvents: (value: string) => void
  readonly onSave: () => Promise<void>
  readonly failure: string | undefined
}) {
  return (
    <div className="pz-actions">
      <input className="pz-input" placeholder={t('webhookUrl')} value={url} onChange={(event) => { setUrl(event.target.value) }} />
      <input className="pz-input" placeholder={t('webhookEvents')} value={events} onChange={(event) => { setEvents(event.target.value) }} />
      <button type="button" className="pz-primary" onClick={() => { void onSave() }}>{t('webhookAdd')}</button>
      {failure === undefined ? null : <span className="pz-error" role="alert">{failure}</span>}
    </div>
  )
}

/** Webhook 名册 / the webhook roster */
function WebhooksList({ t, hooks, onRemove }: {
  readonly t: PostizTranslate
  readonly hooks: readonly WebhookView[]
  readonly onRemove: (id: string) => Promise<void>
}) {
  return (
    <ul className="pz-plain-list">
      {hooks.map((hook) => (
        <li key={hook.id}>
          {hook.url}（{hook.events.join(',')}）
          <button type="button" className="pz-row-action" onClick={() => { void onRemove(hook.id) }}>{t('webhookDelete')}</button>
        </li>
      ))}
    </ul>
  )
}
