/**
 * Relative time for list rows, in the one place the design asks for it.
 *
 * ui.md §6 fixes three rules this module implements: relative time in lists, absolute
 * time in detail and on hover, and one formatting entry instead of each component
 * inventing its own. The function returns a unit and a count rather than a sentence,
 * because English singular and plural are different keys — a component that
 * concatenated "1 minutes ago" would be wrong in one of the two languages.
 *
 * 列表行的相对时间，放在设计要求的唯一地点。
 *
 * ui.md §6 固定了本模块实现的三条规则：列表用相对时间、详情与悬停用绝对时间、格式化只有一个入口而不是各组件自己发明。
 * 函数返回单位与数量而不是一句话，因为英文单复数对应不同的键——自己拼「1 minutes ago」的组件一定会在两种语言里的
 * 一种里出错。
 *
 * @module @veren/forum-ui/client/time
 */

/** What one timestamp is, relative to now. 一个时间戳相对于此刻是什么。 */
export type RelativeTime =
  | { readonly unit: 'justNow' }
  | { readonly unit: 'minute' | 'hour' | 'day', readonly value: number }
  | { readonly unit: 'date', readonly text: string }

/** The longest gap still described in days; beyond it a list shows the date. 仍用天描述的最长间隔；超过它列表显示日期。 */
const DAY_LIMIT = 7

/** The number of milliseconds in one minute/hour/day. 一分钟/小时/天对应的毫秒数。 */
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * Describe one timestamp relative to a reference instant.
 *
 * The reference instant is a parameter rather than `Date.now()` inside, so the answer
 * is a pure function of its inputs and can be asserted without freezing the clock.
 * 把时间戳相对一个参照时刻描述出来。
 *
 * 参照时刻是参数而不是函数内的 `Date.now()`，因此答案是输入的纯函数，无需冻结时钟即可断言。
 * @param createdAt - the timestamp, in epoch milliseconds.
 * @param now - the reference instant, in epoch milliseconds.
 * @returns the relative description.
 */
export function relativeTimeOf(createdAt: number, now: number): RelativeTime {
  const elapsed = now - createdAt
  // 未来时间（时钟漂移、服务端时区错）按「刚刚」处理，而不是显示负数——列表里出现「-3 分钟前」没有意义。
  // A future timestamp (clock drift, a server in another timezone) reads as "just now" instead
  // of a negative number, which is meaningless in a list.
  if (elapsed < MINUTE) return { unit: 'justNow' }
  if (elapsed < HOUR) return { unit: 'minute', value: Math.floor(elapsed / MINUTE) }
  if (elapsed < DAY) return { unit: 'hour', value: Math.floor(elapsed / HOUR) }
  if (elapsed < DAY_LIMIT * DAY) return { unit: 'day', value: Math.floor(elapsed / DAY) }
  return { unit: 'date', text: isoDateOf(createdAt) }
}

/**
 * Render a relative description with the page's translator.
 *
 * English picks a singular key only at exactly one; Chinese uses the same word for
 * both, which is why the two dictionaries carry both keys with the same value.
 * 用页面的翻译函数渲染相对描述。
 *
 * 英文只在恰好为一时取单数键；中文单复数同词，因此两本字典都携带两个键、值相同。
 * @param relative - the description produced by {@link relativeTimeOf}.
 * @param t - the page's translator.
 * @returns the label a list row shows.
 */
export function relativeTimeLabel(relative: RelativeTime, t: (key: TimeKey) => string): string {
  if (relative.unit === 'justNow') return t('justNow')
  if (relative.unit === 'date') return relative.text
  const singular = relative.value === 1
  const key: TimeKey = relative.unit === 'minute'
    ? (singular ? 'minuteAgo' : 'minutesAgo')
    : relative.unit === 'hour'
      ? (singular ? 'hourAgo' : 'hoursAgo')
      : (singular ? 'dayAgo' : 'daysAgo')
  return `${String(relative.value)} ${t(key)}`
}

/** The dictionary keys this module reads; a subset of the page's own key union. 本模块读取的字典键；页面键联合的子集。 */
export type TimeKey =
  | 'justNow' | 'minuteAgo' | 'minutesAgo'
  | 'hourAgo' | 'hoursAgo' | 'dayAgo' | 'daysAgo'

/**
 * The Chinese wording used when a component has no translator, so a row never
 * renders an empty time slot. Chinese does not inflect for number, which is why
 * both members of a pair carry the same text.
 * 组件没有翻译函数时使用的中文措辞，使一行永远不会出现空白的时间槽。中文不随数变形，因此一对键的两个成员文本相同。
 */
export const TIME_FALLBACK: Readonly<Record<TimeKey, string>> = {
  justNow: '刚刚',
  minuteAgo: '分钟前',
  minutesAgo: '分钟前',
  hourAgo: '小时前',
  hoursAgo: '小时前',
  dayAgo: '天前',
  daysAgo: '天前',
}

/**
 * The absolute form a hover tooltip shows (ui.md §6: absolute time on hover).
 * 悬停提示显示的绝对形式（ui.md §6：悬停用绝对时间）。
 * @param createdAt - the timestamp, in epoch milliseconds.
 * @returns the local date and time as text.
 */
export function absoluteTimeOf(createdAt: number): string {
  return new Date(createdAt).toLocaleString()
}

/**
 * The `datetime` attribute's machine form, so assistive technology reads the same instant.
 * `datetime` 属性的机器形式，使辅助技术读到同一时刻。
 * @param createdAt - the timestamp, in epoch milliseconds.
 * @returns the ISO 8601 string.
 */
export function isoTimeOf(createdAt: number): string {
  return new Date(createdAt).toISOString()
}

/**
 * Format one timestamp as a plain `YYYY-MM-DD` date.
 * 把一个时间戳格式化为朴素的 `YYYY-MM-DD` 日期。
 * @param createdAt - the timestamp, in epoch milliseconds.
 * @returns the date text.
 */
function isoDateOf(createdAt: number): string {
  const date = new Date(createdAt)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${String(date.getFullYear())}-${month}-${day}`
}
