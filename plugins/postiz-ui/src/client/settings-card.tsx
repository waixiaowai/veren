/**
 * 设置页的一张卡：标题 + 一句用途 + 内容 + 右侧主操作。
 *
 * 设置页原来只有四个 h3 和裸列表，滚动时四块糊成一片；一张卡一个分区让"这些设置属于同一件事"
 * 变成视觉事实，也让每块的主操作有固定的位置。
 * One card on the settings page: a title, a one-line purpose, the content, and the
 * primary action on the right. The page used to be four h3 headings over bare lists,
 * which smeared together while scrolling; one card per section makes "these settings
 * belong together" a visual fact and gives each section's main action a fixed place.
 * @module @veren/postiz-ui/client/settings-card
 */
import { useState, type ReactNode } from 'react'

/** Props of {@link SettingsCard}. {@link SettingsCard} 的 props。 */
export interface SettingsCardProps {
  /** The section title. 分区标题。 */
  readonly title: string
  /** One line saying what the section is for. 一句话说明这个分区是干什么的。 */
  readonly hint: string
  /** The section's content. 分区内容。 */
  readonly children: ReactNode
  /** The section's primary action, when it has one. 该分区的主操作（可选）。 */
  readonly action?: ReactNode
}

/**
 * Render one settings card.
 * @param props - the title, the hint, the content and the optional action.
 * @returns the card.
 */
export function SettingsCard({ title, hint, children, action }: SettingsCardProps) {
  return (
    <section className="pz-settings-card" aria-label={title}>
      <header className="pz-settings-head">
        <div className="pz-settings-titles">
          <h3 className="pz-section-title">{title}</h3>
          <p className="pz-settings-hint">{hint}</p>
        </div>
        {action === undefined ? null : <div className="pz-settings-action">{action}</div>}
      </header>
      <div className="pz-settings-body">{children}</div>
    </section>
  )
}

/** Props of {@link CopyButton}. {@link CopyButton} 的 props。 */
export interface CopyButtonProps {
  /** The text to copy. 要复制的文本。 */
  readonly value: string
  /** The idle label. 空闲时的文案。 */
  readonly label: string
  /** The label after a successful copy. 复制成功后的文案。 */
  readonly copiedLabel: string
}

/**
 * 一键复制（密钥这类"看得到但抄不动"的值需要它）；剪贴板不可用时安静失败、不影响页面。
 * One-click copy (needed for values like key hints that are visible but impractical to
 * transcribe); when the clipboard is unavailable it fails quietly and never breaks the
 * page.
 * @param props - the value and the two labels
 * @returns the copy button
 */
export function CopyButton({ value, label, copiedLabel }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    const done = (): void => {
      setCopied(true)
      globalThis.setTimeout(() => { setCopied(false) }, 1500)
    }
    try {
      void globalThis.navigator?.clipboard?.writeText(value).then(done, () => undefined)
    } catch {
      /* 剪贴板不可用：保持安静 / clipboard unavailable: stay quiet */
    }
  }
  return (
    <button type="button" className="pz-copy" onClick={copy} aria-label={label}>
      {copied ? copiedLabel : label}
    </button>
  )
}
