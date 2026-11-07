/**
 * 发布时刻的输入控件：本地时间选择器 + 常用时刻快捷项 + UTC 备查行。
 *
 * 之前的做法要求读者手打 `2026-11-07T08:30:00Z`——普通人做不到，也不该被要求做到。
 * 现在用 `datetime-local`（浏览器自带日历）编辑本地时间，快捷项覆盖"一小时后 / 明天 9 点 /
 * 下周一 9 点"，转换仍由纯函数完成，提交给网关的依旧是 UTC 瞬时值。
 * The publish-moment control: a local time picker, quick moments, and a UTC
 * reference line. The old field asked the reader to type `2026-11-07T08:30:00Z` — an
 * ordinary person cannot, and should not have to; now a `datetime-local` input (the
 * browser's own calendar) edits the local moment, the quick chips cover "in an hour /
 * tomorrow 9 / next Monday 9", the conversion stays in pure helpers, and the gateway
 * still receives a UTC instant.
 * @module @veren/postiz-ui/client/dialog-moment
 */
import { formatUtcClock, localInputOf, localZoneName, quickMomentsOf, utcOfLocalInput } from './time-local.ts'
import type { PostizTranslate } from './panel-types.ts'

/** Props of {@link MomentPicker}. {@link MomentPicker} 的 props。 */
export interface MomentPickerProps {
  /** The field's label. 字段标签。 */
  readonly label: string
  /** The moment as `YYYY-MM-DDTHH:mm:ssZ` (UTC). UTC 形式（`YYYY-MM-DDTHH:mm:ssZ`）的时刻。 */
  readonly value: string
  /** Take the edited moment (UTC), or an empty string while the input is unreadable. 接收编辑后的 UTC 时刻；输入不可读时为空串。 */
  readonly onChange: (value: string) => void
  /** The current instant, so the quick moments are relative to now. 当前瞬时，快捷时刻据此推算。 */
  readonly nowMs: number
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/** 快捷项文案键 / the quick moment copy keys */
const QUICK_KEYS = { inOneHour: 'momentInOneHour', tomorrowNine: 'momentTomorrowNine', nextMondayNine: 'momentNextMondayNine' } as const

/**
 * Render the moment picker.
 * @param props - the label, the UTC moment, the change callback and the translator.
 * @returns the labelled picker with its quick moments and zone note.
 */
export function MomentPicker({ label, value, onChange, nowMs, t }: MomentPickerProps) {
  const input = localInputOf(value)
  const zone = localZoneName()
  return (
    <div className="pz-field">
      <label className="pz-field-label" htmlFor="pz-moment-input">{label}</label>
      <input id="pz-moment-input" className="pz-field-input" type="datetime-local" value={input}
        onChange={event => {
          const utc = utcOfLocalInput(event.target.value)
          onChange(utc ?? '')
        }} />
      <div className="pz-quick-row">
        {quickMomentsOf(nowMs).map(moment => (
          <button key={moment.kind} type="button" className="pz-quick"
            onClick={() => { onChange(moment.iso) }}>
            {t(QUICK_KEYS[moment.kind])}
          </button>
        ))}
      </div>
      <span className="pz-note">{t('momentZoneNote', { zone, utc: value === '' ? '—' : formatUtcClock(value) })}</span>
    </div>
  )
}
