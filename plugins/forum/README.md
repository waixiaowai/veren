# @veren/forum

The root host package of the forum: it assembles the sixteen domain packages into one running site and owns nothing else.

## When To Use It

Install this package (through `@veren/forum-bundle`) when a DSH deployment needs the whole community site: accounts and sessions, publishing, discussion and acceptance, governance, growth, engagement, notifications, search, media, the operator console, and the first-run installer.

Depend on the individual `@veren/forum-*` packages instead when you need one capability in isolation — every rule lives in exactly one of them, and each can be tested without a database, a Cordis context or a clock.

## What It Contains

| Module | Contents |
| --- | --- |
| `config.ts` | The plugin schema: database dialect and credentials, upload driver, install-token file, HTTP and Remote switches |
| `database.ts` | `openDatabase` / `dataSourceOptionsOf` — one `DataSource` carrying both the forum's tables and `@veren/auth-core`'s |
| `service.ts` | `ForumService` — the lifecycle owner; opens the database, exposes the configuration service and the principal seam |
| `index.ts` | The plugin entry (`name`, `Config`, `apply`) the Loader calls |
| `meta.ts` | The registered name and the single hard inject (`verenOrm`) |

## The Packages It Assembles

| Package | Design chapter |
| --- | --- |
| `@veren/forum-domain` | Glossary, error codes, state machines, entity shapes |
| `@veren/forum-store` | Every table as an ORM entity |
| `@veren/forum-config` | Typed configuration, validated writes, public face |
| `@veren/forum-access` | Roles, permission codes, the one judgement |
| `@veren/forum-account` | auth-core adapter, write eligibility |
| `@veren/forum-trust` | Admission gate, reports, mutes, audit |
| `@veren/forum-publish` | Topics, articles, review, pins |
| `@veren/forum-discuss` | Comments, acceptance, votes |
| `@veren/forum-growth` | Tasks, points, experience, levels, badges |
| `@veren/forum-engage` | Likes, favorites, follows, check-ins |
| `@veren/forum-notify` | Messages, mail, throttle, failure isolation |
| `@veren/forum-discover` | Search index, rebuild, sitemap, nav |
| `@veren/forum-media` | Uploads, attachments, billed downloads |
| `@veren/forum-console` | Overview, list protocol, audit trail |
| `@veren/forum-bootstrap` | Install gate, one-time token, seeds |
| `@veren/forum-http` | Envelope, request pipeline, page shapes |

## Design Rules It Respects

- **One database.** The forum's tables and auth-core's tables share a `DataSource`, so a member's session and their content live in the same transaction scope.
- **Configuration has one owner.** Runtime-editable settings live in `@veren/forum-config` and are edited from the console; only deployment facts (database, upload path, token file) live in this package's schema.
- **The constructor takes its dependencies.** Only `verenOrm` is injected; nothing is probed at runtime.
- **The topic detail returns the whole reply tree.** `GET /api/topic/:id` answers with every comment of the thread, nested — each node carries its depth (`1` to `10`) and its direct children — not a flat list of top-level comments.

## Development

```bash
pnpm --filter @veren/forum test
pnpm --filter @veren/forum typecheck
pnpm --filter @veren/forum build
```

Source files carry bilingual (Chinese/English) JSDoc.
