# @veren/postiz

A cross-channel content scheduling and publishing workbench for a DeepSeek
Harness deployment: write one piece of content, choose the channels, let the
schedule publish it, and read the platform receipts back.

## When to use it

Use it when a DSH deployment must turn "a draft plus a moment" into "the same
content delivered to several channels at that moment, with the platform's
answer recorded". It owns the durable publishing store, the per-channel
adapters, the authoring review, the schedule semantics (time slots, reschedule,
repeat chains) and the delivery executor with its failure classification and
compensation sweep.

Skip it when nothing is delivered outside the host (there is no channel to
publish to), or when a hosted scheduling service already answers these calls.

## What it is made of

| Layer | Source | Responsibility |
| --- | --- | --- |
| domain | `src/domain/` | the closed vocabulary: states, error codes, moments, contracts. Pure, unit-testable. |
| store | `src/store/` | one DSH storage domain (`postiz`) with the publishing tables. |
| channel | `src/channel/` | the adapter registry plus the built-in mock adapter (a real platform adapter implements the same contract). |
| authoring | `src/authoring/` | the four-item review, whole-group landing, in-place updates. |
| scheduling | `src/scheduling/` | moment semantics, slot suggestion, reschedule, repeat chains, the job registry. |
| delivery | `src/delivery/` | the job body: deliver, poll async receipts, classify failures, land outcomes, compensate. |
| notify | `src/notify/` | publish success / failure notices into the host task center. |
| app | `src/app.ts`, `src/page-*.tsx`, `src/tools*.ts` | the Veren application: `/apps/postiz/calendar` and `/apps/postiz/post/:postId` pages plus the `postiz__*` tools. |

## How it runs

1. **Submit.** `submit_post` (or `authoring.submit`) reviews the input per
   channel — settings, character limit, media rules, empty content. Any
   rejection fails the whole group with the per-channel list; nothing lands.
2. **Land.** One content group expands into one root row per channel in a single
   storage write loop; an item id supplied again updates in place instead of
   adding rows.
3. **Register.** Each root gets a job in the `@veren/effects` queue keyed by the
   root id. Registration failure never rolls back the content: the sweep picks
   it up.
4. **Deliver.** The queue's handler waits for the moment (`Later`, 30s
   granules), checks channel availability, calls the adapter, and advances an
   attempt ledger *before* the platform call. A pending receipt moves the job
   into a read-only polling stage; a final receipt lands the platform id and
   link.
5. **Settle.** Every exit path lands `PUBLISHED` or `ERROR` with a reason. An
   outcome that cannot be determined is `UNCONFIRMED_OUTCOME` and is never
   redelivered automatically.
6. **Compensate.** Once an hour the sweep re-registers due `QUEUE` roots that
   have no waiting job. It only adds jobs and corrects fields; it never creates
   content and never deletes a published post.

## The three rules that matter

1. **The publishing store is the only schedule fact.** Jobs hold progress and
   timers only; a restart rebuilds every waiting job from the store.
2. **Acceptance ends the story.** Once a platform accepted a submission, no
   later exception may deliver again — the attempt ledger is the evidence.
3. **An unknowable outcome is not a retry.** Timeout or an exhausted polling
   budget lands "unconfirmed" and tells the author to check the platform first.

## Channels

The built-in `mock` adapter exists so the whole chain can be exercised without
a platform (it also injects `reject` / `timeout` / `pendingSeconds` failures for
acceptance work). A real platform adapter implements the same `ChannelAdapter`
interface — capability declaration, publish, comment, status check, finalize —
and registers itself on the registry. No generic code branches on a platform
name.

## Package layout

- `src/index.ts` — the plugin entry: opens the domain, assembles the faces, opens
  the delivery queue, registers the app/tools/pages, starts the pump and sweep.
- `src/runtime.ts` — the assembled face set (the store, the registry, the bound
  submit / schedule / delete closures).
- `src/config.ts` — `@deepseek-ai/schemastery` config: sweep grace window, sweep
  cadence, pump kick cadence.

## Commands

```bash
pnpm --dir plugins/postiz test        # vitest unit + acceptance specs
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz build
```

## Install

Install the bundle, not this package:

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```

The bundle declares `@veren/app-host-bundle`, so the application framework rows
(app registry, page registry, task center, app-host) come from that single
bundle and are never double-inserted.

## Known gaps

- One fixed organization id (`main`) while multi-organization membership is not
  yet wired to a principal.
- The `mock` adapter is the only adapter; real platform adapters need OAuth and
  token governance (the design's channel module) before they can publish.
- Notifications are in-site (task center) only; e-mail delivery is not wired.
