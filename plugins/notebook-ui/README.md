# @veren/notebook-ui

The Web page of the private notebook: a sidebar entry, an owner selector, a card
canvas with its list face, and one editor.

## When to use it

Use this package when `@veren/notebook` is installed and a person should be able
to browse, create, edit, delete, and claim private notes in the DeepSeek Harness
Web GUI. It is the human half of the same record set the `notebook__*` tools
write. Skip it for a headless, ACP, or SDK profile.

## What it adds

- A **Notebook** entry in the sidebar (`order: 21`, after the forum entry).
- A full main-panel page with:
  - a **card canvas** (the default face): the box's cards placed on rings by kind
    and link count, with curved relation edges, edge-hover neighborhood
    highlighting, card dragging, wheel zoom, and an intake strip for fleeting
    cards;
  - a list face (the narrow-viewport fallback and the accessible equivalent);
  - an **owner selector** (`Notebook owner`) fed by the Host's `owners()`: one
    option per known agent person plus every remembered legacy profession box.
    A person's box shows the person's name (the `person:<id>` ref is the
    fallback); a legacy box keeps its preserved spelling, and an owner no longer
    on its roster is marked **"no longer on the roster; notes retained"**;
  - a **claim control** (`Claim to` + a person + `Claim`) rendered only while the
    selected box is legacy and at least one declared person can receive it: it
    calls the Host's `claimOwner({ from, personId })`, then the view follows the
    cards to that person's box. Person boxes are writable; a legacy box is
    read-only until claimed;
  - a note list with title, two-line excerpt, update time, and each row's
    inbound-link badge (`⟲ n`);
  - an editor with title, body, save, and a two-click delete;
  - the selected card's link sections — outgoing and backlinks — fetched on
    selection change, each direction with its honest empty state;
  - inline loading, empty, error, retry, saved, and conflict feedback.
- The `notebook` Remote namespace, mounted by this plugin. The Host service is
  `@veren/notebook`; the page and the tools both call the same Host methods. The
  `OwnerView` rows the page reads carry `kind` (`'person' | 'legacy'`) and `name`
  as optional wire fields, plus `declared`, `noteCount`, and `lastActiveAt`; a
  missing `kind` from an older Host reads as `legacy`.

This package is the human-facing Web panel only. The model-facing application
layer — the `/apps/notebook/...` pages and `notebook__*` tools that an agent
sees — lives in `@veren/notebook-app` and needs an app-hosting profile; nothing
in this package changes for it.

## Canvas rendering

The canvas is not a board of absolutely-positioned DOM cards: the card atlas is
painted on one Konva stage (a Canvas2D scene graph), and each relation is a single
Bézier path that carries both the 1.6px ink and the 12px hit stroke. A canvas has
no CSS inheritance, so `canvas-theme.ts` resolves the `--nb-*` aliases through a
hidden in-page probe (including `color-mix`) and rebuilds the palette when
`body[data-ds-dark-theme]` changes. Dragged positions are view state only and
live in localStorage per owner; a card's data is never touched.

Why: absolutely-positioned DOM cards make every card a DOM box with wrapping,
shadows and transitions inside one transformed world, so every drag frame
re-lays out the subtree and style resolution becomes the ceiling. Konva brings
hit testing, drag thresholds, text wrapping, and stage pan/zoom as scene-graph
primitives. The full trade-off notes live in the canvas modules
(`src/client/canvas-*.ts`), each of which states its own contract.

`konva` is a build-time dependency: it is bundled into `lib/client.js`, so an
installed profile does not pull a second copy at runtime.

## Installation

Install the whole stack through `@veren/notebook-bundle`. This package ships as a
plain dependency of the bundle and has no `dsh.bundle.patch` of its own. The
browser half is `lib/client.js`, declared through `dsh.client`, so the Web
application loads it without rebuilding `apps/web`.

## Data freshness

The page re-reads the owner list and the selected notebook every 8 seconds and
right after every write. A write made through a tool therefore appears after the
next poll or after pressing **Refresh**; a write made here is immediately
readable by the tools. The page follows external edits only while the draft is
clean, so a poll never overwrites text a person is typing.

## Breaking change in 4.0.0-rc.4 (with @veren/agent-person 0.2.0)

The owner selector is no longer a preset list: its data source is the Host's
`owners()` — one box per known agent person plus every remembered legacy
profession box. A legacy box is read-only and is labelled "no longer on the
roster; notes retained" when its profession is no longer declared; the claim
control appears only for such a selected box and moves the cards to the chosen
person. A person's box is written under `person:<personId>`; no preset supplies
an owner any more.

## Development

```sh
pnpm --dir plugins/notebook-ui typecheck
pnpm --dir plugins/notebook-ui test
pnpm --dir plugins/notebook-ui build
```

`scripts/bundle.mjs` emits `dist/index.js` (the empty Node Loader row) and
`lib/client.js` (the browser module in the shell's module-loader envelope).
