/**
 * The marks section of the forum stylesheet: avatar, chip, tag and stat.
 *
 * These are the atoms a content list is built from — a face, a type mark, a
 * subject, a count — and they appear on every screen, so they get a layer of their
 * own rather than riding along with the feed that happens to show them first.
 *
 * 论坛样式表的标记一节：头像、chip、标签与计数。
 *
 * 这些是一份内容列表的原子——一张脸、一个类型标记、一个主题、一个计数——它们出现在每一屏上，因此单独成层，而不是
 * 搭乘最先用到它们的那条流。
 *
 * @module @veren/forum-ui/client/styles-marks
 */

/** The avatar, chip, tag and stat rules. 头像、chip、标签与计数的规则。 */
export const MARKS_CSS = `
/* ── Marks: avatar, chip, tag, stat ───────────────────────────────────────── */
.forum-avatar {
  display: inline-grid;
  flex: none;
  place-items: center;
  border-radius: 999px;
  font-weight: 600;
  line-height: 1;
  text-transform: uppercase;
  user-select: none;
}
.forum-avatar.is-sm { width: var(--forum-avatar-sm); height: var(--forum-avatar-sm); font-size: 10px; }
.forum-avatar.is-md { width: var(--forum-avatar-md); height: var(--forum-avatar-md); font-size: 12px; }
.forum-avatar.is-lg { width: var(--forum-avatar-lg); height: var(--forum-avatar-lg); font-size: 15px; }
.forum-avatar.is-v0 { background: color-mix(in oklch, var(--forum-primary) 14%, var(--forum-card)); color: var(--forum-primary); }
.forum-avatar.is-v1 { background: color-mix(in oklch, var(--forum-info) 16%, var(--forum-card)); color: var(--forum-info); }
.forum-avatar.is-v2 { background: color-mix(in oklch, var(--forum-success) 16%, var(--forum-card)); color: var(--forum-success); }
.forum-avatar.is-v3 { background: color-mix(in oklch, var(--forum-warning) 18%, var(--forum-card)); color: var(--forum-warning); }
.forum-avatar.is-v4 { background: var(--forum-muted); color: var(--forum-muted-foreground); }

.forum-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px var(--forum-space-sm);
  border-radius: 999px;
  font-size: var(--forum-type-label-size);
  font-weight: 500;
  line-height: 1.7;
  white-space: nowrap;
}
.forum-chip.is-neutral { background: var(--forum-muted); color: var(--forum-muted-foreground); }
.forum-chip.is-primary { background: color-mix(in oklch, var(--forum-primary) 12%, transparent); color: var(--forum-primary); }
.forum-chip.is-success { background: color-mix(in oklch, var(--forum-success) 15%, transparent); color: var(--forum-success); }
.forum-chip.is-warning { background: color-mix(in oklch, var(--forum-warning) 18%, transparent); color: var(--forum-warning); }
.forum-chip.is-info { background: color-mix(in oklch, var(--forum-info) 14%, transparent); color: var(--forum-info); }
.forum-chip.is-danger { background: color-mix(in oklch, var(--forum-destructive) 14%, transparent); color: var(--forum-destructive); }

.forum-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px var(--forum-space-sm);
  border-radius: var(--forum-radius-sm);
  background: var(--forum-muted);
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-label-size);
  line-height: 1.5;
}
.forum-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-label-size);
  font-variant-numeric: tabular-nums;
}
`
