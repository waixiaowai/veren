/**
 * The reading section of the forum stylesheet: topic detail, replies and the inbox.
 *
 * The detail page is a reading page, not a list page: one measure, a byline that
 * answers "who wrote this", prose at 16/1.85, and a thread whose connector lines make
 * the reply depth legible without indenting everything into a staircase.
 *
 * 论坛样式表的阅读一节：话题详情、回复与收件箱。
 *
 * 详情页是阅读页而不是列表页：一个阅读度量、一条回答「谁写的」的作者行、16/1.85 的正文，以及用连接线让回复层级可见、而不是
 * 把所有内容缩进成楼梯的回复树。
 *
 * @module @veren/forum-ui/client/styles-detail
 */

/** The detail, reply and inbox rules. 详情、回复与收件箱的规则。 */
export const DETAIL_CSS = `
/* ── Topic detail ─────────────────────────────────────────────────────────── */
.forum-detail { margin-bottom: var(--forum-space-xl); }
.forum-detail-chips { display: flex; flex-wrap: wrap; gap: var(--forum-space-xs); margin-bottom: var(--forum-space-sm); }
.forum-detail-title {
  margin: 0 0 var(--forum-space-lg);
  color: var(--forum-foreground);
  font-size: var(--forum-type-detail-title-size);
  font-weight: var(--forum-type-detail-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.forum-detail-byline {
  display: flex;
  align-items: center;
  gap: var(--forum-space-md);
  padding-bottom: var(--forum-space-lg);
  border-bottom: 1px solid var(--forum-border);
  margin-bottom: var(--forum-space-lg);
}
.forum-detail-author { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.forum-detail-author-name { color: var(--forum-foreground); font-size: var(--forum-type-body-size); font-weight: 600; }
.forum-member-card { display: flex; align-items: center; gap: var(--forum-space-md); padding: var(--forum-space-lg); background: var(--forum-card); border: 1px solid var(--forum-border); border-radius: var(--forum-radius-lg); }
.forum-member-link { margin: 0; padding: 0; border: 0; background: none; font: inherit; cursor: pointer; transition: color var(--forum-motion-fast); }
.forum-member-link:hover { color: var(--forum-primary); }
.forum-member-link:focus-visible { outline: 2px solid var(--forum-ring); outline-offset: 2px; border-radius: var(--forum-radius-sm); }
button.forum-inbox-title { text-align: left; }
button.forum-inbox-title[disabled] { color: var(--forum-muted-foreground); cursor: not-allowed; }
.forum-detail-meta { color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); font-variant-numeric: tabular-nums; }
.forum-detail-stats { display: flex; align-items: center; gap: var(--forum-space-lg); margin-left: auto; }
.forum-detail-tags { display: flex; flex-wrap: wrap; gap: var(--forum-space-xs); margin-bottom: var(--forum-space-md); }
.forum-prose {
  max-width: var(--forum-content-prose);
  color: var(--forum-foreground);
  font-size: var(--forum-type-body-large-size);
  line-height: 1.85;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.forum-detail-actions { display: flex; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); }
.forum-topic-actions { display: flex; gap: var(--forum-space-sm); margin-top: var(--forum-space-lg); padding-bottom: var(--forum-space-lg); border-bottom: 1px solid var(--forum-border); }
.forum-detail-skeleton { display: flex; flex-direction: column; gap: var(--forum-space-lg); padding-top: var(--forum-space-sm); }

/* ── Reply thread (components/business.md §3.2) ───────────────────────────── */
.forum-reply-head { display: flex; align-items: center; justify-content: space-between; gap: var(--forum-space-md); margin-bottom: var(--forum-space-lg); }
.forum-reply-title { display: flex; align-items: center; gap: var(--forum-space-sm); margin: 0; color: var(--forum-foreground); font-size: var(--forum-type-section-title-size); font-weight: var(--forum-type-section-title-weight); }
.forum-reply-title svg { color: var(--forum-muted-foreground); }
.forum-reply-count {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--forum-muted);
  color: var(--forum-muted-foreground);
  font-size: var(--forum-type-label-size);
  font-weight: 500;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.forum-replies { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--forum-space-lg); }
.forum-reply { display: flex; align-items: flex-start; gap: var(--forum-space-sm); }
.forum-reply-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; padding-bottom: var(--forum-space-md); border-bottom: 1px solid var(--forum-border); }
.forum-reply-meta { display: flex; align-items: baseline; gap: var(--forum-space-sm); }
.forum-reply-author { color: var(--forum-foreground); font-size: var(--forum-type-caption-size); font-weight: 600; }
.forum-reply-time { color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); font-variant-numeric: tabular-nums; }
.forum-reply-body { margin: 2px 0 var(--forum-space-sm); line-height: 1.75; overflow-wrap: anywhere; white-space: pre-wrap; }
/* 每往下一层就多缩进一档（16px），并用一条连接线表达从属；楼有多深，缩进就有几档。 */
/* Each level steps in one step further (16px), with a connector line carrying the
   subordination; however deep the thread goes, the indent steps with it. */
.forum-reply-children {
  list-style: none;
  margin: var(--forum-space-sm) 0 0;
  padding: var(--forum-space-md) 0 0 var(--forum-space-lg);
  border-left: 2px solid var(--forum-border);
  display: flex;
  flex-direction: column;
  gap: var(--forum-space-md);
}
.forum-reply-children .forum-reply-main { border-bottom: 0; padding-bottom: 0; }
.forum-reply-tools { display: flex; align-items: center; flex-wrap: wrap; gap: var(--forum-space-sm); margin: var(--forum-space-xs) 0 var(--forum-space-sm); }
.forum-reply-tool {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--forum-muted-foreground);
  font: inherit;
  font-size: var(--forum-type-label-size);
  cursor: pointer;
}
.forum-reply-tool:hover { color: var(--forum-foreground); }
.forum-reply-tool[disabled] { opacity: 0.55; cursor: not-allowed; }
.forum-reply-limit { color: var(--forum-muted-foreground); font-size: var(--forum-type-label-size); }
.forum-reply-composer {
  margin: var(--forum-space-sm) 0 var(--forum-space-sm);
  padding: var(--forum-space-sm);
  border: 1px solid var(--forum-border);
  border-radius: var(--forum-radius-md);
  background: var(--forum-card);
}
.forum-reply-composer .forum-field { margin-bottom: var(--forum-space-sm); }
.forum-reply-blocked { margin: 0; color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); }
.forum-reply-form { margin-top: var(--forum-space-lg); padding-top: var(--forum-space-lg); border-top: 1px solid var(--forum-border); }
.forum-reply-actions { display: flex; justify-content: flex-end; gap: var(--forum-space-sm); }
.forum-accepted {
  margin-bottom: var(--forum-space-lg);
  padding: var(--forum-space-md) var(--forum-space-lg);
  border-left: 3px solid var(--forum-success);
  border-radius: var(--forum-radius-md);
  background: color-mix(in oklch, var(--forum-success) 7%, var(--forum-card));
}
.forum-accepted-author { margin: var(--forum-space-xs) 0; font-weight: 600; }
.forum-accepted-body { margin: 0; line-height: 1.75; }

/* ── Inbox ────────────────────────────────────────────────────────────────── */
.forum-inbox-head { display: flex; align-items: center; justify-content: space-between; gap: var(--forum-space-lg); margin-bottom: var(--forum-space-md); }
.forum-inbox-count { display: inline-flex; align-items: center; gap: var(--forum-space-xs); color: var(--forum-muted-foreground); font-size: var(--forum-type-caption-size); font-variant-numeric: tabular-nums; }
.forum-inbox-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--forum-border); }
.forum-inbox-dot.is-on { background: var(--forum-primary); }
.forum-inbox { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.forum-inbox-item {
  display: flex;
  align-items: center;
  gap: var(--forum-space-md);
  padding: var(--forum-space-md) 0;
  border-bottom: 1px solid var(--forum-border);
}
.forum-inbox-item:last-child { border-bottom: 0; }
.forum-inbox-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--forum-radius-md);
  background: var(--forum-muted);
  color: var(--forum-muted-foreground);
}
.forum-inbox-item.is-unread .forum-inbox-icon { background: color-mix(in oklch, var(--forum-primary) 12%, transparent); color: var(--forum-primary); }
.forum-inbox-title { flex: 1; min-width: 0; overflow: hidden; color: var(--forum-foreground); font-size: var(--forum-type-caption-size); text-overflow: ellipsis; white-space: nowrap; }
.forum-inbox-item.is-unread .forum-inbox-title { font-weight: 600; }
`
