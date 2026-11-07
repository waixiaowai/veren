# @veren/postiz-ui

The **Web panel** for cross-channel content scheduling: a sidebar entry named
after the plugin and a page that lists the content groups stored by
[`@veren/postiz`](../postiz/README.md), opens one group's detail, reschedules it,
submits new content, and governs the channels.

Use it when people should run the schedule themselves instead of asking a model.
Skip it on a headless, ACP, or SDK profile — there is no browser to render it, and
the host package's `postiz__*` tools already cover every operation.

## What it is

One Loader row with a browser half. The Node half is empty; it exists so the Web
application can discover the browser module (the client module system scans active
Loader rows for a `dsh.client` manifest).

This package declares no `dsh.bundle.patch`, so installing it alone adds a
dependency but no Loader row. The `@veren/postiz-bundle` patch has to insert the
row, exactly as it does for the host's own:

```yaml
- insert:
    - id: postiz-ui
      name: '@veren/postiz-ui'
```

Then reload the page. Removing the row removes the sidebar entry and the page;
scheduled content is untouched.

## Using the page

- **List** — content groups in publish order, earliest first. Each row shows the
  moment (UTC), the channel, the four-state badge (draft / queued / published /
  failed), a preview of the body, and the failure reason when there is one.
- **Detail** — clicking a row (or pressing Enter on it) opens the detail pane: the
  whole body, the state, the moment, the release link, the repeat interval, and the
  group id, plus the two actions — reschedule, or close.
- **Reschedule** — the dialog edits a UTC moment in the gateway's own form
  (`YYYY-MM-DDTHH:mm:ssZ`) and submits `action: schedule`. A row that is already
  published asks explicitly whether it should be delivered again; the checkbox is
  the only way to republish. A refusal from the gateway is shown **verbatim** inside
  the dialog.
- **New content** — body, one or more channels, an intent (draft / schedule / now),
  and the moment. Submitting calls `/postiz/api/submit`.
- **Channels** — every channel with its state, its posting times, and the four
  actions (disable / enable / disconnect / reconnect), plus the plan's quota
  (`used/limit`). A refused action keeps the gateway's sentence on screen.

### Keyboard

The list is one focus stop: `↑`/`↓` move the tab stop, `Enter` opens the detail,
`Esc` closes whatever is open, `r` opens the reschedule dialog for the open row, and
`n` opens the new-content dialog. The mnemonics are ignored while focus sits in a
text field, so typing an "r" in the body writes an "r". Every focusable control has
a visible focus ring.

### The four states

Loading, failed (with retry), empty (with a "new content" way out) and ready are four
branches of one container, `src/client/state.tsx`, so a screen cannot silently lose
one of them.

## How it reads and writes

Same-origin HTTP only. The page calls the gateway the host package mounts:

| Call | Meaning |
| --- | --- |
| `GET /postiz/api/calendar` | rows, channels, quota |
| `POST /postiz/api/reschedule` | move one root post, `action: 'schedule'` |
| `POST /postiz/api/submit` | new content with intent and channels |
| `POST /postiz/api/channel-action` | disable / enable / disconnect / reconnect |

Every answer is the gateway's envelope (`{ ok: true, data }` or
`{ ok: false, error }`). A 4xx or 5xx is a *successful* response, so each call
judges `response.ok` before parsing and keeps `error.code` / `error.message` so the
page can show the gateway's own sentence. There is no Typert Remote: the panel talks
to the HTTP face directly, which is why it needs no Host-side change.

## Theming and motion

The stylesheet is one injected string (this package builds outside the Client
bundler, so there is no `*.module.css` compiler here). Every colour is a shared
`--dsw-alias-*` token; the sheet carries no literal colour, so it follows light and
dark. Under `prefers-reduced-motion: reduce` every transition and animation becomes
a jump.

Copy is bilingual (English and Simplified Chinese) and resolves through the Client
locale service, so it follows the application language.

## Building

`veren cli build` classifies this package as a frontend plugin — it declares
`dsh.client` — and runs `npm run bundle`, which emits both halves:

```sh
pnpm --dir plugins/postiz-ui build
pnpm --dir plugins/postiz-ui typecheck
pnpm --dir plugins/postiz-ui test
```

