/**
 * The shared dialog shell and the two field shapes both dialogs use.
 *
 * A dialog here is one overlay with a title, a close control, and a body: the veil
 * dims the page, the sheet scrolls its own content, and Escape is answered by the
 * page's key handler because the sheet is a descendant of the page root. The two
 * fields below exist so the reschedule and new-content dialogs cannot drift apart in
 * how they label a value or how a UTC moment is typed.
 *
 * 共用的对话框外壳，以及两个对话框都会用的两种字段形态。
 *
 * 这里的对话框是一个浮层：标题、关闭控件、内容体。遮罩压暗页面，面板自带滚动；Escape 由页面的键盘
 * 处理器应答，因为面板是页面根的子孙。下面两个字段的存在，是为了让改期与新建内容两个对话框在「如何标注
 * 取值」与「如何输入 UTC 时刻」上不会各走一路。
 *
 * @module @veren/postiz-ui/client/dialog
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PostizTranslate } from './panel-types.ts'

/** Props of {@link Dialog}. {@link Dialog} 的 props。 */
export interface DialogProps {
  /** The dialog's title, already localized. 已本地化的对话框标题。 */
  readonly title: string
  /** Close the dialog. 关闭对话框。 */
  readonly onClose: () => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
  /** The dialog's body. 对话框的内容体。 */
  readonly children: ReactNode
}

/**
 * Render the dialog shell.
 * @param props - the title, the close callback, and the body.
 * @returns the veil and the sheet.
 */
export function Dialog({ title, onClose, t, children }: DialogProps) {
  return (
    <div className="pz-veil">
      <div className="pz-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="pz-dialog-head">
          <h3 className="pz-dialog-title">{title}</h3>
          <span className="pz-spacer" />
          <Button variant="ghost" onClick={onClose} aria-label={t('dialogClose')}>{t('dialogCancel')}</Button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Props of {@link MomentField}. {@link MomentField} 的 props。 */
export interface MomentFieldProps {
  /** The field's label. 字段标签。 */
  readonly label: string
  /** The moment in `YYYY-MM-DDTHH:mm:ssZ`. 该时刻。 */
  readonly value: string
  /** Take the edited text. 接收编辑后的文本。 */
  readonly onChange: (value: string) => void
  /** The one-line reminder of the accepted format. 接受格式的一行提示。 */
  readonly hint: string
  /** The literal example shown as the placeholder. 作为占位符显示的字面示例。 */
  readonly example: string
}

/**
 * Render one UTC moment field.
 * @param props - the label, the value, the change callback, and the hint.
 * @returns the labelled input.
 */
export function MomentField({ label, value, onChange, hint, example }: MomentFieldProps) {
  return (
    <label className="pz-field">
      <span className="pz-field-label">{label}</span>
      <input className="pz-field-input" type="text" value={value} placeholder={example}
        onChange={event => { onChange(event.target.value) }} />
      <span className="pz-note">{hint}</span>
    </label>
  )
}
