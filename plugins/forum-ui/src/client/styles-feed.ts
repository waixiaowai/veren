/**
 * The feed section of the forum stylesheet: toolbar, community cards, marks, rail.
 *
 * This is where the page earns "looks like a community": a stable card rhythm, a type
 * spine that tells a discussion from a question at a glance, a byline with a face, and
 * a rail whose ranking is a tool rather than decoration. All values are tokens; the
 * card's hover lift uses the one elevation token the design adds.
 *
 * 论坛样式表的内容流一节：工具栏、社区卡片、标记与侧栏。
 *
 * 页面在这里取得「像个社区」的观感：稳定的卡片节奏、一眼区分讨论与问答的类型色脊、带脸的作者行，以及把榜单当工具而不是装饰
 * 的侧栏。所有值都是令牌；卡片的悬停抬升用设计新增的那一个高程令牌。
 *
 * @module @veren/forum-ui/client/styles-feed
 */

/** The toolbar, card, mark, skeleton and rail rules. 工具栏、卡片、标记、骨架与侧栏的规则。 */
export const FEED_CSS = `
/* ── Toolbar: sort tabs and category chips ────────────────────────────────── */
.forum-feed-controls {
  position: sticky;
  top: 0;
  z-index: 5;
  padding-top: var(--forum-space-sm);
  margin-bottom: var(--forum-space-sm);
  background: var(--forum-background);
}
.forum-feed-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--forum-space-lg);
  margin-bottom: var(--forum-space-md);
}
.forum-feed-count { color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-variant-numeric: tabular-nums; }
.forum-segmented {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  background: var(--forum-muted);
  border-radius: var(--forum-radius-md);
}
.forum-segment {
  padding: 5px var(--forum-space-md);
  border: 0;
  border-radius: calc(var(--forum-radius-md) - 2px);
  background: none;
  color: var(--forum-muted-foreground);
  font: inherit;
  font-size: var(--forum-type-caption-size);
  font-weight: 500;
  cursor: pointer;
  transition: background var(--forum-motion-fast), color var(--forum-motion-fast), box-shadow var(--forum-motion-fast);
}
.forum-segment:hover { color: var(--forum-foreground); }
.forum-segment.is-active { background: var(--forum-card); color: var(--forum-foreground); box-shadow: var(--forum-shadow-card); }

.forum-chips { display: flex; flex-wrap: wrap; gap: var(--forum-space-sm); margin-bottom: var(--forum-space-sm); }
.forum-chip-button {
  padding: 4px var(--forum-space-md);
  border: 1px solid var(--forum-border);
  border-radius: 999px;
  background: var(--forum-card);
  color: var(--forum-muted-foreground);
  font: inherit;
  font-size: var(--forum-type-caption-size);
  cursor: pointer;
  transition: background var(--forum-motion-fast), border-color var(--forum-motion-fast), color var(--forum-motion-fast);
}
.forum-chip-button:hover { border-color: var(--forum-muted-foreground); color: var(--forum-foreground); }
.forum-chip-button.is-active { background: var(--forum-foreground); border-color: var(--forum-foreground); color: var(--forum-background); }

/* ── Topic card (product.md §7 wireframe, made a community card) ──────────── */
.forum-feed-list { display: flex; flex-direction: column; }
.forum-topic-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-topic-card {
  position: relative;
  display: flex;
  gap: var(--forum-space-lg);
  padding: var(--forum-space-lg) var(--forum-space-lg) var(--forum-space-lg) var(--forum-space-xl);
  background: var(--forum-card);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-lg);
  transition: border-color var(--forum-motion-fast), box-shadow var(--forum-motion-fast), transform var(--forum-motion-fast);
}
.forum-topic-card:hover {
  border-color: color-mix(in oklch, var(--forum-primary) 45%, var(--forum-border));
  box-shadow: var(--forum-shadow-hover);
}
.forum-topic-card:focus-within { border-color: var(--forum-primary); box-shadow: var(--forum-shadow-hover); }
.forum-topic-spine {
  position: absolute;
  left: 0;
  top: var(--forum-space-md);
  bottom: var(--forum-space-md);
  width: 3px;
  border-radius: 999px;
  background: var(--forum-primary);
  opacity: 0.9;
}
.forum-topic-card.is-kind-qa .forum-topic-spine { background: var(--forum-info); }
.forum-topic-card.is-kind-tweet .forum-topic-spine { background: var(--forum-success); }
.forum-topic-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--forum-space-sm); }
.forum-topic-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--forum-space-sm); }
.forum-topic-title {
  flex: 1 1 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--forum-foreground);
  font: inherit;
  font-size: var(--forum-type-card-title-size);
  font-weight: var(--forum-type-card-title-weight);
  line-height: 1.55;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: color var(--forum-motion-fast);
}
.forum-topic-title:hover { color: var(--forum-primary); }
.forum-topic-excerpt {
  margin: 0;
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-caption-size);
  line-height: 1.7;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.forum-topic-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--forum-space-sm);
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-caption-size);
}
.forum-topic-author { color: var(--forum-foreground); font-weight: 500; }
.forum-topic-category {
  padding: 1px var(--forum-space-sm);
  border-radius: 999px;
  background: color-mix(in oklch, var(--forum-primary) 9%, transparent);
  color: var(--forum-primary);
  font-size: var(--forum-type-label-size);
}
.forum-topic-dot { opacity: 0.6; }
.forum-topic-time { font-variant-numeric: tabular-nums; }
.forum-topic-stats { display: flex; align-items: center; gap: var(--forum-space-lg); margin-left: auto; }
.forum-topic-tags { display: flex; flex-wrap: wrap; gap: var(--forum-space-xs); }
.forum-topic-go {
  align-self: center;
  color: var(--forum-muted-foreground);
  opacity: 0;
  transform: translateX(-2px);
  transition: opacity var(--forum-motion-fast), transform var(--forum-motion-fast);
}
.forum-topic-card:hover .forum-topic-go, .forum-topic-card:focus-within .forum-topic-go { opacity: 1; transform: translateX(0); }
.forum-feed-actions { display: flex; align-items: center; gap: var(--forum-space-sm); }

/* ── Search ───────────────────────────────────────────────────────────────── */
.forum-search-form { display: flex; gap: var(--forum-space-sm); margin-bottom: var(--forum-space-lg); }
.forum-search-form .forum-input { flex: 1; }
.forum-search-hits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-search-hit-body {
  display: flex;
  flex-direction: column;
  gap: var(--forum-space-xs);
  width: 100%;
  padding: var(--forum-space-md) var(--forum-space-lg);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-lg);
  background: var(--forum-card);
  color: var(--forum-foreground);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--forum-motion-fast), box-shadow var(--forum-motion-fast);
}
.forum-search-hit-body:hover { border-color: color-mix(in oklch, var(--forum-primary) 45%, var(--forum-border)); box-shadow: var(--forum-shadow-hover); }
.forum-search-hit-body:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; }
.forum-search-hit-head { display: flex; align-items: center; gap: var(--forum-space-sm); }
.forum-search-hit-title { color: var(--forum-foreground); font-size: var(--forum-type-card-title-size); font-weight: var(--forum-type-card-title-weight); }
.forum-search-hit-snippet { color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); line-height: 1.7; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

/* ── Compose ──────────────────────────────────────────────────────────────── */
.forum-compose { display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-compose-problems { margin: 0; padding: var(--forum-space-md) var(--forum-space-lg); border-radius: var(--forum-radius-md); background: color-mix(in oklch, var(--forum-destructive) 8%, var(--forum-card)); color: var(--forum-destructive); font-size: var(--forum-type-caption-size); line-height: 1.8; }
.forum-compose-actions { display: flex; justify-content: flex-end; gap: var(--forum-space-sm); }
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
  transition: background var(--forum-motion-fast), border-color var(--forum-motion-fast);
}
.forum-load-more:hover:not([disabled]) { background: var(--forum-secondary); border-color: var(--forum-muted-foreground); }
.forum-load-more[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-list-end { margin: var(--forum-space-xl) 0 0; color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); text-align: center; }

/* ── Skeleton ─────────────────────────────────────────────────────────────── */
.forum-skeleton {
  display: block;
  border-radius: var(--forum-radius-sm);
  background: linear-gradient(90deg, var(--forum-muted), color-mix(in oklch, var(--forum-muted) 55%, var(--forum-card)), var(--forum-muted));
  background-size: 200% 100%;
  animation: forum-shimmer 1.4s linear infinite;
}
.forum-skeleton.is-line { width: 55%; height: 12px; }
.forum-skeleton.is-title { width: 65%; height: 20px; }
.forum-skeleton.is-avatar { width: var(--forum-avatar-sm); height: var(--forum-avatar-sm); border-radius: 999px; flex: none; }
.forum-topic-skeletons .forum-topic-card { pointer-events: none; }
@keyframes forum-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .forum-skeleton { animation: none; } }

/* ── Home rail (composite.md §2 HomeAside) ────────────────────────────────── */
.forum-rail { display: flex; flex-direction: column; gap: var(--forum-space-lg); }
.forum-widget { padding: var(--forum-space-lg); background: var(--forum-card); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-lg); }
.forum-widget-title {
  display: flex;
  align-items: center;
  gap: var(--forum-space-xs);
  margin: 0 0 var(--forum-space-md);
  color: var(--forum-foreground);
  font-size: var(--forum-type-label-size);
  font-weight: 600;
  letter-spacing: 0.02em;
}
.forum-widget-title svg { color: var(--forum-muted-foreground); }
.forum-widget-body { min-width: 0; }
.forum-aside-copy { margin: 0; color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); line-height: 1.6; }

.forum-rank { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-rank-item { display: flex; align-items: flex-start; gap: var(--forum-space-sm); min-width: 0; }
.forum-rank-num { flex: none; width: 16px; color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; }
.forum-rank-num.is-top { color: var(--forum-primary); }
.forum-rank-body { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.forum-rank-title {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--forum-foreground);
  font: inherit;
  font-size: var(--forum-type-caption-size);
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: color var(--forum-motion-fast);
}
.forum-rank-title:hover { color: var(--forum-primary); }
.forum-rank-meta { display: flex; align-items: center; gap: 4px; color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-variant-numeric: tabular-nums; }

.forum-member-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-md); }
.forum-member-item { display: flex; align-items: center; gap: var(--forum-space-sm); min-width: 0; }
.forum-member-name { min-width: 0; overflow: hidden; color: var(--forum-foreground); font-size: var(--forum-type-caption-size); text-overflow: ellipsis; white-space: nowrap; }
.forum-member-count { flex: none; margin-left: auto; color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-variant-numeric: tabular-nums; }
`
