/**
 * The content section of the forum stylesheet: cards, controls, list rows, marks and states.
 *
 * These are the rules a reader sees while reading: the topic list's row rhythm, the
 * four page states, and the primitives they are assembled from. Every value is a
 * token, which is the point of keeping them in one file rather than beside each
 * component.
 *
 * 论坛样式表的内容一节：卡片、控件、列表行、标记与各种状态。
 *
 * 这些是读者阅读时看到的规则：话题列表的行节奏、页面四态，以及装配它们的基础件。每个值都是令牌，这正是把它们放在一个
 * 文件里而不是各组件旁边的意义。
 *
 * @module @veren/forum-ui/client/styles-content
 */

/** The card, control, list, badge and state rules. 卡片、控件、列表、徽章与状态的规则。 */
export const CONTENT_CSS = `
/* ── 3. Card ──────────────────────────────────────────────────────────────── */
.forum-card {
  background: var(--forum-card);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-lg);
  padding: var(--forum-space-lg);
  margin-bottom: var(--forum-space-lg);
}
.forum-card:last-child { margin-bottom: 0; }
.forum-card-title {
  margin: 0 0 var(--forum-space-md);
  color: var(--forum-foreground);
  font-size: var(--forum-type-section-title-size);
  font-weight: var(--forum-type-section-title-weight);
}

/* ── 4. Button (components/basic.md §3.1) ─────────────────────────────────── */
.forum-button {
  display: inline-flex;
  align-items: center;
  gap: var(--forum-space-sm);
  padding: var(--forum-space-sm) var(--forum-space-lg);
  border: 1px solid transparent;
  border-radius: var(--forum-radius-md);
  font: inherit;
  font-size: var(--forum-type-body-size);
  line-height: 1.4;
  cursor: pointer;
  transition: background var(--forum-motion-fast), transform var(--forum-motion-fast);
}
.forum-button:active { transform: translateY(1px); }
.forum-button[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-button.is-primary { background: var(--forum-primary); color: var(--forum-background); }
.forum-button.is-secondary { background: var(--forum-secondary); color: var(--forum-foreground); }
.forum-button.is-danger { background: var(--forum-destructive); color: var(--forum-background); }
/* 悬停属于组件：宿主会把每个 button:hover 画成近黑，因此这里必须显式覆盖。 */
/* Hover belongs to the component: the host paints every button:hover near-black. */
.forum-button.is-primary:hover { background: var(--forum-primary-hover); }
.forum-button.is-secondary:hover { background: var(--forum-secondary-hover); }
.forum-button.is-danger:hover { filter: brightness(0.92); }
.forum-button[disabled]:hover { background: inherit; filter: none; }
.forum-button.is-full { width: 100%; justify-content: center; }
.forum-button:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }

/* ── 5. Field (components/basic.md §3.2) ──────────────────────────────────── */
.forum-field { display: flex; flex-direction: column; gap: var(--forum-space-sm); margin-bottom: var(--forum-space-md); }
.forum-field-label { font-size: var(--forum-type-label-size); font-weight: var(--forum-type-label-weight); color: var(--forum-muted-foreground); }
.forum-field-required { color: var(--forum-destructive); margin-left: var(--forum-space-xs); }
.forum-field-error { color: var(--forum-destructive); font-size: var(--forum-type-caption-size); margin: 0; }
.forum-field-description { color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); margin: 0; }
.forum-textarea, .forum-input {
  width: 100%;
  padding: var(--forum-space-sm);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-md);
  background: var(--forum-background);
  color: var(--forum-foreground);
  font: inherit;
  line-height: 1.6;
  resize: vertical;
}
.forum-textarea:focus-visible, .forum-input:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 1px; }

/* ── 6. Topic list (composite.md §3.3, product.md §7 wireframe) ───────────── */
.forum-list { display: flex; flex-direction: column; }
.forum-list-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-list-item {
  padding: var(--forum-space-lg);
  background: var(--forum-card);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-md);
  transition: background var(--forum-motion-fast), border-color var(--forum-motion-fast);
}
.forum-list-item:hover { border-color: var(--forum-muted-foreground); }
.forum-list-item:focus-within { border-color: var(--forum-primary); }
.forum-list-row { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--forum-space-md); }
.forum-list-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--forum-space-sm);
  min-width: 0;
  margin: 0;
  padding: 0;
  background: none;
  border: 0;
  color: var(--forum-foreground);
  text-align: left;
  cursor: pointer;
}
.forum-list-title-text { font-size: var(--forum-type-body-large-size); font-weight: 600; line-height: 1.5; }
.forum-list-title:hover .forum-list-title-text { color: var(--forum-primary); }
.forum-list-title:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; border-radius: var(--forum-radius-sm); }
.forum-list-bounty {
  flex: none;
  padding: 2px var(--forum-space-sm);
  border-radius: var(--forum-radius-sm);
  background: var(--forum-secondary);
  color: var(--forum-primary);
  font-size: var(--forum-type-label-size);
  font-weight: var(--forum-type-label-weight);
}
.forum-list-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--forum-space-sm);
  margin: var(--forum-space-sm) 0 0;
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-caption-size);
  font-variant-numeric: tabular-nums;
}
.forum-list-author { color: var(--forum-foreground); font-weight: 500; }
.forum-list-tags { display: flex; flex-wrap: wrap; gap: var(--forum-space-xs); margin: var(--forum-space-sm) 0 0; }
.forum-list-loading { display: grid; place-items: center; padding: var(--forum-space-xxxl) 0; }
.forum-load-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--forum-space-sm);
  width: 100%;
  margin-top: var(--forum-space-lg);
  padding: var(--forum-space-sm) var(--forum-space-lg);
  background: var(--forum-card);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-md);
  color: var(--forum-foreground);
  font: inherit;
  font-size: var(--forum-type-body-size);
  cursor: pointer;
  transition: background var(--forum-motion-fast);
}
.forum-load-more:hover:not([disabled]) { background: var(--forum-muted); }
.forum-load-more[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-load-more:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-list-end { margin: var(--forum-space-xl) 0 0; color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); text-align: center; }

/* ── 7. Badge and tag (components/basic.md inventory) ─────────────────────── */
.forum-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--forum-space-sm);
  border-radius: var(--forum-radius-sm);
  font-size: var(--forum-type-label-size);
  font-weight: var(--forum-type-label-weight);
  line-height: 1.4;
}
.forum-badge.is-success { background: var(--forum-primary); color: var(--forum-background); }
.forum-badge.is-neutral { background: var(--forum-muted); color: var(--forum-muted-foreground); }
.forum-badge.is-accent { background: var(--forum-secondary); color: var(--forum-primary); }
.forum-badge.is-danger { background: var(--forum-destructive); color: var(--forum-background); }
.forum-tag {
  padding: 2px var(--forum-space-sm);
  border-radius: var(--forum-radius-sm);
  background: var(--forum-muted);
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-label-size);
  line-height: 1.4;
}

/* ── 8. Empty and page states (ui.md §4, pages.md §5) ─────────────────────── */
.forum-empty {
  padding: var(--forum-space-xxxl) var(--forum-space-xl);
  border: 1px dashed var(--forum-border);
  border-radius: var(--forum-radius-lg);
  background: var(--forum-card);
  color: var(--forum-muted-foreground);
  text-align: center;
}
.forum-empty-title { margin: 0 0 var(--forum-space-sm); color: var(--forum-foreground); font-size: var(--forum-type-body-size); font-weight: 600; }
.forum-empty-body { margin: 0; font-size: var(--forum-type-caption-size); line-height: 1.6; }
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
`
