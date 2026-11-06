# Postiz app: acceptance evidence

> Target: `deepseek/gitroomhq/postiz-app/design/acceptance.md` (SY1–SY22) and the
> four core modules' own acceptance tables (A1–A6, S1–S6, D1–D8, C1–C7).
> Implementation: `plugins/postiz` (`@veren/postiz`) + `plugins/postiz-bundle`.
> Last run: 2026-11-06 (round 2), 80 unit/acceptance specs green, installed into
> the stable test node `deepseek/.dsh` and observed `state: 'active'` there.

## Verified automatically (spec evidence)

| Item | What is asserted | Spec |
| --- | --- | --- |
| SY1 | Two-channel scheduled publish: one group, two roots, both wait as QUEUE before the moment and both land PUBLISHED with platform links once due | `tests/acceptance.spec.ts` › SY1 |
| SY3 | Resubmitting with the same group + item ids keeps 2 rows and updates content in place | `tests/acceptance.spec.ts` › SY3, `tests/authoring.spec.ts` |
| SY4 | A published root resubmitted without republish intent throws `ALREADY_PUBLISHED`; the platform count stays 2 | `tests/acceptance.spec.ts` › SY4 |
| SY2 | 300 chars on a 280-limit channel returns `TOO_LONG` for that channel only, and nothing lands | `tests/authoring.spec.ts` › validateInput |
| SY5 | Async (`pendingSeconds`) publish polls to completion and lands PUBLISHED exactly once | `tests/delivery.spec.ts` › async pending |
| SY6 | Injected timeout lands `UNCONFIRMED_OUTCOME`, the attempt ledger records `unconfirmed`, a second run does not deliver again | `tests/delivery.spec.ts` › D4/D5 |
| SY7 | A `REFRESH_NEEDED` channel lands ERROR `RECONNECT_REQUIRED` without calling the adapter; a `DISABLED` one lands `CHANNEL_DISABLED`. A refused renewal (before the moment) flips the channel to `REFRESH_NEEDED` and sends the reconnect notice | `tests/delivery.spec.ts` › D2/D3, `tests/channel.spec.ts` › C4/SY7 |
| SY8 | Reconnecting a `REFRESH_NEEDED` channel swaps the token and returns it to `ACTIVE` (history keeps belonging to the channel); a reconnect on an active channel is refused | `tests/channel.spec.ts` › state machine guards |
| SY10 | Dropping the waiting jobs and running the sweep re-registers exactly the due roots; they publish without a second content row | `tests/acceptance.spec.ts` › SY10 |
| SY11 | A root of another organization answers `POST_NOT_FOUND` (no content leaked); another organization's channel answers `CHANNEL_NOT_FOUND` | `tests/acceptance.spec.ts` › SY11/SY12, `tests/channel.spec.ts` |
| SY13 | A settings-only update on an ERROR root is refused with `VALIDATION_FAILED` | `tests/authoring.spec.ts` |
| SY14 | The free tier's channel cap refuses a second channel with `QUOTA_EXCEEDED`; re-authorizing the same account consumes no quota | `tests/channel.spec.ts` › C1 |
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
| C1 | Free-tier channel cap refuses with `QUOTA_EXCEEDED` (402) and names the partition | `tests/channel.spec.ts` |
| C2 | The same platform account re-authorizes into the same record (id kept, token replaced, row count unchanged) | `tests/channel.spec.ts` |
| C3 | A replayed, expired or cross-organization state is refused with `OAUTH_STATE_INVALID` | `tests/channel.spec.ts` |
| C4 | A refused renewal marks `REFRESH_NEEDED` and emits the reconnect notice | `tests/channel.spec.ts` › C4/SY7 |
| C6 | An unauthorized response at delivery refreshes once and retries once, publishing exactly once; a refused refresh lands `RECONNECT_REQUIRED` and never delivers twice | `tests/delivery.spec.ts` › C6 |
| C7 | An unknown provider is refused before any record is written | `tests/channel.spec.ts` |
| Bundle | Patch inserts exactly the app row, resolves from its own deps, framework rides in through `app-host-bundle` only, member has no bundle declaration | `plugins/postiz-bundle/tests/bundle.spec.ts` |
| Composition | On a real Cordis host (real app/page registries, real task center, real storage domain): the app activates, both pages register, the eleven `postiz__*` tools bind, and unload leaves no leftovers | `tests/composition.spec.ts` |
| C7 / instance url | A channel connected with `instanceUrl` keeps it on the one-time state row and on the channel row; the calendar view returns it (never a token); a channel whose app is unregistered is refused with `CHANNEL_NOT_FOUND` | `tests/channel-mastodon-wiring.spec.ts` |
| Real-platform delivery | Against a real local HTTP Mastodon-compatible instance: `publish` sends `Bearer` and lands `PUBLISHED` with the platform link; a 422 lands `ERROR PLATFORM_REJECTED` with the raw body in the error ledger; a 503 lands the unconfirmed outcome and delivers exactly once | `tests/delivery-mastodon.spec.ts` |
| SY19 webhook independence | A webhook endpoint answering 500 does not touch the publishing result (the assembly test publishes normally while the endpoint keeps failing); the delivery record keeps the reason and its attempt count, retries are capped, and enough consecutive failures disable the endpoint with the reason on record | `tests/webhook.spec.ts`, `tests/assembly-gateway.spec.ts` |
| Webhook signature | Every delivery is signed (HMAC-SHA256 over `${timestamp}.${body}`); the receiver verifies it with the secret alone, and a wrong secret fails verification | `tests/webhook.spec.ts` |
| SY21 mail recoverability | A failing transport lands the outbox row `queued` with the attempt count and the last error, then `failed` at the cap; a resend puts it back and a working send turns it `sent`; in-site notices are written regardless | `tests/mail.spec.ts` |
| F4 mail preference | Switching the published kind off sends no mail while in-site notices keep working | `tests/mail.spec.ts` |
| F1/F2 attention items | Publish success, failure and reconnect each produce a task-center notice with a deep link (success → the post detail, reconnect → the calendar's channel section) | `tests/delivery.spec.ts`, `tests/channel.spec.ts` |
| Failure classification by type | Adapters throw `PlatformFailure(kind)`; 401 → `retry` with a refresh, 429 → `retry` without a refresh, 4xx → `rejected` with the raw body, 5xx/timeout → `unknown`; the legacy mock text prefixes are only a fallback | `tests/channel-mastodon.spec.ts`, `tests/delivery.spec.ts` |

## Verified on the real profile (stable test node)

| Step | Evidence |
| --- | --- |
| Pack + install | `node plugins/postiz-bundle/scripts/pack.mjs` packs `@veren/effects` + `@veren/postiz` + `@veren/postiz-bundle` and rewrites the unpublished first-party dep to a `file:` tarball; `dsh plugin --profile web add …/veren-postiz-bundle-0.1.0.tgz` reports `+ @veren/postiz-bundle 0.1.0`. |
| Profile manifest | `deepseek/.dsh/profiles/web/package.json` lists the bundle in both `dependencies` and `dsh.profile.bundles`. |
| Loader composition | `dsh --profile web --dump-config` prints `# == @veren/postiz-bundle` followed by `- id: postiz / name: '@veren/postiz'`, applied once before the profile's own user layer. |
| Runtime activation | The startup record lists `id: 'include:postiz', module: '@veren/postiz', version: '0.1.0', state: 'active', missing: []`. |
| Isolation | The profile's `.modules.yaml` `storeDir` stays inside `deepseek/.dsh/` (no shared store with the desktop home). |
| Import graph | `node -e "import('@veren/postiz')"` inside the profile resolves every peer (`@deepseek-ai/*`) from the profile's own `node_modules`. |
| **HTTP gateway live** | `GET /postiz/api/calendar` on the running node answers `{"ok":true,"data":{"rows":[],"channels":[],"quota":{"plan":"STANDARD","limit":3,"used":0}}}` — the plugin's own webServer route is mounted in the real host. |
| **Channel connect live** | `POST /postiz/api/channel-connect {providerIdentifier:'mock', code:'acct-demo'}` answers a `channel` in state `ACTIVE` (no token in the answer). |
| **Submit + publish live** | `POST /postiz/api/submit {intent:'now'}` answers `{group, rootPostIds:[…], workflowStarted:true}`; within 6s `GET /postiz/api/calendar` shows the row `PUBLISHED` with `releaseUrl: https://mock.platform/post/…`. |
| **Public interface live (SY18)** | `POST /postiz/api/api-key {label, limitPerMinute:3}` minted a key (`pos_…`, plaintext returned once), then `GET /postiz/api/public/v1/me` with `Authorization: Bearer …` answered 200 ×3, then `429` with `retry-after: 60`; a second key answered 200 in the same window; revoking it turned the answer to `401`; `GET /postiz/api/api-keys` echoes only the hint and the store file shows only `keyHash`. |
| **Webhooks live (SY19)** | After `POST /postiz/api/webhook {url, events:['published']}` on the running node, a real publish delivered a signed event to a local receiver: `x-postiz-event: published`, a `x-postiz-delivery` id, a `x-postiz-timestamp` and an HMAC `x-postiz-signature`, with the payload carrying `postId` / `channelId` / `provider` / `content` / `releaseUrl` / `platformPostId`. |
| **Mail outbox live (SY21)** | `GET /postiz/api/mail` lists the `published` messages that were queued and sent on the same publishes (`status: sent`), so the mail face really rides the delivery events on the real host. |
| **Durability across restart** | A row left `QUEUE` before a node restart comes back `PUBLISHED` after it (the store is the fact; the job resumes from it). |

### Defect caught by the real-node E2E (now fixed + regression-locked)

The effects queue dispatches nothing until `start()` is called. `openDeliverQueue`
only installed the handler and the assembly only kicked, so **every delivery job
waited forever** on the real node. Unit tests missed it because the test harness
called `queue.start()` itself. `openDeliverQueue` now starts the queue, and
`tests/queue-start.spec.ts` locks the behaviour (enqueue → dispatch without an
external start).

Notes: the profile logs a page-mirror warning for **every** app that registers
before `app-host` wires the mirror (forum, task-workbench, notebook, zhihu-ops
and postiz alike) — a pre-existing profile ordering condition, not a postiz
defect. The profile also carries four pre-existing
`unrecognized Loader tree carrier` diagnostics that appear with the postiz
bundle removed, so they are not caused by it.

## Browser panel (`@veren/postiz-ui`)

| Item | What is delivered | Evidence |
| --- | --- | --- |
| SY15 page four states | `src/client/state.tsx` keeps loading (role=progressbar) / failed (role=alert + retry with the gateway's own sentence) / empty (with the "new content" way out) / ready in one component; the panel cannot drop a branch | `plugins/postiz-ui/tests/rules.spec.ts` |
| SY16 keyboard reachability | arrow-key list navigation, Enter opens the detail, Esc closes it, `r` reschedules, `n` composes; every focusable has a `:focus-visible` rule | `plugins/postiz-ui/tests/keyboard.spec.ts`, `rules.spec.ts` |
| SY17 target-language layout | every visible string comes from the bound locale (`zh`/`en` dictionaries with the same key set), no CJK label sits between JSX tags, actions wrap instead of clipping | `plugins/postiz-ui/tests/rules.spec.ts`, `locales.spec.ts` |
| SY22 reduced motion | the stylesheet degrades placement/transition under `prefers-reduced-motion` | `plugins/postiz-ui/tests/rules.spec.ts` |
| Gateway integration | the panel talks to the same `/postiz/api` gateway the `postiz__*` tools use (one stored record set, never a second source) | `plugins/postiz-ui/tests/api.spec.ts` |
| Host composition | the bundle inserts `postiz` then `postiz-ui`; the profile's loader tree shows both rows; `lib/client.js` is present in the profile | `plugins/postiz-bundle/tests/bundle.spec.ts`, `dsh --dump-config`, profile `node_modules` |

**A gate gap this round exposed (repo-level, not postiz-specific):** six UI gates
(`check-locales`, `check-hardcoded-labels`, `check-theme-tokens`,
`check-focus-rings`, `check-four-states`, `check-fetch-status`) are hard-coded to
`plugins/forum-ui/**` and therefore pass a new package **vacuously** — they never
read it. `plugins/postiz-ui/tests/rules.spec.ts` re-implements the same rules
against this package's own sources so the pass is real; generalising the scripts
is a repository tooling task of its own.

Still not verified: an actual browser walk-through of the panel (open the stable
entry, click the sidebar entry, tab through it). Everything up to the loader row,
the built client module and the gateway is verified; the visual/interaction pass
needs a human or a browser driver.

| Item | Status | Reason |
| --- | --- | --- |
| SY9 three-day live repeat chain | partially verified | The wait math, the occurrence key and the independent registration are unit-tested; a live chain needs a clock over days. |
| SY12 organization switch | not applicable yet | Single fixed organization (`main`); membership is not wired to a principal. |
| Visual browser walk-through of the panel | not verified | The loader row, the built client module and the gateway are all verified; clicking through the panel needs a browser driver or a human. |
| SY18 public API rate limit | verified on the real node | Under `/postiz/api/public/v1`: a key with `limitPerMinute: 3` answered 200 three times and then `429 RATE_LIMITED` with `retry-after: 60` and `details.retryAfterSeconds`; a second key answered 200 in the same window (per-key buckets); a revoked key answered 401; the key list returns only an 8-char hint while the store holds only SHA-256. Unit-locked in `tests/public-api.spec.ts`. |
| ~~SY18 public API rate limit~~ (old note) | | The HTTP/public API layer of the design is not built (the `/postiz/api` gateway is the panel's own face, not the public API). |
| SY19 webhook decoupling | not implemented | The webhook module is peripheral and not built. |
| SY21 e-mail notification recovery | not implemented | Only in-site task-center notices are wired. |
| SY18 public API rate limit | not implemented | The outbound/public API layer (API keys, per-key buckets, `429` + `Retry-After`) is not built; the `/postiz/api` gateway is the panel's own same-origin face and has no key identity yet. |
| SY20 media processing failure | partial | Media rules are validated per channel (a breach refuses that channel with `MEDIA_INVALID`) and a draft still lands; the upload/processing pipeline itself (thumbnails, retries, rollback records) is not built. |
| Real platform adapters (any C item that needs a platform) | implemented, not live-verified | The `mastodon` adapter (Mastodon-compatible instances) implements the full contract — publish / comment / checkStatus / finalize plus the three authorization hooks — and is exercised end-to-end against a real local HTTP fake instance (`tests/delivery-mastodon.spec.ts`, `tests/channel-mastodon.spec.ts`). A live account on a real instance is the only missing step (it needs credentials this environment does not hold). |

## How to re-run

```bash
pnpm --dir plugins/postiz test
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz-ui test
pnpm --dir plugins/postiz-ui build
pnpm --dir plugins/postiz-bundle test
node plugins/postiz-bundle/scripts/pack.mjs
node plugins/postiz-bundle/scripts/verify-gateway.mjs http://127.0.0.1:3080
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
- **Token renewal is a 5-minute scan, not an in-process sleep loop.** The repo has
  no function-level timer kernel; the semantics (renew before expiry, a refusal
  becomes a visible reconnect state) match the design's `renewLoop`.
- **`GRACE_MS` is a config default (5 min)**, because the design leaves the
  number undefined.
- **One fixed organization id** until membership is wired to a principal.

