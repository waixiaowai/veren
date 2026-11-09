# @veren/notebook

One private, durable card box per **agent person** — the Zettelkasten contract on
the notebook domain:
cards are atomic, the title is the card's link address, bodies carry `[[title]]`
links, and the derived `links` cache answers the backlink/hub queries — the box
talking back. A person is the durable identity layer from
`@veren/agent-person`; a profession (an agent preset) only says what that person
can do. The same record set is served to people through the `notebook` Remote
namespace and to models through exported tool builders that a mounter registers.

## When to use it

Use this package when a deployment runs sessions as agent persons and each person
should keep a private card box that follows the person — not the workspace, not
the profession — link the cards into a knowledge network, and a person should be
able to open the same box in the Web GUI. Do not use it for shared notes, team
notes, notes attached to a project, a task list, or a full-text search engine.
This package does not register the page-scoped application face; it can register
its optional global consult/write face (`globalTools.enabled`, on by default).
If models should reach the box through `/apps/notebook` page sessions, install
**`@veren/notebook-app`** (or mount the exported builders from your own host
code).

## Breaking change in 4.0.0-rc.4 (with @veren/agent-person 0.2.0)

Ownership changed from "person first, preset fallback" to **the person only, with
no fallback**. Before this release the box could fall back to the session's pinned
profession (a preset); that fallback is gone. This is the whole change in one
place:

- **One writable owner: `person:<personId>`.** It is resolved through
  agent-person's `ownerOf(sessionId)`. There is no second writable namespace and
  no default owner.
- **No person, no notebook.** A session with no bound person — or a deployment
  that does not compose agent-person at all — is refused with
  `notebook/no_person`, whose message tells the caller to bind a person to the
  session and retry. The tool face never quietly files data under a profession.
- **Existing data is kept read-only.** Rows written under `preset:<presetId>` or a
  bare preset id stay readable: nothing is deleted, nothing is migrated, nothing
  is auto-claimed. A write into such a box is refused with
  `notebook/legacy-owner-read-only`.
- **A legacy box can be claimed to a person.** `claimOwner({ from, personId })`
  moves every card, every derived link row and every ledger row to
  `person:<id>` in one storage write. A title collision refuses the whole move
  with `notebook/claim-target-conflict` (nothing is dropped); claiming a box that
  is already person-owned is refused with `notebook/legacy-owner-read-only`; an
  unknown target person is refused with `notebook/claim-target-conflict`.
- **Storage stays put.** The domain is still version 1 with zero migration. The
  owner list now returns one box per known person plus every remembered legacy
  box, with the person boxes first.
- **Both faces follow.** The application pages no longer derive an owner from the
  session header's preset: an unbound page session states "owner unknown" with
  the binding pointer and reads no box. The Web panel's owner selector lists
  person boxes plus legacy boxes and offers a claim control only while a legacy
  box is selected.

Earlier breaking changes, kept for readers upgrading from further back: **0.2.0**
retired the global `notebook_*` tools (the five tools then lived only in notebook
page sessions as `notebook__*`); **3.0.0** brought the global face back behind
`globalTools.enabled` (on by default) as five consult/write tools —
`notebook__list_notes`, `notebook__find_cards`, `notebook__read_note`,
`notebook__write_note`, `notebook__capture_note` — mounted into every session and
shadowed by same-name page-scope registrations. `rewrite_note`, `delete_note`,
`promote_note` and `archive_note` remain page-only (deletion and the transitions
that rewrite or remove cards are the L2 contract).

## Three lifecycle types (Ahrens, since 4.0.0)

Every card carries a `kind`; three states, one state machine:

