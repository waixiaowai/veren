/**
 * The control and state section of the forum stylesheet.
 *
 * Buttons, fields, cards, empty states, page states, spinner, overlay, toast and the
 * console table live here: the parts that behave the same on every page. Colours and
 * sizes come from tokens only; a literal here is the one thing ui.md §1.1 rules out.
 *
 * 论坛样式表的控件与状态一节。
 *
 * 按钮、字段、卡片、空态、页面状态、转圈、浮层、轻提示与运营台表格都在这里：这些部分在每个页面上行为一致。颜色与尺寸只取
 * 令牌；这里出现字面值正是 ui.md §1.1 排除的那件事。
 *
 * @module @veren/forum-ui/client/styles-base
 */

/** The control, state and console rules. 控件、状态与运营台的规则。 */
export const BASE_CSS = `
/* ── Card ─────────────────────────────────────────────────────────────────── */
.forum-card {
  background: var(--forum-card);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-lg);
  padding: var(--forum-space-lg);
  margin-bottom: var(--forum-space-lg);
}
.forum-card:last-child { margin-bottom: 0; }

/* ── Button (components/basic.md §3.1) ────────────────────────────────────── */
.forum-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--forum-space-xs);
  padding: var(--forum-space-sm) var(--forum-space-lg);
  border: 1px solid transparent;
  border-radius: var(--forum-radius-md);
  font: inherit;
  font-size: var(--forum-type-body-size);
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--forum-motion-fast), border-color var(--forum-motion-fast), transform var(--forum-motion-fast);
}
.forum-button:active { transform: translateY(1px); }
.forum-button[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-button.is-primary { background: var(--forum-primary); color: var(--forum-background); }
.forum-button.is-secondary {
  background: var(--forum-card);
  border-color: var(--forum-border);
  color: var(--forum-foreground);
}
.forum-button.is-danger { background: var(--forum-destructive); color: var(--forum-background); }
/* 悬停属于组件：宿主会把每个 button:hover 画成近黑，因此这里必须显式覆盖。 */
/* Hover belongs to the component: the host paints every button:hover near-black. */
.forum-button.is-primary:hover { background: var(--forum-primary-hover); }
.forum-button.is-secondary:hover { background: var(--forum-secondary); border-color: var(--forum-muted-foreground); }
.forum-button.is-danger:hover { filter: brightness(0.92); }
.forum-button[disabled]:hover { background: var(--forum-secondary); filter: none; }
.forum-button.is-full { width: 100%; }
.forum-button:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }

/* ── Field (components/basic.md §3.2) ─────────────────────────────────────── */
.forum-field { display: flex; flex-direction: column; gap: var(--forum-space-sm); margin-bottom: var(--forum-space-md); }
.forum-field-label { font-size: var(--forum-type-label-size); font-weight: var(--forum-type-label-weight); color: var(--forum-muted-foreground); }
.forum-field-required { color: var(--forum-destructive); margin-left: var(--forum-space-xs); }
.forum-field-error { color: var(--forum-destructive); font-size: var(--forum-type-caption-size); margin: 0; }
.forum-field-description { color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); margin: 0; }
.forum-textarea, .forum-input {
  width: 100%;
  padding: var(--forum-space-sm) var(--forum-space-md);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-md);
  background: var(--forum-background);
  color: var(--forum-foreground);
  font: inherit;
  line-height: 1.7;
  resize: vertical;
  transition: border-color var(--forum-motion-fast), box-shadow var(--forum-motion-fast);
}
.forum-textarea:hover, .forum-input:hover { border-color: var(--forum-muted-foreground); }
.forum-textarea:focus-visible, .forum-input:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 1px; border-color: var(--forum-primary); }

/* ── Empty and page states (ui.md §4, pages.md §5) ────────────────────────── */
.forum-empty {
  padding: var(--forum-space-xxxl) var(--forum-space-xl);
  border: 1px dashed var(--forum-border);
  border-radius: var(--forum-radius-lg);
  background: var(--forum-card);
  color: var(--forum-muted-foreground);
  text-align: center;
}
.forum-empty-title { margin: 0 0 var(--forum-space-sm); color: var(--forum-foreground); font-size: var(--forum-type-body-large-size); font-weight: 600; }
.forum-empty-body { margin: 0 0 var(--forum-space-lg); font-size: var(--forum-type-caption-size); line-height: 1.6; }
.forum-page-state { padding: var(--forum-space-xxxl) 0; color: var(--forum-muted-foreground); text-align: center; }
.forum-page-state.is-error { color: var(--forum-destructive); text-align: left; }
.forum-retry {
  margin-top: var(--forum-space-md);
  padding: var(--forum-space-xs) var(--forum-space-md);
  background: none;
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-sm);
  color: inherit;
  font: inherit;
  font-size: var(--forum-type-caption-size);
  cursor: pointer;
}
.forum-retry:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }

/* ── Spinner and motion (ui.md §2) ────────────────────────────────────────── */
.forum-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid var(--forum-muted);
  border-top-color: var(--forum-primary);
  border-radius: 50%;
  animation: forum-spin var(--forum-motion-base) linear infinite;
}
@keyframes forum-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .forum-spinner { animation: none; } }

/* ── Overlay and toast (components/basic.md §3.3, §3.5) ───────────────────── */
.forum-overlay { position: fixed; inset: 0; display: grid; place-items: center; background: color-mix(in oklch, var(--forum-foreground) 40%, transparent); animation: forum-fade var(--forum-motion-slow); }
.forum-overlay-panel { width: calc(100% - var(--forum-space-xxl)); max-width: 32rem; padding: var(--forum-space-xl); background: var(--forum-card-raised); color: var(--forum-foreground); border-radius: var(--forum-radius-xl); box-shadow: var(--forum-shadow-overlay); }
.forum-overlay-title { margin: 0 0 var(--forum-space-sm); font-size: var(--forum-type-section-title-size); font-weight: var(--forum-type-section-title-weight); }
.forum-overlay-body { margin: 0; color: var(--forum-muted-foreground); line-height: 1.6; }
.forum-overlay-actions { display: flex; justify-content: flex-end; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); }
@keyframes forum-fade { from { opacity: 0; } to { opacity: 1; } }
.forum-toasts { position: fixed; right: var(--forum-space-lg); bottom: var(--forum-space-lg); z-index: 20; display: flex; flex-direction: column; gap: var(--forum-space-sm); }
.forum-toast { padding: var(--forum-space-sm) var(--forum-space-md); background: var(--forum-card-raised); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-md); box-shadow: var(--forum-shadow-hover); animation: forum-fade var(--forum-motion-fast); }
.forum-toast.is-error { color: var(--forum-destructive); border-color: var(--forum-destructive); }

/* ── Console table (components/business.md §3.3) ──────────────────────────── */
.forum-table { width: 100%; border-collapse: collapse; font-size: var(--forum-type-body-size); }
.forum-table th, .forum-table td { padding: var(--forum-space-sm); border-bottom: 1px solid var(--forum-border); text-align: left; }
.forum-table thead th { color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-weight: var(--forum-type-label-weight); }
.forum-pager { display: flex; align-items: center; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); }
.forum-console-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--forum-space-lg); margin-bottom: var(--forum-space-lg); }
.forum-console-bar .forum-page-title { margin: 0; }
`
