/**
 * The layout section of the forum stylesheet: the frame, the shell and the page heads.
 *
 * ui.md §1.4 asks for a centred content maximum and a desktop two-column shell; this
 * file is where that structure lives. Container queries rather than viewport queries
 * are deliberate — the host sidebar already takes 280px, so the viewport lies about
 * how much room the page has, while the container knows.
 *
 * 论坛样式表的布局一节：外框、外壳与页头。
 *
 * ui.md §1.4 要求居中的内容上限与桌面两栏外壳，这个文件就是那个结构所在。有意用容器查询而不是视口查询——宿主侧栏已经
 * 吃掉 280px，视口会虚报页面可用的宽度，而容器知道。
 *
 * @module @veren/forum-ui/client/styles-shell
 */

/** The frame, shell, page-head and typography rules. 外框、外壳、页头与排版的规则。 */
export const LAYOUT_CSS = `
/* ── Frame and shell (ui.md §1.4, composite.md §4) ────────────────────────── */
.forum-frame {
  width: 100%;
  max-width: var(--forum-content-max);
  margin-inline: auto;
  container-type: inline-size;
}
.forum-frame[data-width="reading"] { max-width: var(--forum-content-reading); }
.forum-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: var(--forum-space-xl);
  padding: var(--forum-space-xxl) var(--forum-space-xxl) var(--forum-space-xxxl);
}
.forum-shell.is-single { grid-template-columns: minmax(0, 1fr); }
.forum-shell[data-side="260"] { grid-template-columns: minmax(0, 1fr) 260px; }
.forum-shell[data-side="360"] { grid-template-columns: minmax(0, 1fr) 360px; }
.forum-shell-main { min-width: 0; }
.forum-shell-aside { position: sticky; top: var(--forum-space-xl); min-width: 0; }

/* 容器窄于设计的大断点时，侧栏下沉；再窄一档，四边留白降一档。 */
/* Below the design's lg tier the rail stacks; below the next tiers the gutters shrink. */
@container (max-width: 1024px) {
  .forum-shell { grid-template-columns: minmax(0, 1fr); padding: var(--forum-space-xl) var(--forum-space-xl) var(--forum-space-xxl); }
  .forum-shell-aside { position: static; }
}
@container (max-width: 768px) {
  .forum-shell { padding: var(--forum-space-lg) var(--forum-space-lg) var(--forum-space-xl); }
}
@container (max-width: 640px) {
  .forum-shell { padding: var(--forum-space-md) var(--forum-space-md) var(--forum-space-xl); }
}

/* ── Feed head (ui.md §1.3) ───────────────────────────────────────────────── */
.forum-feed-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--forum-space-lg);
  margin-bottom: var(--forum-space-xl);
}
.forum-feed-heading { min-width: 0; }
.forum-feed-actions { display: flex; flex: none; align-items: center; gap: var(--forum-space-sm); }
.forum-page-title {
  margin: 0;
  color: var(--forum-foreground);
  font-size: var(--forum-type-page-title-size);
  font-weight: var(--forum-type-page-title-weight);
  line-height: 2rem;
  letter-spacing: -0.01em;
  text-wrap: balance;
}
.forum-page-subtitle {
  margin: var(--forum-space-xs) 0 0;
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-caption-size);
  line-height: 1.5;
}
.forum-back-link {
  display: inline-flex;
  align-items: center;
  gap: var(--forum-space-xs);
  margin: 0 0 var(--forum-space-lg);
  padding: 0;
  border: 0;
  background: none;
  color: var(--forum-muted-foreground);
  font: inherit;
  font-size: var(--forum-type-caption-size);
  cursor: pointer;
  transition: color var(--forum-motion-fast);
}
.forum-back-link:hover { color: var(--forum-foreground); }
.forum-back-link:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; border-radius: var(--forum-radius-sm); }

/* ── Screen-reader-only text ──────────────────────────────────────────────── */
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`