- **Fleeting** — the intake. `capture_note` lands it fast (title optional, links may dangle); it is invisible to the link graph (never a `[[…]]` target, absent from hubs/backlinks/riddles). The 2-day freshness window (`FLEETING_DAYS`) only floats it to the top of the intake queue and **never deletes anything** — exactly two endings: `promote_note` distills it into a permanent card, or `delete_note` throws the residue away.
- **Permanent** — the compounded product, the graph's only citizen that never retires. Written directly by `write_note` (the write-time discipline), or distilled from a fleeting card via `promote_note`. Every pre-kind v1 row lands here (schema default, zero migration).
- **Project** — work in progress; `anchor` carries a task-workbench taskId (a weak anchor, format-validated only). Closure goes through `archive_note`: `distilledInto` must name the permanent cards that absorbed the insights (distill-back is mandatory), and only then is the card deleted.

Title uniqueness narrows to "unique among link-target (non-fleeting) cards" — fleeting cards are not addresses, so duplicates are unambiguous. Every transition, and every riddle a new direct link closes, appends to the `ledger`; `box_stats` reads out kind mix, density, intake depth, and the 7-day rates — whether the flywheel turns is decided by numbers.

## Ownership and isolation

A card is owned by the person its session is bound to, always as
`person:<personId>`. The tool builders have no owner parameter: `src/tools.ts`
resolves the owner from the live Agent on every call — `callerOf(ctx, agent)`
reads `ctx.get(AGENT_PERSON_SERVICE)`, calls `persons.ownerOf(sessionId)`, and
requires the returned ref to carry the `person:` prefix. A missing service and an
unbound session both fold into `notebook/no_person`; there is no fallback branch.

The storage key is composed as `encodeURIComponent(owner) + "/" + cardId`, so a
caller that passes another person's card id composes a key under its own owner
and reaches no row. The Web page does let a person choose whose box to read; that
is the point of the page, not a tool capability.

A profession names a capability, not an identity: data filed under a profession
outlives its author and leaks across everyone running that preset — which is
exactly why the fallback was retired. A card is not attached to a workspace
either: the same person keeps one box in every workspace and in every session.

`agent-person` is deliberately **not** injected by this host. The domain's Remote
reads take an explicit owner and stay usable in a headless deployment without an
identity layer; the tool face resolves the caller's person at call time and
refuses when the deployment has none, which is the earliest point the answer is
needed. The host's own inject list therefore remains `storageDomain`,
`agentPresets`, `tools`.

## Legacy profession boxes and claiming

Two legacy spellings stay readable and are never written again:
`preset:<presetId>` and a bare preset id (the pre-person contract stored both).
`src/owner.ts` owns the whole namespace contract:

- `PERSON_OWNER_PREFIX` (`person:`) is the only writable namespace;
  `PRESET_OWNER_PREFIX` (`preset:`) is the retired historical spelling.
- `isPersonOwner()`, `isLegacyOwner()` (every non-person spelling is legacy),
  `ownerIdentity()` and `ownerLabel()` classify and label owners.
- `ownersOf(table, declaredPresets, persons)` returns the page's owner list: one
  `OwnerView` per known person (`kind: 'person'`, `name`, `declared: true`,
  `noteCount`, `lastActiveAt`), then one per remembered legacy box
  (`kind: 'legacy'`, `declared` = the preset registry still declares that
  profession). Person boxes come first, so a person who has written nothing yet
  still sees their own empty box; legacy boxes are derived from the data itself
  and never invented.

`src/notes.ts` splits reading from writing: `requireOwner()` accepts both
spellings (an upgrading deployment keeps every card), while
`requireWritableOwner()` accepts only `person:` and refuses a legacy box with
`notebook/legacy-owner-read-only`, naming the remedy (claim the box to a person).

`src/claims.ts` provides the one sanctioned transfer: `claimLegacyBox(tables,
from, to)` moves the box's notes, derived link rows and ledger rows to the target
person inside the caller's single storage write. A refused claim leaves the
legacy box exactly as it was, and nothing is automatic — a human names the target
person, because only a human knows who wrote those cards. A person-owned box
whose person has left the roster stays listed with `declared: false`; the cards
are still that person's and never vanish.

## Cards, titles, and links

