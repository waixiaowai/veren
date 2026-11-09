# @veren/notebook-app

The notebook **application layer** (G2 package split) and the notebook's
**single registration face**: registers the notebook as a first-class
application — a card list entry page plus a card detail page under
`/apps/notebook/...` — with app-scoped `notebook__*` page tools that act through
the `@veren/notebook` service's public tools port.

## What it registers

- **App** `notebook` (tool prefix `notebook`), entry page `list`.
- **Pages**
  - `list` — `/apps/notebook/list` (entry): the calling person's cards plus the
    box's hubs, intake queue, waiting list and riddles on open; tools
    `notebook__list_notes` / `notebook__find_cards` / `notebook__write_note` /
    `notebook__capture_note` / `notebook__list_hubs` / `notebook__box_stats`.
  - `note` — `/apps/notebook/note/:noteId`: one card's title/body/timestamps plus
    its outgoing and incoming links; tools `notebook__read_note` /
    `notebook__rewrite_note` / `notebook__delete_note` /
    `notebook__list_backlinks` / `notebook__promote_note` /
    `notebook__archive_note`.
  - Both pages also mount the page-scoped task face (`task_take`,
    `task_complete`, `task_fail`) so a task delivered to a notebook page can be
    closed there.
- **App-scoped tools** — all twelve `@veren/notebook` builders (the one
  model-facing implementation, prepared under full names `notebook__<local>` at
  registration and bound into the pages' module slot via `bindNotebookServices`;
  each page body registers its own subset via `agent.ctx.tools.register` in the
  one render, so they live and die with the agent fiber; nothing registers into
  `ctx.tools`). The owner always comes from the calling session's bound person
  and is never a parameter.

## Owner resolution and the unbound state

The pages ask agent-person's `ownerOf` through `src/owner.ts`'s
`resolveOwner(agent)` — the same entry the page tools read their caller from.
The result is one of three honest states:

- `bound` — the session's person; the page reads that person's box.
- `unbound` — the session has no bound person; the first screen states
  "owner unknown" and delivers `UNBOUND_HINT` (bind this session to a person,
  then reopen the page URL) and reads no box at all.
- `unavailable` — the deployment does not compose agent-person; same honest
  statement, same pointer.

A preset is never substituted for a person: the local person-first /
preset-fallback copy the pages used to carry was deleted with this change. An
unbound page therefore shows an empty, explicitly unknown first screen rather
than the box of whatever profession the session happened to pin.

Claiming a legacy profession box is a Host method (`claimOwner`), not a page
tool: the model-facing pages do not offer it.

## Promise alignment (§3.9)

The catalog face, the per-page mount face, and the instructions' word are one:
every catalog tool is mounted on exactly one page, every mounted tool is named
in that page's instructions, and the instructions never promise a tool the page
does not carry. `tests/app.spec.ts` locks all three directions.

## Dependencies and failure semantics

This plugin **is** the application layer, so the application framework, the host
service, the preset registry, the page registry and the task center are declared
hard injects (`apps`, `notebook`, `agentPresets`, `taskCenter`, `pageRegistry`):
where any is absent the plugin stays pending — loudly visible in the plugin page
— and never half-activates. The host package `@veren/notebook` works alone
without this package: it can register its optional global consult/write face
(`globalTools.enabled`, on by default), but it never registers the page-scoped
application face — that is this package's job. Without this package no agent
can reach the notebook through `/apps/notebook` page sessions. Installing this
package is what turns the notebook into an app.

Registration is single-entry (`ctx.apps.register` → tools prepared under full
names and bound into the pages' module slot → `ctx.apps.pages(id).register`)
inside one `ctx.effect` that rolls finished steps back in reverse when a later
one fails.

## Breaking change in 4.0.0-rc.4 (with @veren/agent-person 0.2.0)

Ownership is now the bound person only, with no fallback. The application layer
follows the Host: the pages resolve an owner through agent-person's `ownerOf`,
never from the session header's preset, and an unbound or identity-less session
gets the "owner unknown" first screen with the binding pointer. The page tools
themselves refuse such a call with `notebook/no_person`; a legacy profession box
is read-only (`notebook/legacy-owner-read-only`) and is claimed to a person
through the Host's `claimOwner`, with a title collision refused whole
(`notebook/claim-target-conflict`).

## Which packages to install

| You want | Install |
| --- | --- |
| The notebook domain with no model-facing tools (headless / framework-absent deployments) | `@veren/notebook` alone |
| Notebook as an app in the Web GUI, agents reaching it through `/apps/notebook` page sessions | `@veren/notebook-bundle` (Host + this package + `notebook-ui`, plus the identity layer via `agent-person-bundle` and the framework via `app-host-bundle`) |

## Development

```sh
pnpm --dir plugins/notebook-app test        # vitest: the framework-present acceptance face
pnpm --dir plugins/notebook-app typecheck   # tsc against the real Harness sources
```
