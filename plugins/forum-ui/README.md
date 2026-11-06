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
| `composite.tsx` | components/composite.md | `MainShell`, `TopicList`, `TopicCard`, `PageState`, `ConfirmDialog` |
| `business.tsx` | components/business.md | `ReplySection` (accepted answer pinned above the list) |
| `console.tsx` | components/business.md §3.3 | `ConsoleDataPage` — the console table parameterised by resource, columns and permissions |
| `inbox.tsx` | components/business.md §2 | `InboxSection` — messages, unread count and mark-all-read |
| `aside.tsx` | components/composite.md §2 | `HomeAside`, `WidgetCard` — the home rail (trending, members, about) |
| `time.ts` | ui.md §6 | Relative time for lists, absolute time for hover |
| `live-map.ts` | components/pages.md | Pure projections from API rows to component shapes, plus the failure sentence |
| `pages.tsx` | components/pages.md | `FeedPage`, `TopicPage`, `InboxPage`, `ConsolePage` — thin wrappers, no requests |
| `styles.ts` | ui.md §1.1, §9 | The stylesheet, tokens first; `styles-shell/base/feed/detail.ts` hold its four sections |
| `locales.ts` | ui.md §6 | A typed bilingual dictionary, so a missing translation is a compile error |

## The Rules It Respects

- **No literal colours.** A test asserts the component rules reference `var(--forum-*)` and contain no hex or `oklch()` value.
- **Reduced motion collapses every animation** to a direct switch, and the spinner stops.
- **Focus rings are never removed** — `outline: none` without a replacement is a test failure, not a review note.
- **An empty state says what the area is for and what to do next**, because the design rules out a bare "no data".
- **The accepted answer is lifted above the list**, because a reader who has to scroll to find the answer has not been answered.
- **Every layer is data-in, callbacks-out.** No component fetches; the pages own no request.

## Development

```bash
pnpm --filter @veren/forum-ui test
pnpm --filter @veren/forum-ui typecheck
pnpm --filter @veren/forum-ui build
```

Source files carry bilingual (Chinese/English) JSDoc.
