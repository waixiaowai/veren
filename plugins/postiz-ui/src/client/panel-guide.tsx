/**
 * 首屏的三步上手：默认展开给第一次来的人，之后记住"已读过"并收成一行的开关。
 *
 * 每天的熟手不该滚过一遍说明，第一次来的人又不该去别处找用法；同一个控件同时满足两者：
 * 默认展开，读过后点一下收起，选择记在本地存储里（只影响这台机器上的这个页面）。
 * The three-step guide on the first screen: open for a first-time reader, then
 * remembered as read and folded into one line. A daily user should not scroll past
 * the explanation, a newcomer should not hunt for it elsewhere, and one control
 * serves both: open by default, foldable, and the choice is kept in local storage
 * (it only affects this page on this machine).
 * @module @veren/postiz-ui/client/panel-guide
 */
import { useState } from 'react'
import type { PostizTranslate } from './panel-types.ts'

/** 本地存储键 / the local storage key */
const STORAGE_KEY = 'postiz.guide.folded'

/** 读回上次的选择（读不到就展开）/ reads the last choice (open when unreadable) */
function foldedOf(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** 记住选择（存不下也不影响使用）/ remembers the choice (a storage failure never breaks the page) */
function remember(folded: boolean): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, folded ? '1' : '0')
  } catch {
    /* 隐私模式等存不下时忽略：本次仍然生效 / ignore when storage is unavailable: this session still works */
  }
}

/** 三步的内容 / the three steps */
function stepsOf(t: PostizTranslate): readonly { readonly title: string, readonly body: string }[] {
  return [
    { title: t('guideStep1Title'), body: t('guideStep1Body') },
    { title: t('guideStep2Title'), body: t('guideStep2Body') },
    { title: t('guideStep3Title'), body: t('guideStep3Body') },
  ]
}

/**
 * Render the foldable three-step guide.
 * @param props - the translator.
 * @returns the guide strip and its toggle.
 */
export function Guide({ t }: { readonly t: PostizTranslate }) {
  const [folded, setFolded] = useState(foldedOf)
  const toggle = (): void => {
    const next = !folded
    setFolded(next)
    remember(next)
  }
  return (
    <div className="pz-guide-wrap" data-folded={folded}>
      <button type="button" className="pz-guide-toggle" aria-expanded={!folded} onClick={toggle}>
        {folded ? t('guideToggleClosed') : t('guideToggleOpen')}
      </button>
      {folded
        ? null
        : (
          <ol className="pz-guide">
            {stepsOf(t).map((step) => (
              <li key={step.title} className="pz-guide-step">
                <span className="pz-guide-title">{step.title}</span>
                <span className="pz-guide-body">{step.body}</span>
              </li>
            ))}
          </ol>
        )}
    </div>
  )
}