`dist/index.js` is the empty Node row and `lib/client.js` is the browser module
wrapped in `window.__ModuleLoader__.load({ id, factory })`.

## Model Experience

None. The panel registers no model-facing tool, prompt, or message; it only reads
and writes the records the host service already owns. Nothing here enters a model
request, so it has no KV-cache effect.

## Known Limitations and Deferred Work

- The row is one content **group**, not the per-channel expansion the host stores:
  a group published to three channels shows its root row only, and the channel
  column names that root's channel. A per-channel expansion is the next step.
- No live refresh: the page re-reads on mount, on retry, and after every write. The
  host emits no forwarded change event for the calendar, so nothing polls.
- Rescheduling a published row is allowed and asks for the explicit republish flag;
  the gateway still owns whether that transition is legal.
- The panel styles itself from one injected stylesheet rather than CSS Modules,
  because it builds outside the Client bundler where `*.module.css` is compiled.

## Real-browser walkthrough

`tests/rules.spec.ts` locks what the source may contain, but only a real browser can
tell whether the page actually lays out. The evidence script lives in the bundle that
delivers these two packages:

```powershell
$key = ((Get-Content deepseek\.dsh\stable-entry.txt -Raw) -replace '.*apiKey=','').Trim()
node plugins/postiz-bundle/scripts/verify-panel.mjs "http://127.0.0.1:3080/?apiKey=$key"
```

It opens the stable node in the system Edge (headless via Playwright Core), clicks the
"内容排期" sidebar entry, and asserts the title, the count badge against the row
buttons, the row fields, the layout containment, the keyboard hint, row focus, a
clean console, the compose dialog's open/Escape and the detail's open/Escape. It is
read-only: it never submits, reschedules or deletes. The screenshot lands in
`docs/evidence/postiz-panel.png`.

**What it already caught:** with the fixed-height flex page, the list was shrunk by
`flex-shrink`, overflowed its box and the channel section was painted on top of the
last rows. The fix is the `.pz-page > * { flex: 0 0 auto; }` rule, and both the rules
spec and the walkthrough now assert it.

## The four pages

The panel's tab bar holds four pages over one gateway:

| Tab | Content | Writes |
| --- | --- | --- |
| Calendar | content groups in publish order, the four states, the detail, reschedule/republish/delete | yes |
| Metrics | pick a channel and 7/30/90 days, read the daily series and its change; an empty series renders as an empty state | no |
| Media | the roster, processing/failed states, ingest (metadata) and soft delete | yes |
| Settings | channels and quota, members (invite/disable), API keys (mint/revoke), webhooks (save/delete) | yes |

The view state lives in the URL (`?tab=analytics&channel=…&range=30`): tabs and filters
push (so back works), the search replaces; an illegal value falls back and is corrected
in the URL, and a reload or a back restores the same view. The real-browser walkthrough
`plugins/postiz-bundle/scripts/verify-pages.mjs` asserts all of it and writes
`docs/evidence/postiz-pages.png`.

## Design tokens and visual rules

- Every colour and metric lives in the `--pz-*` layer at the top of `styles.ts`, bound to the
  host's real `--dsw-alias-*` tokens (`bg-base`, `bg-layer-1`, `bg-layer-2`, `bg-overlay`,
  `border-l1`, `border-l2`, `brand-primary`, `label-primary`, `label-secondary`,
  `state-success|warn|error|idle`). **Do not reference other `--dsw-*` names**: the ones this
  theme does not define (such as `--dsw-alias-label-tertiary` or `--dsw-font-xxs-12-font-size`)
  die silently and the panel renders flat — round 17 removed 14 such references.
- Type: 24/32 title, 16/24 section, 14/20 body, 12/18 hint; `tabular-nums` for figures; weights
  600/500/400.
- Spacing on a 4px grid (card padding 16, between cards 12, between sections 24, page 24); card
  radius 12, input 8, pill 999.
- A status is always "dot + text + 12% tint", never colour alone; `:focus-visible` is one 2px
  accent ring with a 2px offset; under `prefers-reduced-motion` every transition becomes a jump.
- The metrics page uses KPI cards with a CSS-only mini bar chart, no chart library.

References and decisions: `research/postiz/ui-research.md`; screenshots
`docs/evidence/postiz-analytics.png` (light) and `postiz-analytics-dark.png` (dark).
