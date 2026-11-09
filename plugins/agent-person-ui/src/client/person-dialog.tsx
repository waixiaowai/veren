/**
 * The create/edit dialog: the Modal shell, its footer, and the write it owns.
 *
 * The dialog owns the busy flag because it owns the write; a failure keeps it
 * open (the roster hook surfaces the error) instead of pretending the write
 * landed. The title follows the mode — create and edit are one dialog, not two.
 *
 * 新建/编辑对话框：Modal 外壳、它的页脚，以及它拥有的那次写入。
 *
 * 忙态由对话框持有，因为写入由它发起；失败时它保持打开（名册 hook 会显示错误），而不是假装写入成功。
 * 标题随档位切换——新建与编辑是同一个对话框，不是两个。
 *
 * @module @veren/agent-person-ui/client/person-dialog
 */

import { useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { NewPersonInput, PersonPatchInput, PersonView } from './remote.ts'
import type { Translate } from './person-labels.ts'
import { FORM_ID, PersonFields, personInputOf } from './person-form.tsx'

/** What the dialog needs: the mode, the choices and the two writes. 对话框所需：模式、可选项与两个写入。 */
export interface PersonDialogProps {
  readonly open: boolean
  readonly editing: PersonView | undefined
  readonly professions: readonly string[]
  readonly t: Translate
  readonly onClose: () => void
  readonly onCreate: (input: NewPersonInput) => Promise<PersonView>
  readonly onUpdate: (input: PersonPatchInput) => Promise<PersonView>
}

/**
 * The dialog's write state: the busy flag and the submit handler.
 *
 * Kept in a hook so the component reads as markup and the state transitions
 * stay in one place. A rejected write clears busy but keeps the dialog open.
 * 对话框的写入状态：忙态与提交处理。收进 hook，使组件读起来是标记、状态转换留在一处。被拒的写入清掉忙态，但保持
 * 对话框打开。
 * @param props - the dialog props.
 * @returns the busy flag and the submit handler.
 */
function usePersonSubmit(props: PersonDialogProps): {
  readonly busy: boolean
  readonly submit: (event: React.FormEvent<HTMLFormElement>) => void
} {
  const [busy, setBusy] = useState(false)
  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (busy) return
    const input = personInputOf(event.currentTarget)
    if (input === undefined) return
    setBusy(true)
    const write = props.editing === undefined
      ? props.onCreate(input)
      : props.onUpdate({ id: props.editing.id, ...input })
    write.then(() => { props.onClose() }, () => undefined).finally(() => { setBusy(false) })
  }
  return { busy, submit }
}

/** The dialog footer: cancel, and the submit button that reaches the form by id. 对话框页脚：取消，以及按 id 触达表单的提交按钮。 */
function PersonDialogFooter(props: {
  readonly busy: boolean
  readonly t: Translate
  readonly onCancel: () => void
}): React.JSX.Element {
  return (
    <>
      <Button variant="outline" disabled={props.busy} onClick={props.onCancel}>{props.t('cancelAction')}</Button>
      <Button variant="primary" type="submit" form={FORM_ID} disabled={props.busy}>{props.t('saveAction')}</Button>
    </>
  )
}

/**
 * Render the dialog for the current mode.
 * @param props - the dialog props.
 * @returns the dialog.
 */
export function PersonDialog(props: PersonDialogProps): React.JSX.Element {
  const { busy, submit } = usePersonSubmit(props)
  const close = (): void => { if (!busy) props.onClose() }
  const professions = props.professions.length > 0 ? props.professions : ['standard']
  return (
    <Modal
      open={props.open}
      title={props.editing === undefined ? props.t('createTitle') : props.t('editAction')}
      closeLabel={props.t('closeAction')}
      onClose={close}
      contentClassName="person-dialog-content"
      footer={<PersonDialogFooter busy={busy} t={props.t} onCancel={close} />}
    >
      <form id={FORM_ID} onSubmit={submit}>
        <PersonFields key={props.editing?.id ?? 'create'} editing={props.editing} professions={professions} t={props.t} />
      </form>
    </Modal>
  )
}
