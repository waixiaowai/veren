/**
 * Prove the panel's labels actually differ between the two languages.
 *
 * The screen cannot prove it: the language switch lives in the host, and this profile has no
 * control for it. But the dictionaries are plain objects, so the question "does this label change"
 * is answerable directly — and that is the half of SYS-19 a screenshot could never settle anyway.
 *
 * 证明面板的标签在两个语言下确实不同。
 *
 * 屏幕上证明不了：语言切换属于宿主，而这个 profile 没有它的控件。但词典只是普通对象，因此「这个标签会不会变」是
 * 可以直接回答的问题——而那正是 SYS-19 里截图永远settle不了的那一半。
 */

import { describe, expect, it } from 'vitest'
import { en, zh } from '../src/client/locales.ts'

/** The keys the panel's visible labels read. 面板可见标签所读的键。 */
const VISIBLE = [
  'messages', 'back', 'retry', 'endOfList', 'pinned',
  'accepted', 'acceptAnswer', 'loginToReply', 'cancel',
  'submitReply', 'refresh', 'markAllRead',
  'replies', 'noReplies', 'noRepliesBody',
  'replyTo', 'replyToComment', 'collapseThread', 'expandThread', 'replyDepthLimit',
] as const

describe('every visible label follows the language', () => {
  it('translates each label differently in the two dictionaries', () => {
    // 一个两语同文的键（例如纯符号）会通过这条断言，那是因为它本来就无需翻译；这里列出的都是有中文和英文两种写法的
    // 标签，因此「两种相同」意味着某一侧漏翻了。
    // A key that reads the same in both (a symbol, say) would pass this assertion because it needs
    // no translation; every key listed here has both a Chinese and an English wording, so
    // "identical" means one side was never translated.
    for (const key of VISIBLE) {
      expect(en[key], `en.${key} must differ from zh.${key}`).not.toBe(zh[key])
      expect(en[key].length, `en.${key} must not be empty`).toBeGreaterThan(0)
      expect(zh[key].length, `zh.${key} must not be empty`).toBeGreaterThan(0)
    }
  })

  it('keeps the English dictionary free of Chinese characters', () => {
    // 漏翻的形态是「英文词典里留着中文」：键在、值是源语言。
    // The shape of an untranslated line is Chinese inside the English dictionary: the key is there,
    // the value is the source language.
    for (const [key, value] of Object.entries(en)) {
      expect(/[\u4e00-\u9fff]/.test(value), `en.${key} carries Chinese: ${value}`).toBe(false)
    }
  })

  it('reads the same keys from both dictionaries', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  })
})