- **The title is the link address.** Titles are unique inside one person's box
  (`notebook/title-conflict` on a clash) and every `[[title]]` occurrence in a
  body must resolve to an existing card of the same owner when the card is
  written (`notebook/link-unresolved` with the closest existing titles
  otherwise). A dangling link is never stored.
- **Renaming follows.** A rename rewrites every referring body and retargets
  the cache rows, so `[[old title]]` never dangles; the referrers' update
  times move with the rewrite.
- **Deleting is guarded.** `delete_note` is refused with
  `notebook/card-referenced` (naming the referrers) while any card still links
  to the target.
- **Escapes and code.** `[[1,2],[3,4]]` stays literal (the inner span carries
  brackets); a literal double bracket is written `\[[like this]]`.
- **Backlinks are derived, never stored as truth.** The `links` table is a
  disposable cache maintained by every write; the property test in
  `tests/cards.spec.ts` holds it equal to a fresh body scan across random
  op histories.

## Tool builders

The package exports one builder per operation — twelve builders in all. Each
returns a `defineTool` product scoped to its caller at execution time; nothing
registers here. A mounter defines the products into an app catalog and mounts
them into page sessions, where the registry composes the external
`notebook__<local>` names. Every tool acts on the calling person's box; none of
them takes an owner parameter.

| Builder | Tool (local) | Purpose |
| --- | --- | --- |
| `buildNotebookListDefinition` | `list_notes` | List the calling person's cards, newest update first. |
| `buildNotebookFindDefinition` | `find_cards` | Find cards by a title fragment (exact contains, 20-row cap) — a pre-write duplicate check and an address lookup are the same cheap query. |
| `buildNotebookReadDefinition` | `read_note` | Read one card's whole body. |
| `buildNotebookWriteDefinition` | `write_note` | Write a card (unique title required; `[[title]]` links must resolve). |
| `buildNotebookRewriteDefinition` | `rewrite_note` | Replace the title, the body, or both; a rename retargets inbound links. |
| `buildNotebookDeleteDefinition` | `delete_note` | Delete one card permanently; refused while referenced. |
| `buildNotebookBacklinksDefinition` | `list_backlinks` | The cards that link to one card. |
| `buildNotebookHubsDefinition` | `list_hubs` | The box's entry points, ranked by inbound links. |
| `buildNotebookCaptureDefinition` | `capture_note` | Capture a fleeting card (the intake): title optional (minted from the first line), `[[links]]` may dangle, off the link graph. |
| `buildNotebookPromoteDefinition` | `promote_note` | Distill a fleeting card into a permanent one: the full write-time discipline applies here (one idea, all links resolved), the card joins the graph. |
| `buildNotebookArchiveDefinition` | `archive_note` | Archive a project card: `distilledInto` must name the permanent cards that absorbed the value (distill-back evidence), then the card is deleted. |
| `buildNotebookStatsDefinition` | `box_stats` | The box's breathing readout: kind mix, link density, the intake queue, 7-day lifecycle rates. |

`rewrite_note` accepts an optional `expectedUpdatedAt`. When supplied and the
card has moved on, the tool refuses with `notebook/conflict` instead of
overwriting a newer edit.

## The notebook application: the only application registration face

The application face (the `notebook` app with `/apps/notebook/...` pages and
the `notebook__*` page tools) lives in the separate **`@veren/notebook-app`**
package (G2 package split), and it is the only face that registers an
application (catalog entries and pages). This host declares no
application-framework inject at all (G2): it activates
even in headless deployments where the framework is absent, and
`tests/app.spec.ts` locks that contract (activation with no `apps` service
present, no registration into the application catalog, and no inject/wait
warning; its tools-registry assertion runs with the optional global face
switched off, because that face does register into `ctx.tools` when enabled).
Installing `@veren/notebook-app` is what turns the notebook into an app; that
package hard-injects the framework and the `notebook` service.

