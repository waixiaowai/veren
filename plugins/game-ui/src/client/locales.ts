/**
 * The panel's locale-owned copy: every visible string has one key in both
 * languages, and a missing translation is a type error. Server data — ids,
 * statuses, package names — stays verbatim and is never translated.
 *
 * 面板的本地化文案：每个可见字符串在中英两边各有一个键，漏译是类型错误。服务端数据——id、状态、包名——
 * 保持原样，绝不被翻译。
 *
 * @module @veren/game-ui/client/locales
 */

import { en } from './copy-en.ts'
import { zh } from './copy-zh.ts'

/** The locale namespace this panel registers. 本面板注册的本地化命名空间。 */
export const NS = 'game'

/** The dictionary keys this panel owns. 本面板拥有的词典键。 */
export type GameKey = keyof typeof en

/** The English dictionary. 英文词典。 */
export const enCopy: Record<GameKey, string> = en

/** The Chinese dictionary. 中文词典。 */
export const zhCopy: Record<GameKey, string> = zh

/** Registerable dictionaries. 可注册的词典。 */
export const dictionaries = { zh: zhCopy, en: enCopy } as const
