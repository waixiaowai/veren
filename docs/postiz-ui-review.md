# Postiz UI review: the screens and what changed

> Target: the content-scheduling app (`plugins/postiz-ui`, `@veren/postiz-ui`) inside the DSH panel.
> Evidence: nine screenshots under `docs/evidence/ui-review/`, taken on the stable test node
> (`deepseek/.dsh`) at `@veren/postiz-bundle` 0.12.0.
> Acceptance table: [`postiz-acceptance.md`](postiz-acceptance.md) (the `UI-生命週期 / UI-*` rows).
> Round log: [`research/postiz/plan.md`](../research/postiz/plan.md) rounds 22–28.

## How to read this document

Each section shows one screen as it is now, then says what the review found and what changed. The
screenshots are the acceptance evidence: every claim here is also asserted by a script under
`plugins/postiz-bundle/scripts/` on a real browser.

## The list (`01-calendar-list.png`)

![calendar list](evidence/ui-review/01-calendar-list.png)

- The **body leads** (14px/600); the moment, channel and state sit on a second line.
- Moments read in **local time with a relative word** (`昨天 18:42`) and keep UTC underneath.
- Rows are **grouped by time**: today / this week / earlier.

## The detail (`02-calendar-detail.png`)

![calendar detail](evidence/ui-review/02-calendar-detail.png)

- The moment shows local first and `UTC hh:mm · Asia/Shanghai` second.
- Actions are split: **reschedule** owns its own line; **delete** sits below a divider, in the
  danger colour, behind a second confirmation that says a published post is never withdrawn.
- The release link reads as a value ("Open the post ↗") with the full URL in its tooltip.

## The week board (`03-week-view.png`)

![week view](evidence/ui-review/03-week-view.png)

- Seven local days; the detail is a **floating panel**, so a column is never crushed into
  one-character lines (measured ≥ 148px).
- An empty day offers **free + create on this day**, which opens the compose dialog prefilled with
  09:00 local on that day.
- A standing hint says how to reschedule with a pointer *and* with a keyboard.

## Composing (`04-compose-dialog.png`)

![compose dialog](evidence/ui-review/04-compose-dialog.png)

- The body is tall enough for a real post (178px).
- The moment is a **date-time picker** with quick chips (in an hour / tomorrow 9 / next Monday 9);
  the note names the local zone and the UTC the gateway receives.
- No ISO string is typed by hand anywhere.

## Metrics (`05-analytics.png`)

![analytics](evidence/ui-review/05-analytics.png)

- A **real SVG line** per KPI, a direction sign on the change (`↑10.9% vs the previous 7 days`),
  and the time of the read.
- The table that repeated the KPIs is gone; an empty series renders as an explained empty state.

## Media (`06-media.png`)

![media](evidence/ui-review/06-media.png)

- Delete is a **corner icon**; sizes read in a human unit (`1.0 KB`).
- The ingest form says plainly that it records metadata only.
- Loading shows skeleton cards, and the empty state is a title + a sentence + steps.

## Settings (`07-settings.png`)

![settings](evidence/ui-review/07-settings.png)

- One card per section with a purpose line, so scrolling never smears four blocks together.
- A key row shows its full hint with **copy / copied** feedback; the webhook placeholder is a
  short URL example.

## Dark theme (`08-calendar-dark.png`)

![dark calendar](evidence/ui-review/08-calendar-dark.png)

- Cards sit a measured layer above the page (`rgb(44,44,46)` vs `rgb(21,21,23)`, Δ23), hairlines
  are strengthened, and tertiary text is brightened — the boxes exist in dark mode.

## A narrow window (`09-calendar-narrow.png`)

![narrow calendar](evidence/ui-review/09-calendar-narrow.png)

- At 900px the page keeps its structure and does not overflow; the week board stays seven columns
  and scrolls horizontally. The guide folds away, and the fold is remembered.

## Where the assertions live

| Screen | Walkthrough |
| --- | --- |
| List, detail, guide, metrics | `plugins/postiz-bundle/scripts/verify-ui-polish.mjs` |
| Week board, drag and keyboard | `verify-week-drag.mjs`, `verify-week-keyboard.mjs` |
| Compose | `verify-compose.mjs` |
| Media | `verify-media.mjs` |
| Settings and dark theme | `verify-settings.mjs` |
| Delete | `verify-delete.mjs` |
