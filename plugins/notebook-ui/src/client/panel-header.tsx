/**
 * The notebook page's header: the page heading, the owner selector, the
 * refresh / new-note buttons, and the load-error banner with its retry. A
 * presentation component — every fact arrives via props, every action via a
 * callback. The heading, the owner selector, and the action buttons each render
 * in their own small component.
 *
 * 记事本页面的头部：页面标题、归属选择器、刷新/新建按钮，以及带重试的加载
 * 错误横幅。展示组件——事实全部经 props 到达，动作全部经回调发出。标题、归属
 * 选择器与动作按钮各自成小组件渲染。
 *
 * @module @veren/notebook-ui/client/panel-header
 */

/** The page's own notebook glyph, used in the panel header. */
function NotebookGlyph() {
  return (
    <svg width="19" height="19" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 2.5h8v11h-8z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M5.5 9h5M5.5 11h3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/** Props of {@link NotebookHeader}, all derived from the body's view. */
export interface NotebookHeaderProps {
  readonly heading: string
  readonly subtitle: string
  readonly ownerLabel: string
  readonly ownerHint: string
  readonly removedLabel: string
  /** 历史职业盒在下拉里的标注。 / The legacy profession box's mark in the owner selector. */
  readonly legacyMark: string
  readonly refreshLabel: string
  readonly newLabel: string
  readonly exportLabel: string
  readonly owners: ReadonlyArray<{ readonly id: string; readonly declared: boolean; readonly kind?: 'person' | 'legacy' | undefined; readonly name?: string | undefined }>
  readonly owner: string | undefined
  readonly ownerDisabled: boolean
  readonly onChooseOwner: (owner: string) => void
  readonly onRefresh: () => void
  readonly onStartNew: () => void
  readonly onExport: (owner: string) => void
  /**
   * The claim controls, present only while a legacy (read-only) box is selected:
   * the people it may be claimed to, and the action. `undefined` hides them.
   * 认领控件，只在选中历史（只读）盒时存在：可认领到的人，与动作。`undefined` 时隐藏。
   */
  readonly claim?: {
    readonly label: string
    readonly hint: string
    readonly actionLabel: string
    readonly candidates: ReadonlyArray<{ readonly id: string; readonly label: string }>
    readonly target: string
    readonly onChooseTarget: (personId: string) => void
    readonly onClaim: () => void
  } | undefined
  /** The view mode toggle's state and labels; hidden when `undefined`. 视图模式切换的状态与文案；`undefined` 时隐藏。 */
  readonly mode?: {
    readonly value: 'canvas' | 'list'
    readonly canvasLabel: string
    readonly listLabel: string
    readonly onChange: (mode: 'canvas' | 'list') => void
  } | undefined
}

/** 画布/列表模式切换：两枚按钮的分段控件。The canvas/list mode toggle: a segmented two-button control. */
function ViewModeToggle({ mode }: { readonly mode: NonNullable<NotebookHeaderProps['mode']> }) {
  const option = (value: 'canvas' | 'list', label: string) => (
    <button
      key={value}
      type="button"
      className={`notebook-mode-btn${mode.value === value ? ' is-active' : ''}`}
      aria-pressed={mode.value === value}
      onClick={() => { mode.onChange(value) }}
    >
      {label}
    </button>
  )
  return (
    <div className="notebook-mode" role="group" aria-label={`${mode.canvasLabel} / ${mode.listLabel}`}>
      {option('canvas', mode.canvasLabel)}
      {option('list', mode.listLabel)}
    </div>
  )
}

/** The heading block: glyph + title + subtitle. 标题块：图形 + 标题 + 副标题。 */
function NotebookHeading({ heading, subtitle }: { readonly heading: string; readonly subtitle: string }) {
  return (
    <div className="notebook-heading">
      <div className="notebook-heading-row">
        <span className="notebook-mark" aria-hidden="true"><NotebookGlyph /></span>
        <h1>{heading}</h1>
      </div>
      <p>{subtitle}</p>
    </div>
  )
}

/** 归属下拉选项的一行文案：人的盒显示人名（`person:` id 作后备），历史盒显示保留的
 * 拼法并标注「历史职业盒（只读）」；已不在名册的盒再叠一层移除标注。
 * / One owner option's label: a person box shows the person's name (the `person:` id is the
 * fallback); a legacy box keeps its preserved spelling and carries the legacy mark; a box
 * no longer on its roster adds the removed mark on top. */
function optionLabel(
  one: { readonly id: string; readonly declared: boolean; readonly kind?: 'person' | 'legacy' | undefined; readonly name?: string | undefined },
  removedLabel: string,
  legacyMark: string,
): string {
  const label = one.kind === 'legacy' ? `${one.name ?? one.id} \u00b7 ${legacyMark}` : one.name ?? one.id
  return one.declared ? label : `${label} (${removedLabel})`
}

/** The owner selector: hidden while the owners list is empty.
 * 归属选择器：归属列表为空时不渲染。 */
function NotebookOwnerSelect({ label, hint, removedLabel, legacyMark, owners, owner, onChooseOwner }: {
  readonly label: string
  readonly hint: string
  readonly removedLabel: string
  readonly legacyMark: string
  readonly owners: ReadonlyArray<{ readonly id: string; readonly declared: boolean; readonly kind?: 'person' | 'legacy' | undefined; readonly name?: string | undefined }>
  readonly owner: string | undefined
  readonly onChooseOwner: (owner: string) => void
}) {
  if (owners.length === 0) return null
  return (
    <label className="notebook-owner" title={hint}>
      <span>{label}</span>
      <select
        value={owner ?? ''}
        aria-label={label}
        onChange={event => { onChooseOwner(event.target.value) }}
      >
        {owners.map(one => (
          <option key={one.id} value={one.id}>
            {optionLabel(one, removedLabel, legacyMark)}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * The claim controls for a selected legacy box: pick the person, then claim.
 * A legacy box is read-only, so this is the only action it offers.
 * 选中历史盒时的认领控件：选人，然后认领。历史盒只读，所以这是它唯一的动作。
 */
function NotebookClaim({ claim }: { readonly claim: NonNullable<NotebookHeaderProps['claim']> }) {
  return (
    <span className="notebook-claim" title={claim.hint}>
      <span>{claim.label}</span>
      <select
        value={claim.target}
        aria-label={claim.label}
        onChange={event => { claim.onChooseTarget(event.target.value) }}
      >
        {claim.candidates.map(one => (
          <option key={one.id} value={one.id}>{one.label}</option>
        ))}
      </select>
      <button type="button" className="notebook-btn is-primary" disabled={claim.target === ''} onClick={() => { claim.onClaim() }}>
        {claim.actionLabel}
      </button>
    </span>
  )
}

/** The refresh / export / new-note action buttons. 刷新/导出/新建动作按钮。 */
function NotebookActions({ refreshLabel, exportLabel, newLabel, ownerDisabled, owner, onRefresh, onStartNew, onExport }: {
  readonly refreshLabel: string
  readonly exportLabel: string
  readonly newLabel: string
  readonly ownerDisabled: boolean
  readonly owner: string | undefined
  readonly onRefresh: () => void
  readonly onStartNew: () => void
  readonly onExport: (owner: string) => void
}) {
  return (
    <>
      <button type="button" className="notebook-btn" onClick={() => { onRefresh() }}>
        {refreshLabel}
      </button>
      <button
        type="button"
        className="notebook-btn"
        disabled={owner === undefined}
        onClick={() => { if (owner !== undefined) onExport(owner) }}
      >
        {exportLabel}
      </button>
      <button type="button" className="notebook-btn is-primary" disabled={ownerDisabled} onClick={onStartNew}>
        {newLabel}
      </button>
    </>
  )
}

/** The header: heading + owner selector + refresh/new actions. */
export function NotebookHeader(props: NotebookHeaderProps) {
  return (
    <header className="notebook-header">
      <NotebookHeading heading={props.heading} subtitle={props.subtitle} />
      <div className="notebook-actions">
        {props.mode !== undefined && <ViewModeToggle mode={props.mode} />}
        <NotebookOwnerSelect
          label={props.ownerLabel}
          hint={props.ownerHint}
          removedLabel={props.removedLabel}
          legacyMark={props.legacyMark}
          owners={props.owners}
          owner={props.owner}
          onChooseOwner={props.onChooseOwner}
        />
        <NotebookActions
          refreshLabel={props.refreshLabel}
          exportLabel={props.exportLabel}
          newLabel={props.newLabel}
          ownerDisabled={props.ownerDisabled}
          owner={props.owner}
          onRefresh={props.onRefresh}
          onStartNew={props.onStartNew}
          onExport={props.onExport}
        />
        {props.claim !== undefined && <NotebookClaim claim={props.claim} />}
      </div>
    </header>
  )
}

/** Props of the load-error banner. */
export interface NotebookErrorBannerProps {
  readonly failedLabel: string
  readonly error: string
  readonly retryLabel: string
  readonly onRefresh: () => void
}

/** The load-error banner with its retry button. */
export function NotebookErrorBanner(props: NotebookErrorBannerProps) {
  return (
    <div className="notebook-banner" role="alert">
      <span>{props.failedLabel}: {props.error}</span>
      <button type="button" className="notebook-btn" onClick={() => { props.onRefresh() }}>
        {props.retryLabel}
      </button>
    </div>
  )
}
