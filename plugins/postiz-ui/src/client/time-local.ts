/**
 * 本地时间词汇：界面按读者所在时区说话，UTC 只作次行备查。
 *
 * 发布时刻在库里是 UTC，这是对的；但"明天 9 点"才是读者脑子里的东西，所以展示层
 * 一律先换算成本地时间，再用相对说法（今天/明天/本周几），UTC 留在次行，避免读者把
 * UTC 的 10:42 当成自己的 10:42 而发错时间。这里全是纯函数，因此格式与解析由测试钉住。
 * The local-time vocabulary: the UI speaks in the reader's own time zone, with UTC
 * kept as a secondary line. A publish moment is stored in UTC (that is right), but
 * "tomorrow at 9" is what the reader actually means, so the display converts to local
 * time first and then says it relatively (today / tomorrow / this Friday), leaving
 * UTC as the second line — otherwise a reader takes UTC 10:42 for their own 10:42 and
 * publishes at the wrong hour. Every helper here is pure, so the format and the
 * parser are pinned by tests.
 * @module @veren/postiz-ui/client/time-local
 */

/** 一天的毫秒数 / one day in milliseconds */
const DAY_MS = 24 * 60 * 60 * 1000

/** 本地时刻的零件 / the parts of one local moment */
export interface LocalParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
}

/** 补零 / pad to two digits */
function two(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * 读一个 ISO 时刻的本地零件。
 * @param iso - the stored UTC instant
 * @returns the local parts, or undefined when the instant does not parse
 */
export function localPartsOf(iso: string): LocalParts | undefined {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return undefined
  const at = new Date(ms)
  return { year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate(), hour: at.getHours(), minute: at.getMinutes() }
}

/** 本地日期 YYYY-MM-DD / the local date as `YYYY-MM-DD` */
export function localDayOf(iso: string): string {
  const parts = localPartsOf(iso)
  if (parts === undefined) return iso
  return `${parts.year}-${two(parts.month)}-${two(parts.day)}`
}

/** 本地时钟 HH:MM / the local wall clock as `HH:MM` */
export function localClockOf(iso: string): string {
  const parts = localPartsOf(iso)
  if (parts === undefined) return iso
  return `${two(parts.hour)}:${two(parts.minute)}`
}

/** 本地完整读法 `2026-11-06 18:42` / the full local reading `2026-11-06 18:42` */
export function formatLocalMoment(iso: string): string {
  const parts = localPartsOf(iso)
  if (parts === undefined) return iso
  return `${localDayOf(iso)} ${two(parts.hour)}:${two(parts.minute)}`
}

/** 次行：UTC 读法 `UTC 10:42` / the second line: the UTC reading `UTC 10:42` */
export function formatUtcClock(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  const at = new Date(ms)
  return `UTC ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`
}

/** 读者所在时区名（拿不到时给空串）/ the reader's time zone name (empty when unavailable) */
export function localZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

/** 本地日期与今天的差（整日）/ the whole-day difference between a local date and today */
function dayDeltaOf(iso: string, nowMs: number): number | undefined {
  const target = localPartsOf(iso)
  if (target === undefined) return undefined
  const now = new Date(nowMs)
  const startOfTarget = new Date(target.year, target.month - 1, target.day).getTime()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((startOfTarget - startOfToday) / DAY_MS)
}

/** 本周几的中文/英文名（0=周一）/ the weekday name (0 = Monday) */
const WEEKDAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

/** 本地相对读法（今天 18:42 / 明天 09:00 / 周五 09:00 / 11-20 09:00）/ the local relative reading */
export function formatRelativeMoment(iso: string, nowMs: number, locale: 'zh' | 'en' = 'zh'): string {
  const parts = localPartsOf(iso)
  const delta = dayDeltaOf(iso, nowMs)
  if (parts === undefined || delta === undefined) return iso
  const clock = `${two(parts.hour)}:${two(parts.minute)}`
  if (delta === 0) return locale === 'zh' ? `今天 ${clock}` : `Today ${clock}`
  if (delta === 1) return locale === 'zh' ? `明天 ${clock}` : `Tomorrow ${clock}`
  if (delta === -1) return locale === 'zh' ? `昨天 ${clock}` : `Yesterday ${clock}`
  if (delta > 1 && delta < 7) {
    const weekday = new Date(parts.year, parts.month - 1, parts.day).getDay()
    const name = WEEKDAYS_EN[(weekday + 6) % 7] ?? WEEKDAYS_EN[0]
    return locale === 'zh' ? `周${'一二三四五六日'[(weekday + 6) % 7]} ${clock}` : `${name} ${clock}`
  }
  return `${localDayOf(iso)} ${clock}`
}

/** datetime-local 输入框的值（本地，无秒）/ the value a `datetime-local` input edits (local, no seconds) */
export function localInputOf(iso: string): string {
  const parts = localPartsOf(iso)
  if (parts === undefined) return ''
  return `${localDayOf(iso)}T${two(parts.hour)}:${two(parts.minute)}`
}

/**
 * 把 `datetime-local` 的值换回网关要求的 UTC 形式。
 * @param value - the local input value
 * @returns `YYYY-MM-DDTHH:mm:ssZ`, or undefined when it does not parse
 */
export function utcOfLocalInput(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (match === null) return undefined
  const [, year, month, day, hour, minute] = match
  const at = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), 0, 0)
  if (Number.isNaN(at.getTime())) return undefined
  return `${at.toISOString().slice(0, 19)}Z`
}

/** 快捷时刻的种类 / the kinds of quick moment */
export type QuickMomentKind = 'inOneHour' | 'tomorrowNine' | 'nextMondayNine'

/** 一个快捷时刻 / one quick moment */
export interface QuickMoment {
  readonly kind: QuickMomentKind
  readonly iso: string
}

/**
 * 从"现在"推几个读者真正常用的发布时刻（本地 9:00 之类）。
 * @param nowMs - the current instant
 * @returns the quick moments, in offer order
 */
export function quickMomentsOf(nowMs: number): readonly QuickMoment[] {
  const now = new Date(nowMs)
  const inOneHour = new Date(Math.ceil((nowMs + 3_600_000) / 60_000) * 60_000)
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0)
  const sinceMonday = (now.getDay() + 6) % 7
  const nextMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMonday + 7, 9, 0, 0, 0)
  const isoOf = (at: Date): string => `${at.toISOString().slice(0, 19)}Z`
  return [
    { kind: 'inOneHour', iso: isoOf(inOneHour) },
    { kind: 'tomorrowNine', iso: isoOf(tomorrow) },
    { kind: 'nextMondayNine', iso: isoOf(nextMonday) },
  ]
}

/** 界面语言（拿浏览器的语言作代理：相对说法只影响措辞，不影响时刻本身）/ the UI language (browser language as a proxy: the relative wording never changes the instant itself) */
export function uiLocaleOf(): 'zh' | 'en' {
  try {
    return (globalThis.navigator?.language ?? 'zh').startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'zh'
  }
}

/**
 * 本地某天早上 9 点对应的 UTC 瞬时（"在这天新建"的默认时刻）。
 * The UTC instant of 09:00 local on one local day (the default moment of "create on
 * this day").
 * @param day - the local date `YYYY-MM-DD`
 * @returns `YYYY-MM-DDTHH:mm:ssZ`, or the input unchanged when it does not parse
 */
export function morningOfLocalDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (match === null) return day
  const [, year, month, date] = match
  const at = new Date(Number(year), Number(month) - 1, Number(date), 9, 0, 0, 0)
  if (Number.isNaN(at.getTime())) return day
  return `${at.toISOString().slice(0, 19)}Z`
}
