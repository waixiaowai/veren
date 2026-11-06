/**
 * The reschedule dialog's form state.
 *
 * The state lives in a hook rather than in the dialog component so the component
 * stays a view: what a reader typed, whether the box is busy, and the refusal are
 * decided here, and the refusal keeps the gateway's own sentence rather than a
 * summary of it — an operator who is told "the moment is in the past" can act on it,
 * one who is told "the operation failed" cannot.
 *
 * 改期对话框的表单状态。
 *
 * 状态放在钩子里而不是对话框组件里，是为了让组件保持为视图：读者输入了什么、提交是否在进行、以及拒绝
 * 原因都在这里决定；拒绝原因保留网关自己的句子而不是它的摘要——被告知「时刻早于当前」的操作者能据此行
 * 动，被告知「操作失败」的不能。
 *
 * @module @veren/postiz-ui/client/dialog-reschedule-form
 */

import { useState } from 'react'
import type { PostizTranslate } from './panel-types.ts'
import { isMomentInput, momentInputOf } from './time.ts'
import type { RescheduleRequest, WriteOutcome } from './types.ts'

/** What the reschedule dialog binds. 改期对话框绑定的内容。 */
export interface RescheduleForm {
  /** The moment being typed. 正在输入的时刻。 */
  readonly moment: string
  /** Whether a published row is asked to be delivered again. 是否要求重发已发布的行。 */
  readonly republish: boolean
  /** Whether a submit is in flight. 是否正在提交。 */
  readonly busy: boolean
  /** The refusal to show, when the last submit failed. 上次提交失败时要显示的拒绝原因。 */
  readonly failure: string | undefined
  /** Take an edited moment. 接收编辑后的时刻。 */
  readonly setMoment: (value: string) => void
  /** Take the republish decision. 接收重发决定。 */
  readonly setRepublish: (value: boolean) => void
  /** Submit the form. 提交表单。 */
  readonly submit: () => void
}

/** What the reschedule form needs. 改期表单所需的东西。 */
export interface RescheduleFormInput {
  /** The row's id, which the gateway calls the root post. 行的 id，网关称之为根帖。 */
  readonly rowId: string
  /** The row's current moment, which the field starts at. 行的当前时刻，字段以它开局。 */
  readonly publishAtUtc: string
  /** Submit one reschedule to the gateway. 向网关提交一次改期。 */
  readonly onSubmit: (request: RescheduleRequest) => Promise<WriteOutcome>
  /** Report the moment the gateway settled on. 报告网关落定的时刻。 */
  readonly onDone: (moment: string) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Build the reschedule form's state.
 * @param input - the row, the submit callback, and the translator.
 * @returns the form state and its submit action.
 */
export function useRescheduleForm(input: RescheduleFormInput): RescheduleForm {
  const [moment, setMoment] = useState(() => momentInputOf(input.publishAtUtc))
  const [republish, setRepublish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const submit = (): void => {
    if (!isMomentInput(moment)) {
      setFailure(input.t('rescheduleInvalid'))
      return
    }
    setBusy(true)
    setFailure(undefined)
    void input.onSubmit({ rootPostId: input.rowId, publishAt: moment, republish })
      .then(outcome => { settle(input, outcome, moment, setBusy, setFailure) })
  }
  return { moment, republish, busy, failure, setMoment, setRepublish, submit }
}

/**
 * Turn one submit answer into form state.
 * @param input - the form's inputs, for the fallback sentence.
 * @param outcome - what the injected callback answered.
 * @param moment - the moment that was submitted.
 * @param setBusy - clear the busy flag.
 * @param setFailure - record the refusal.
 * @returns nothing.
 */
function settle(
  input: RescheduleFormInput,
  outcome: WriteOutcome,
  moment: string,
  setBusy: (busy: boolean) => void,
  setFailure: (failure: string | undefined) => void,
): void {
  setBusy(false)
  if (outcome.ok) {
    input.onDone(moment)
    return
  }
  setFailure(outcome.message === '' ? input.t('genericFailure') : outcome.message)
}
