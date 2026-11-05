# @veren/forum-app

The forum as a first-class application: the design's pages, registered into this host's application framework.

## When To Use It

Install this package when the forum's pages should be openable as page sessions — the feed, topic detail, search, the member's inbox, and the operator console.

Do **not** use it for the rules. It owns no business logic: every read forwards to `@veren/forum`, and every page renders what that service answers.

## What It Contains

| Module | Contents |
| --- | --- |
| `catalog.ts` | `FORUM_PAGES` — the page catalogue with its design-chapter traceability — and the application definition |
| `pages.ts` | `BROWSE_PAGES`, `MEMBER_PAGES`, `ALL_PAGES`, `UNREGISTERED_EXPLICITLY` |
| `pages-browse.tsx` | Home, topic list, topic detail, articles, search |
| `pages-member.tsx` | Inbox, favorites, and the console pages |
| `runtime.ts` | The service slot a page body reads, plus the first-screen delivery |
| `index.ts` | The registration effect the Loader runs |

## How A Page Works

A page body renders **once, synchronously**; its element tree is serialized into the Markdown the model reads. Because a body cannot await, anything needing a database round trip starts a **first-screen read** in an effect and delivers the facts as a follow-up message. A failed read is delivered as text with its reason — an empty page with an honest explanation is more useful than a broken session.

## The Rules It Respects

- **Every URL is derived from the catalogue.** A hand-written `url` that drifts from the catalogue is a page that 404s with no compile error, so the metadata is computed.
- **Promise equals mount.** The application's `instructions` names capabilities; every one of them is a page that really registers.
- **Two pages are deliberately not registered** (`compose`, `tasks`) and the reason is stated in `pages.ts` rather than left to be rediscovered — a placeholder page is a dead end in the session list.
- **The caller comes from the session, never a parameter.** A page URL may name a target; it can never name an owner.

## Development

```bash
pnpm --filter @veren/forum-app test
pnpm --filter @veren/forum-app typecheck
pnpm --filter @veren/forum-app build
```

Source files carry bilingual (Chinese/English) JSDoc.
