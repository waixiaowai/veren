/**
 * The moment vocabulary the panel shows and the dialog accepts.
 *
 * Every moment in this application is UTC and travels as an ISO instant, so the
 * panel formats and edits it in UTC too: a reader who sees "09:00" and a reschedule
 * dialog that opens with "09:00" mean the same instant, and no browser time zone
 * silently shifts a publish time. These helpers are pure, so the format and the
 * parser are pinned by tests instead of by looking at the screen.
 *
 * 面板展示与对话框接受的时刻词汇。
 *
 * 本应用里每个时刻都是 UTC，并以 ISO 瞬时值传输，因此面板也按 UTC 格式化与编辑：读者看到的
 * 「09:00」与改期对话框里预填的「09:00」是同一个瞬时，浏览器时区不会悄悄挪动发布时刻。这些助手
 * 是纯函数，格式与解析因此由测试钉住，而不是靠看屏幕。
 *
 * @module @veren/postiz-ui/client/time
 */

/** The moment form the gateway requires: `YYYY-MM-DDTHH:mm:ssZ`. 网关要求的时刻形式。 */
const MOMENT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/

/**
 * Pad one date part to two digits.
 * @param value - the part, already read in UTC.
 * @returns the two-digit form.
 */
function two(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Whether a moment reads as the gateway's own form.
 *
 * The pattern alone would accept `2026-02-31T00:00:00Z`, so the value is also
 * required to round-trip through `Date.parse`.
 * @param text - what the reader typed.
 * @returns whether the gateway would accept it.
 */
export function isMomentInput(text: string): boolean {
  if (!MOMENT_PATTERN.test(text)) return false
  return !Number.isNaN(Date.parse(text))
}

/**
 * Convert an ISO instant into the form the reschedule field edits.
 * @param iso - the row's `publishAtUtc`.
 * @returns `YYYY-MM-DDTHH:mm:ssZ`, or the input unchanged when it does not parse.
 */
export function momentInputOf(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  return `${new Date(ms).toISOString().slice(0, 19)}Z`
}

/**
 * Render an ISO instant for reading: `2026-11-07 08:30 UTC`.
 * @param iso - the row's `publishAtUtc`.
 * @returns the readable moment, or the input unchanged when it does not parse.
 */
export function formatMoment(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  const at = new Date(ms)
  const day = `${String(at.getUTCFullYear())}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`
  return `${day} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`
}

/**
 * The moment a new dialog starts at: one hour from now, to the minute.
 * @param nowMs - the current instant, passed in so the value stays testable.
 * @returns `YYYY-MM-DDTHH:mm:ssZ`.
 */
export function defaultMoment(nowMs: number): string {
  const at = new Date(Math.ceil((nowMs + 3_600_000) / 60_000) * 60_000)
  return `${at.toISOString().slice(0, 19)}Z`
}

/**
 * Render one posting time as `HH:MM`.
 *
 * The host stores a posting time as minutes after midnight in the channel's own
 * schedule, so the panel shows it as a wall clock reading and never shifts it.
 * 把一个发布时段渲染为 `HH:MM`。宿主把发布时段存为渠道自身排期里「午夜之后的分钟数」，
 * 因此面板只把它当墙上时钟读数显示，绝不做时区偏移。
 * @param minute - minutes after midnight.
 * @returns the `HH:MM` reading.
 */
export function formatPostingTime(minute: number): string {
  return `${two(Math.floor(minute / 60))}:${two(minute % 60)}`
}
