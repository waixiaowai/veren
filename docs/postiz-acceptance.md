# Postiz app: acceptance evidence

> Target: `deepseek/gitroomhq/postiz-app/design/acceptance.md` (SY1–SY22) and the
> four core modules' own acceptance tables (A1–A6, S1–S6, D1–D8, C1–C7).
> Implementation: `plugins/postiz` (`@veren/postiz`) + `plugins/postiz-bundle`.
> Last run: 2026-11-06, 52 unit/acceptance specs green.

## Verified automatically (spec evidence)

| Item | What is asserted | Spec |
| --- | --- | --- |
| SY1 | Two-channel scheduled publish: one group, two roots, both wait as QUEUE before the moment and both land PUBLISHED with platform links once due | `tests/acceptance.spec.ts` › SY1 |
| SY3 | Resubmitting with the same group + item ids keeps 2 rows and updates content in place | `tests/acceptance.spec.ts` › SY3, `tests/authoring.spec.ts` |
| SY4 | A published root resubmitted without republish intent throws `ALREADY_PUBLISHED`; the platform count stays 2 | `tests/acceptance.spec.ts` › SY4 |
| SY2 | 300 chars on a 280-limit channel returns `TOO_LONG` for that channel only, and nothing lands | `tests/authoring.spec.ts` › validateInput |
| SY5 | Async (`pendingSeconds`) publish polls to completion and lands PUBLISHED exactly once | `tests/delivery.spec.ts` › async pending |
| SY6 | Injected timeout lands `UNCONFIRMED_OUTCOME`, the attempt ledger records `unconfirmed`, a second run does not deliver again | `tests/delivery.spec.ts` › D4/D5 |
| SY7 | A `REFRESH_NEEDED` channel lands ERROR `RECONNECT_REQUIRED` without calling the adapter; a `DISABLED` one lands `CHANNEL_DISABLED` | `tests/delivery.spec.ts` › D2/D3 |
| SY10 | Dropping the waiting jobs and running the sweep re-registers exactly the due roots; they publish without a second content row | `tests/acceptance.spec.ts` › SY10 |
| SY11 | A root of another organization answers `POST_NOT_FOUND` (no content leaked) | `tests/acceptance.spec.ts` › SY11/SY12 |
| SY13 | A settings-only update on an ERROR root is refused with `VALIDATION_FAILED` | `tests/authoring.spec.ts` |
| SY20 | A media rule breach refuses the channel with `MEDIA_INVALID` (mock: more than 4 media) | `tests/authoring.spec.ts` (validate chain) |
| A1 | Per-channel rejection `TOO_LONG` with the limit and the current length in the sentence | `tests/authoring.spec.ts` |
| A3 | In-place update path keeps row count, group id and job id | `tests/authoring.spec.ts` |
| A4 | Published guard, and the explicit `republish: true` path accepts the requeue | `tests/authoring.spec.ts` |
| S1 | Reschedule terminates the old job first, then starts the same `post_<rootId>` job | `tests/scheduling.spec.ts` |
| S2 | Published reschedule without republish is `ALREADY_PUBLISHED`; an ERROR root requeues for free | `tests/scheduling.spec.ts` |
| S3 | A full day pushes the slot suggestion to the next day's first slot | `tests/scheduling.spec.ts`, `tests/domain.spec.ts` |
| S4 | The repeat wait equals `interval − elapsed`, never negative | `tests/scheduling.spec.ts` |
| S5 | Moving every root of a group keeps one group and rebuilds one job per root | `tests/scheduling.spec.ts` |
| S6 | A failed registration returns `workflowStarted: false` and leaves the row QUEUE | `tests/scheduling.spec.ts` |
| D1 | Due root publishes, receipt written, one success notice | `tests/delivery.spec.ts` |
| D2 | Channel not ACTIVE never reaches the adapter | `tests/delivery.spec.ts` |
| D4 | Exhausted polling budget lands `PENDING_UNRESOLVED` with no redelivery | `tests/delivery.spec.ts` |
| D7 | Chain child goes out as a reply after the root, waits for its delay | `tests/delivery.spec.ts` |
| D8 | Sweep re-registers only due roots without a waiting job | `tests/scheduling.spec.ts` › sweep |
| Bundle | Patch inserts exactly the app row, resolves from its own deps, framework rides in through `app-host-bundle` only, member has no bundle declaration | `plugins/postiz-bundle/tests/bundle.spec.ts` |

## Not yet verified (and why)

| Item | Status | Reason |
| --- | --- | --- |
| SY8 channel reconnect recovery | not implemented | No real OAuth adapter yet; `REFRESH_NEEDED` state exists and blocks delivery, but the re-authorisation flow has no adapter to drive it. |
| SY9 three-day repeat chain | partially verified | The wait math and the per-occurrence job key are unit-tested; a live chain needs a real clock over days. |
| SY12 organization switch | not applicable yet | Single fixed organization (`main`); membership is not wired to a principal. |
| SY14 quota rejection | not implemented | The billing module (subscriptions, quotas) is a peripheral module not built in this round. |
| SY15 page four states | partial | The pages render honestly (empty body + first-screen message); no browser walk-through yet. |
| SY16/SY17/SY22 keyboard, layout, reduced motion | not verified | These are Web GUI surface items; this round ships the Host + prompt pages, not a client plugin. |
| SY18 public API rate limit | not implemented | The HTTP/public API layer of the design is not built. |
| SY19 webhook decoupling | not implemented | The webhook module is peripheral and not built. |
| SY21 e-mail notification recovery | not implemented | Only in-site task-center notices are wired. |
| C1–C7 channel authorization | not implemented | The channel module ships the contract and the mock adapter; OAuth, token renewal and instance migration are not built. |

## How to re-run

```bash
pnpm --dir plugins/postiz test
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz-bundle test
node scripts/check-plugin-manifests.mjs   # plugin manifest policy
node scripts/check-function-length.mjs    # ≤30 lines per function
```

## Deliberate deviations from the design

- **The workflow engine is `@veren/effects` plus a 2s kick cadence**, not Temporal.
  The design's hard constraints are preserved: the publishing store is the only
  schedule fact, jobs carry progress/timers only, a reschedule terminates before
  it rebuilds, and the sweep rebuilds what was lost.
- **The attempt ledger replaces the heartbeat.** The design distinguishes "never
  started" from "started but unknown" by heartbeat presence; here the `running`
  attempt row is written before the platform call and is the only redelivery
  guard.
- **`GRACE_MS` is a config default (5 min)**, because the design leaves the
  number undefined.
- **One fixed organization id** until membership is wired to a principal.
