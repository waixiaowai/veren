# @veren/forum-ui

The forum as a person uses it: tokens, components and pages, layered the way the design layers them.

## When To Use It

Install this package when the forum must be usable in the Web GUI — the sidebar entry and the site page. It is a presentation package: it reads through the callbacks the client entry hands it and never talks to the database.

Skip it for headless, ACP or SDK profiles, where `@veren/forum` already serves every operation over HTTP and the Remote namespace.

## The Layers

| File | Design chapter | Contents |
| --- | --- | --- |
| `tokens.ts` | ui.md §1, §2 | Light and dark colour sets, seven spacing tiers, type scale, three motion tiers, radius, breakpoints, and the `:root` block that emits them |
| `basic.tsx` | components/basic.md | `Button`, `Field`, `Spinner`, `Card`, `EmptyState`, `ToastStack`, `useToasts` |
| `display.tsx` | components/basic.md §2 | `Avatar`, `Chip`, `Tag`, `Stat`, `Skeleton` — the marks that make a list read as a community |
| `icons.tsx` | ui.md §7 | The line-icon family (reply, eye, like, pin, fire, users, mail, …) as inline SVG |
| `toolbar.tsx` | components/composite.md | `FeedTabs`, `CategoryChips` — sort and board filters |
| `api-actions.ts` | api.md §publish/engage/search | `publishTopic`, `reactTopic`, `fetchLikedIds`, `searchTopics` — the write-and-act seam |
| `composite.tsx` | components/composite.md | `MainShell`, `TopicList`, `PageState`, `ConfirmDialog` |
| `topic-card.tsx` | components/composite.md | `TopicCard` — the community card, with its head and its byline |
| `aside.tsx` | components/composite.md §2 | `HomeAside`, `WidgetCard` — the home rail (trending, members, about) |
| `business.tsx` | components/business.md | `ReplySection` (accepted answer pinned above the list), `InboxSection` — messages, unread count and mark-all-read |
| `reply-tree.ts` | components/business.md §3.2 | The thread as data: the recursive projection, the comment count, the depth cap and the request body — pure, so a node-environment test can call it |
| `reply-thread.tsx` | components/business.md §3.2 | `ReplyTree` — the recursive comment tree, foldable at every level |
| `reply-controls.tsx` | components/business.md §3.2 | The two composers and a comment's own buttons: reply, fold, accept |
| `console.tsx` | components/business.md §3.3 | `ConsoleDataPage` — the console table parameterised by resource, columns and permissions |
| `time.ts` | ui.md §6 | Relative time for lists, absolute time for hover |
| `api.ts` | components/pages.md | The site's plain JSON API: envelope reading, the feed, the boards and the inbox |
| `api-topic.ts` | components/pages.md | One topic and the whole thread under it |
| `feed-load.ts` | components/pages.md | One page of the feed |
| `feed-state.ts` | components/pages.md | The feed's rows, its cursor and the filter that narrows it |
| `live.ts` | components/pages.md | The live feed hook and its actions: reply, mark all read, open a topic, open the inbox |
| `live-map.ts` | components/pages.md | Pure projections from API rows to component shapes, plus the failure sentence |
| `panel-types.ts` | components/pages.md | The panel's data contracts: one screen, the hook's answers, the registration's face |
| `pages.tsx` | components/pages.md | `FeedPage`, `TopicPage`, `InboxPage`, `ConsolePage` — thin wrappers, no requests |
| `page-feed.tsx` | components/pages.md | The feed page's parts: heading, toolbar, list and empty state |
| `page-topic.tsx` | components/pages.md | The topic page's parts: the body, the marks and the byline |
| `styles.ts` | ui.md §1.1, §9 | The stylesheet, tokens first; `styles-shell/base/feed/marks/detail.ts` hold its sections, and the focus rings have a layer of their own |
| `locales.ts` | ui.md §6 | A typed bilingual dictionary, so a missing translation is a compile error |

## The Reply Tree

A comment can be answered, and its answer can be answered again. The tree is therefore recursive rather than two levels deep: `reply-tree.ts` holds the projection and the rules, `reply-thread.tsx` renders the levels, and `reply-controls.tsx` holds what a reader can do with a comment.

- **Every comment offers a reply.** The action opens a composer under that comment, which posts `{ targetKind: 'comment', targetId: <that comment's id>, postId: <topic id>, content }`. The top-level composer keeps posting to the topic itself. The server derives the level from the parent it is given, so the client never states a depth of its own.
- **The forum's own cap wins.** The client disables the reply action at the tenth level and says so on screen; the server is authoritative, and its refusal message is what the reader sees.
- **A deep thread stays readable.** Each level steps in 16px with a connector line on the left, and a branch the reader folds away keeps its place in the tree.
- **The accepted answer stays lifted above the list**, unchanged.

## The Rules It Respects

- **No literal colours.** A test asserts the component rules reference `var(--forum-*)` and contain no hex or `oklch()` value.
- **Reduced motion collapses every animation** to a direct switch, and the spinner stops.
- **Focus rings are never removed** — `outline: none` without a replacement is a test failure, not a review note. They live in one layer, so a control that forgot its ring is noticed in one place.
- **An empty state says what the area is for and what to do next**, because the design rules out a bare "no data".
- **The accepted answer is lifted above the list**, because a reader who has to scroll to find the answer has not been answered.
- **A refused reply keeps the words the reader typed**, because a write that failed has to say so.
- **Every layer is data-in, callbacks-out.** No component fetches; the pages own no request.
- **One frame, one gutter, one column width.** List and prose pages share the frame and solve the main column from the same grid, so switching pages never resizes or shifts the page.
- **The panel owns the only scrollbar.** The host clips the centre column; the panel fills it and scrolls, with a stable scrollbar gutter so a short page and a long page keep the same width.

## Development

```bash
pnpm --filter @veren/forum-ui test
pnpm --filter @veren/forum-ui typecheck
pnpm --filter @veren/forum-ui build
```

Source files carry bilingual (Chinese/English) JSDoc.
