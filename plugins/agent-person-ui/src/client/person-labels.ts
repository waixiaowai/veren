/**
 * A profession id's display name.
 *
 * Only `standard` has a dictionary label today; an unknown preset id stays
 * verbatim because the value is model-facing identity, not copy.
 * 职业 id 的显示名。今天只有 `standard` 有词典标签；未知 preset id 原样显示，因为它是面向模型的身份值，不是文案。
 *
 * @module @veren/agent-person-ui/client/person-labels
 */

import type { PersonKey } from './locales.ts'

/** The panel's translate seat. 面板的翻译座位。 */
export type Translate = (key: PersonKey) => string

/**
 * Resolve a profession id to the label a person reads.
 * @param t - the translate seat.
 * @param id - the profession id.
 * @returns the dictionary label, or the id itself.
 */
export function professionLabel(t: Translate, id: string): string {
  return id === 'standard' ? t('professionStandard') : id
}
