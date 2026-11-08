/**
 * The new-content dialog's form state.
 *
 * A submit carries four decisions — the body, the channels, the intent, and the
 * moment — and the intent decides whether the moment matters at all: a draft and an
 * immediate publish ignore it, a schedule cannot. The rules live here so the dialog
 * component stays a view, and a refusal keeps the gateway's own sentence.
 *
 * 新建内容对话框的表单状态。
 *
 * 一次提交携带四个决定——正文、渠道、意图、时刻——而意图决定时刻是否重要：草稿与立即发布不看它，排期
 * 不能没有它。规则住在这里，对话框组件因此保持为视图；被拒绝时保留网关自己的句子。
 *
 * @module @veren/postiz-ui/client/dialog-compose-form
 */

import { useState } from 'react'
import type { PostizPanelKey } from './locales.ts'
import type { PostizTranslate } from './panel-types.ts'
import { defaultMoment, isMomentInput, momentInputOf } from './time.ts'
import type { ComposeRequest, SubmitIntent, WriteOutcome } from './types.ts'

/** The intents the dialog offers, in the order the select shows them. 对话框提供的意图及其顺序。 */
export const INTENTS: readonly { readonly intent: SubmitIntent, readonly label: PostizPanelKey }[] = [
  { intent: 'draft', label: 'composeIntentDraft' },
  { intent: 'schedule', label: 'composeIntentSchedule' },
  { intent: 'now', label: 'composeIntentNow' },
]

/**
 * Read one select value as an intent.
 * @param value - the value the select reported.
 * @returns the matching intent, or `draft` for anything unexpected.
 */
export function intentOf(value: string): SubmitIntent {
  const found = INTENTS.find(entry => entry.intent === value)
  return found === undefined ? 'draft' : found.intent
}

/** What the new-content dialog binds. 新建内容对话框绑定的内容。 */
export interface ComposeForm {
  /** The body being written. 正在写的正文。 */
  readonly content: string
  /** The channels chosen so far. 已选中的渠道。 */
  readonly selectedIds: readonly string[]
  /** The chosen intent. 选中的意图。 */
  readonly intent: SubmitIntent
  /** The moment being typed. 正在输入的时刻。 */
  readonly moment: string
  /** Whether a submit is in flight. 是否正在提交。 */
  readonly busy: boolean
  /** The refusal to show, when the last submit failed. 上次提交失败时要显示的拒绝原因。 */
  readonly failure: string | undefined
  /** Take an edited body. 接收编辑后的正文。 */
  readonly setContent: (value: string) => void
  /** Add or remove one channel. 增删一个渠道。 */
  readonly toggleChannel: (channelId: string) => void
  /** Take a chosen intent. 接收选中的意图。 */
  readonly setIntent: (value: SubmitIntent) => void
  /** Take an edited moment. 接收编辑后的时刻。 */
  readonly setMoment: (value: string) => void
  /** Submit the form. 提交表单。 */
  readonly submit: () => void
}

/** What the new-content form needs. 新建内容表单所需的东西。 */
export interface ComposeFormInput {
  /** The current instant, passed in so the default moment stays testable. 当前瞬时，使默认时刻可测。 */
  readonly nowMs: number
  /** 预填时刻（无则按 nowMs 推一小时）/ a prefilled moment (otherwise an hour from nowMs) */
  readonly initialMoment?: string | undefined
  /** Submit one piece of content to the gateway. 向网关提交一条内容。 */
  readonly onSubmit: (request: ComposeRequest) => Promise<WriteOutcome>
  /** Report how many channels the submit reached. 报告提交触及的渠道数。 */
  readonly onDone: (count: number) => void
  /** The bound translator. 绑定的翻译函数。 */
  readonly t: PostizTranslate
}

/**
 * Check one draft against the rules the gateway would refuse.
 * @param draft - the four decisions the form holds.
 * @returns the locale key of the first broken rule, or `undefined` when it may go.
 */
function brokenRuleOf(draft: {
  readonly content: string
  readonly selectedIds: readonly string[]
  readonly intent: SubmitIntent
  readonly moment: string
}): PostizPanelKey | undefined {
  if (draft.content.trim() === '') return 'composeContentRequired'
  if (draft.selectedIds.length === 0) return 'composeChannelsRequired'
  if (draft.intent !== 'now' && !isMomentInput(draft.moment)) return 'rescheduleInvalid'
  return undefined
}

/**
 * Build the new-content form's state.
 * @param input - the current instant, the submit callback, and the translator.
 * @returns the form state and its submit action.
 */
export function useComposeForm(input: ComposeFormInput): ComposeForm {
  const [content, setContent] = useState('')
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([])
  const [intent, setIntent] = useState<SubmitIntent>('draft')
  const [moment, setMoment] = useState(() => input.initialMoment ?? defaultMoment(input.nowMs))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const draft = { content, selectedIds, intent, moment }
  const toggleChannel = (channelId: string): void => {
    setSelectedIds(current => current.includes(channelId) ? current.filter(one => one !== channelId) : [...current, channelId])
  }
  const submit = (): void => {
    const broken = brokenRuleOf(draft)
    if (broken !== undefined) {
      setFailure(input.t(broken))
      return
    }
    setBusy(true)
    setFailure(undefined)
    void input.onSubmit(requestOf(draft, input.nowMs))
      .then(outcome => { settle(input, outcome, draft.selectedIds.length, setBusy, setFailure) })
  }
  return { ...draft, busy, failure, setContent, toggleChannel, setIntent, setMoment, submit }
}

/**
 * Build the request one submitted draft sends.
 *
 * When the moment does not read as a gateway moment — a draft may leave it alone —
 * the current instant stands in, so the body always carries one.
 * @param draft - the four decisions the form holds.
 * @param nowMs - the current instant.
 * @returns the request body.
 */
function requestOf(draft: {
  readonly content: string
  readonly selectedIds: readonly string[]
  readonly intent: SubmitIntent
  readonly moment: string
}, nowMs: number): ComposeRequest {
  const publishAt = isMomentInput(draft.moment) ? draft.moment : momentInputOf(new Date(nowMs).toISOString())
  return { content: draft.content, integrationIds: draft.selectedIds, intent: draft.intent, publishAt }
}

/**
 * Turn one submit answer into form state.
 * @param input - the form's inputs, for the fallback sentence.
 * @param outcome - what the injected callback answered.
 * @param count - how many channels the submit carried.
 * @param setBusy - clear the busy flag.
 * @param setFailure - record the refusal.
 * @returns nothing.
 */
function settle(
  input: ComposeFormInput,
  outcome: WriteOutcome,
  count: number,
  setBusy: (busy: boolean) => void,
  setFailure: (failure: string | undefined) => void,
): void {
  setBusy(false)
  if (outcome.ok) {
    input.onDone(count)
    return
  }
  setFailure(outcome.message === '' ? input.t('genericFailure') : outcome.message)
}
