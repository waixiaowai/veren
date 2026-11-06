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
/* ── Panel scroll (ui.md §1.4: pages use the native scrollbar) ────────────── */
/* 宿主把中间列的高度固定住并裁掉溢出；面板若没有自己的滚动容器，长页面会被裁掉且
   没有滚动条。因此面板就是那个容器：它填满面板盒子，并独占唯一的滚动条。
   scrollbar-gutter: stable 让短页面与长页面共用同一内容宽度，切换时外框不左右跳。 */
/* The host fixes the centre column's height and clips overflow; without a scroll
   container of its own a long page is clipped and gets no scrollbar. The panel is
   therefore that container: it fills the panel box and owns the only scrollbar.
   scrollbar-gutter: stable keeps short and long pages at the same content width,
   so the frame does not shift sideways when switching. */
.forum-panel {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

/* ── Frame and shell (ui.md §1.4, composite.md §4) ────────────────────────── */
.forum-frame {
  width: 100%;
  max-width: var(--forum-content-max);
  margin-inline: auto;
  container-type: inline-size;
}
/* 正文页不缩外框，只收内容列：宽容器下主列宽度 = 外框 − 两侧留白 − 侧栏轨位 − 栏间距，
   与首页主列逐像素一致；窄容器下两者都堆叠为整宽。880 的阅读度量仍作上限。 */
/* Prose pages do not narrow the frame, only the content column: in a wide container
   the main column is frame − gutters − rail track − gap, pixel-identical to the feed's
   main column; in a narrow container both stack to full width. The 880 reading
   measure remains the upper bound. */
@container (min-width: 1025px) {
  .forum-frame[data-width="reading"] .forum-shell-main {
    max-width: min(
      var(--forum-content-reading),
      calc(100cqw - 2 * var(--forum-space-xxl) - var(--forum-rail-size) - var(--forum-space-xl))
    );
  }
}
.forum-shell {
  --forum-rail-size: 320px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--forum-rail-size);
  align-items: start;
  gap: var(--forum-space-xl);
  padding: var(--forum-space-xxl) var(--forum-space-xxl) var(--forum-space-xxxl);
}
.forum-shell.is-single { grid-template-columns: minmax(0, 1fr); }
.forum-shell[data-side="260"] { --forum-rail-size: 260px; }
.forum-shell[data-side="360"] { --forum-rail-size: 360px; }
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
