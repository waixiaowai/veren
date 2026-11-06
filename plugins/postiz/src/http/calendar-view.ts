/**
 * 日历视图的投影（HTTP 与后续 UI 共用；纯函数，可单测）。
 * 四态（DRAFT/QUEUE/PUBLISHED/ERROR）由行状态原样给出，不在这里推导第二套词汇。
 * The calendar view projection (shared by the HTTP face and the UI; pure and
 * unit-testable). The four states come straight from the rows — this module
 * never invents a second vocabulary.
 * @module @veren/postiz/http/calendar-view
 */
import type { IntegrationRow, PostRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'
import { CHANNEL_QUOTA, type PlanTier } from '../billing/quota.ts'
import { hasPendingAttempt } from './pending.ts'

/** 日历一行（只放界面要展示的字段）/ one calendar row (only what the view shows) */
export interface CalendarRow {
  readonly id: string
  readonly groupId: string
  readonly channelId: string
  readonly provider: string
  readonly state: PostRow['state']
  readonly publishAtUtc: string
  readonly content: string
  readonly releaseUrl?: string
  readonly error?: string
  readonly intervalInDays?: number
  /** 是否有一条已开始但未落定的投递尝试（界面提示"投递中"）/ whether an attempt started but never settled (the "in flight" hint) */
  readonly inFlight: boolean
}

/** 渠道一行（令牌永不出现在这里）/ one channel row (no token ever appears here) */
export interface ChannelView {
  readonly id: string
  readonly provider: string
  readonly name: string
  readonly state: IntegrationRow['state']
  readonly postingTimes: readonly number[]
  /** 自建实例地址（缺省=平台官方实例）/ the custom instance url (absent = the platform's own instance) */
  readonly instanceUrl?: string
}

/** 配额快照 / the quota snapshot */
export interface QuotaView {
  readonly plan: PlanTier
  readonly limit: number
  readonly used: number
}

/** 日历整体视图 / the whole calendar view */
export interface CalendarView {
  readonly rows: readonly CalendarRow[]
  readonly channels: readonly ChannelView[]
  readonly quota: QuotaView
}

/**
 * 组装日历视图：只取根行（转发链子行归在根下展示），按时刻升序。
 * Assembles the calendar view: roots only (chain children belong to their
 * root in the view), ordered by moment ascending.
 */
export function calendarViewOf(storage: PublishingStorage, organizationId: string, plan: PlanTier): CalendarView {
  const inFlight = hasPendingAttempt(storage)
  const rows = storage.posts()
    .filter((row) => row.organizationId === organizationId && row.deletedAt === undefined && row.parentPostId === undefined)
    .sort((one, other) => one.publishAtUtc.localeCompare(other.publishAtUtc))
    .map((row) => rowView(row, inFlight.has(row.id)))
  const channels = storage.integrations()
    .filter((row) => row.organizationId === organizationId && row.deletedAt === undefined)
    .map((row) => ({
      id: row.id,
      provider: row.providerIdentifier,
      name: row.name,
      state: row.state,
      postingTimes: row.postingTimes,
      ...(row.instanceUrl === undefined ? {} : { instanceUrl: row.instanceUrl }),
    }))
  return { rows, channels, quota: { plan, limit: CHANNEL_QUOTA[plan], used: channels.length } }
}

/** 一行的界面投影 / one row's view projection */
function rowView(row: PostRow, inFlight: boolean): CalendarRow {
  return {
    id: row.id,
    groupId: row.groupId,
    channelId: row.integrationId,
    provider: row.providerIdentifier,
    state: row.state,
    publishAtUtc: row.publishAtUtc,
    content: row.content,
    inFlight,
    ...(row.releaseUrl === undefined ? {} : { releaseUrl: row.releaseUrl }),
    ...(row.error === undefined ? {} : { error: row.error }),
    ...(row.intervalInDays === undefined ? {} : { intervalInDays: row.intervalInDays }),
  }
}