| Page | URL | Page tools |
| --- | --- | --- |
| Card list (entry) | `/apps/notebook/list` | `notebook__list_notes` (with the `kind` filter), `notebook__find_cards`, `notebook__write_note`, `notebook__capture_note`, `notebook__list_hubs`, `notebook__box_stats` |
| Card detail | `/apps/notebook/note/:noteId` | `notebook__read_note`, `notebook__rewrite_note`, `notebook__delete_note`, `notebook__list_backlinks`, `notebook__promote_note`, `notebook__archive_note` |

Registration is single-entry: `notebook-app`'s `src/app.ts` calls
`ctx.apps.register`, `ctx.apps.tools(id).define`, and
`ctx.apps.pages(id).register` only; the page registrar mirrors into the page
registry internally, so the app is never visible in the catalog without also
being resolvable by URL. Registration runs inside one `ctx.effect` whose body
rolls finished steps back in reverse when a later one fails (no half-wiring),
and the whole layer tears down in reverse order when the plugin unloads.

## Storage

The plugin opens one storage domain named `notebook` (version 1, unchanged from
2.x — a 2.x medium opens natively, no migration runs) with the `notes` table,
the derived `links` cache table, and a `linksSyncedAt` global marker that
triggers the one-time links rebuild from bodies on the first 3.0.0 open. With
the JSON backend the file is `$DSH_HOME/storages/notebook.json`; with SQLite it
is the same domain in the profile database. Cards survive a Harness restart, a
browser refresh, and deleting a project directory.

If the domain cannot open, the service records the failure and every operation
reports `notebook/storage-unavailable`; the rest of the Harness keeps running.

## Known boundaries

- **No person is bound.** Every tool call is refused with `notebook/no_person`
  and the "bind a person to this session, then retry" pointer; page sessions
  state "owner unknown" and read no box. There is no preset-derived owner to
  fall back to.
- **A legacy profession box after the move.** It stays readable but read-only:
  writes are refused with `notebook/legacy-owner-read-only`, and claiming it to
  a person is the way back to writable. If the target person already holds a
  card with the same title, the claim is refused whole with
  `notebook/claim-target-conflict` and names the colliding titles.
- **A person leaves the roster.** Their cards are kept, not dropped. The Web page
  lists the owner as "no longer on the roster; notes retained", and a person can
  still read or delete those cards. A person id that appears again sees the same
  notebook.
- **A note is too long.** Title limit: 200 characters. Body limit: 100,000
  characters. The Host refuses with `notebook/body-too-long` and names the actual
  length; the page shows a live counter.
- **A blank note.** A title is required. A body may be empty. Whitespace-only
  titles are refused with `notebook/title-required`.
- **Both sides edit at once.** The page sends `expectedUpdatedAt`; a stale save is
  refused with `notebook/conflict` and the page keeps the draft. Tools use the
  same optional guard; without it, the last write wins.
- **A link points nowhere.** The write is refused with `notebook/link-unresolved`
  and the closest existing titles; write the target card first, or escape a
  literal with `\[[`.
- **A title collides.** Titles are addresses: the write is refused with
  `notebook/title-conflict` naming the card that holds the title.
- **Deleting a referenced card.** Refused with `notebook/card-referenced`
  naming the referrers; remove those links first.
- **Storage cannot open.** Reads and writes fail with a stable code; the page
  shows the failure and a retry button.

## Development

```sh
pnpm --dir plugins/notebook typecheck
pnpm --dir plugins/notebook test
pnpm --dir plugins/notebook build
```

The package is built outside the Harness workspace: `scripts/build.mjs`
transpiles each source file with the checkout's TypeScript, and type checking
runs against the checkout's sources through `tsconfig.paths.json`.

## Verification

The pinned behaviours live in the package's specs under `tests/`: the card and
link rules, the lifecycle state machine, the ownership contract
(`owner-contract.spec.ts`), the ownership composition with agent-person
(`ownership-composition.spec.ts`), and the framework-absent activation face
(`app.spec.ts`). The application-layer acceptance face lives in
`plugins/notebook-app/tests/`.
