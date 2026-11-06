/**
 * The panel's keyboard grammar, as a pure mapping.
 *
 * SYS-16 asks for a path a reader can walk without a pointer: the list is one focus
 * stop, arrows move within it, Enter opens, Esc closes, and two mnemonics open the
 * dialogs. The translation from a key stroke to an intent lives here so it can be
 * tested without a DOM, and the components only decide what to do with the intent
 * they receive.
 *
 * 面板的键盘语法，作为一张纯映射。
 *
 * SYS-16 要求一条不用指针也能走通的路径：列表是一个焦点停靠点，方向键在其中移动，Enter 打开，Esc 关闭，
 * 两个助记键打开对话框。把一次按键翻译成意图的逻辑住在这里，因此不依赖 DOM 就能测试；组件只决定收到意图后
 * 做什么。
 *
 * @module @veren/postiz-ui/client/keyboard
 */

/** What one key press asks the panel to do. 一次按键要求面板做的事。 */
export type KeyboardIntent =
  | { readonly kind: 'move', readonly delta: number }
  | { readonly kind: 'open' }
  | { readonly kind: 'close' }
  | { readonly kind: 'reschedule' }
  | { readonly kind: 'new' }

/** The part of a keyboard event this mapping reads. 本映射读取的键盘事件部分。 */
export interface KeyStroke {
  /** The pressed key, as `KeyboardEvent.key` spells it. 按下的键，`KeyboardEvent.key` 的写法。 */
  readonly key: string
  /** The tag name of the focused element, when the environment reports one. 获得焦点的元素的标签名。 */
  readonly tagName?: string | undefined
}

/** Elements that consume ordinary typing themselves. 自行消费普通输入的元素的标签名。 */
const TEXT_ENTRY = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * Whether focus sits in a field that owns ordinary typing.
 * @param tagName - the focused element's tag name, or `undefined` when unknown.
 * @returns whether a letter key belongs to the field rather than to the panel.
 */
function isTextEntry(tagName: string | undefined): boolean {
  return tagName === undefined ? false : TEXT_ENTRY.has(tagName)
}

/**
 * Translate one key press into an intent.
 *
 * Escape is answered wherever focus is, because closing an overlay is exactly what a
 * reader expects it to do inside a field as well. Every other intent is refused while
 * focus is in a text field, so typing "r" in the content box writes an "r".
 * @param stroke - the pressed key and the focused element's tag name.
 * @returns the intent, or `undefined` when this key means nothing to the panel.
 */
export function intentOfKey(stroke: KeyStroke): KeyboardIntent | undefined {
  if (stroke.key === 'Escape') return { kind: 'close' }
  if (isTextEntry(stroke.tagName)) return undefined
  switch (stroke.key) {
    case 'ArrowDown': return { kind: 'move', delta: 1 }
    case 'ArrowUp': return { kind: 'move', delta: -1 }
    case 'Enter': return { kind: 'open' }
    case 'r':
    case 'R': return { kind: 'reschedule' }
    case 'n':
    case 'N': return { kind: 'new' }
    default: return undefined
  }
}

/**
 * Read the tag name of an event target.
 *
 * `KeyboardEvent.target` is an `EventTarget`, which carries no tag name; only an
 * `Element` does. The panel handler uses this so the mapping above cannot depend on
 * the DOM.
 * @param target - the event's target, or `null`.
 * @returns the tag name, or `undefined` when the target is not an element.
 */
export function tagNameOf(target: EventTarget | null): string | undefined {
  return target instanceof Element ? target.tagName : undefined
}

/**
 * Keep one index inside a list.
 * @param index - the index asked for.
 * @param length - how many rows the list has.
 * @returns the index clamped to `0 … length - 1`, or 0 for an empty list.
 */
export function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0
  if (index < 0) return 0
  return index > length - 1 ? length - 1 : index
}
