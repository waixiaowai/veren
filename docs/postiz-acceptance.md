# Postiz app: acceptance evidence

> Target: `deepseek/gitroomhq/postiz-app/design/acceptance.md` (SY1–SY22) and the
> four core modules' own acceptance tables (A1–A6, S1–S6, D1–D8, C1–C7).
> Implementation: `plugins/postiz` (`@veren/postiz`) + `plugins/postiz-bundle`.
> Last run: 2026-11-06 (round 2), 80 unit/acceptance specs green, installed into
> the stable test node `deepseek/.dsh` and observed `state: 'active'` there.

> What each screen looks like now, with screenshots and review notes: [postiz-ui-review.md](postiz-ui-review.md)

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
| **Market live (MKT1–MKT3)** | Published `postiz`, `postiz-ui`, `postiz-bundle` and `effects` at `0.1.0`; `market:build` wrote 18 plugins / 0 failed sources and `market:deploy` answered "deployed: https://market.veren.top/index.json (HTTP 200)"; the public index shows the bundle with category `automation`, label `official`, version `0.1.0` from the npm source. Installing the bundle by name from the registry into the stable node worked, the gateway answered, and the panel walkthrough stayed 14/14. |
| **Panel live (SY15–SY17/SY22)** | `node plugins/postiz-bundle/scripts/verify-panel.mjs <stable-entry-url>` → `SUMMARY 14/14 passed`: sidebar entry, title, count badge `共 12 条`, 12 row buttons matching the badge, row fields, layout containment, keyboard hint, row focus, no console errors, compose dialog open/Esc, detail open/Esc. Screenshot: [postiz-panel.png](evidence/postiz-panel.png). The same walkthrough caught and drove the fix of the channel-overlap layout defect. |
| **Generation live (G1)** | `POST /postiz/api/assistant/generate {topic, channelIdentifiers:['int-a'], variants:3}` answered 7 SSE lines (3 `chunk`, 3 `candidate`, 1 `done`); `GET /postiz/api/assistant/quota` then reported `used: 3, limit: 20000`. The same node's calendar still answered 12 rows afterwards. |
| **Workspace live (W1/W2)** | `POST /postiz/api/member-invite {email:'member@example.test'}` answered an `INVITED` membership with `mailSent: true`; the same call again answered `422` "该邮箱已是本组织成员（当前状态：INVITED），无需重复邀请"; `GET /postiz/api/members` lists one row per email. |
| **Feed rule live (T1/T2)** | With `POST /postiz/api/autopost {feedUrl:'https://hnrss.org/newest?count=2&description=0', channelIds:[…], useNextSlot:false}`, the first `POST /postiz/api/autopost-run` answered `created: [g-p-…, g-p-…]` (two groups) and the second answered `created: []`, `skipped: [https://news.ycombinator.com/item?id=…, …]`. A rule over a long-summary feed instead recorded the review refusal in `lastError` and created nothing — the review is not bypassed by the automation path. |
| **Billing/guard live (P4/T5)** | `GET /postiz/api/calendar` reports `quota {plan: ULTIMATE, limit: 100}` on this payment-credential-free deployment (auto billing); `POST /postiz/api/webhook {url:'http://192.168.1.20/hook'}` answers `422 VALIDATION_FAILED` "不允许把 Webhook 指向内网/本机地址（192.168.x.x 段）" and writes no endpoint. |
| **Analytics live (N1–N4)** | `GET /postiz/api/analytics?channelId=…&days=7` on the running node answered two series (`impressions`, `followers`), each with seven daily points and a `percentageChange`; `days=500` was clamped to `days: 90` with 90 points; an unknown channel answered `404 CHANNEL_NOT_FOUND`. |
| **Media live (SY20)** | `POST /postiz/api/media {name, type:'image', fileSize}` answered `status: processing` with a `path`; the processing job turned it `ready` with a thumbnail; a submit carrying that `media` path was accepted; after `POST /postiz/api/media-delete` the same submit answered `422 MEDIA_INVALID` ("已删除，请重新上传") while a `draft` submit with the same reference was accepted (a draft is saveable, a delivery is not). |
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
| MKT1 packages published | `@veren/postiz@0.1.0`, `@veren/postiz-ui@0.1.0`, `@veren/postiz-bundle@0.1.0` and the runtime dependency `@veren/effects@0.1.0` are live on `https://npm.veren.top/` | `npm view … --registry`, publish log |
| MKT2 market index lists the bundle | The generated index (and the deployed `https://market.veren.top/index.json`, HTTP 200) lists `@veren/postiz-bundle` with the English/Chinese title and description, `metadata.category: automation`, `labels: [official]` and `versions: [{version: 0.1.0, source: npm …}]` | `pnpm market:build`, `pnpm market:deploy`, public index fetch |
| MKT3 installable from the registry | Removing the local tarball install and running `dsh plugin --profile web add @veren/postiz-bundle` resolved the whole closure from the registry (no `file:` rewrite); after a restart the gateway answered (`calendar` 12 rows) and the real-browser walkthrough passed 14/14 | registry install log, node checks, walkthrough |
| SY15 panel renders from the real gateway | In a real browser (system Edge, headless via Playwright Core) the sidebar entry "内容排期" opens the panel; the title, subtitle and keyboard hint render, the count badge matches the row-button count, and every row shows a moment, a channel and a body — all read live from `/postiz/api/calendar` | `plugins/postiz-bundle/scripts/verify-panel.mjs` (14/14), `docs/evidence/postiz-panel.png` |
| SY16 page layout containment | The list never overflows its box and the channel section sits below the last row. **This check was added after the walkthrough caught a real defect**: with a fixed-height flex page the list was shrunk by `flex-shrink` and the channel section was drawn on top of the last rows. Fixed in `styles.ts` (`:root`-level `.pz-page > * { flex: 0 0 auto; }`), locked by `tests/rules.spec.ts` and by the walkthrough's layout assertions | walkthrough, `tests/rules.spec.ts` |
| UI design tokens (round 17) | Every colour and metric in the panel resolves through one `--pz-*` semantic layer bound to the host's real `--dsw-alias-*` tokens; this fixed **14 variables this theme does not define** (`label-tertiary`, `bg-l1`, `dsw-font-*`, …) whose declarations had been silently dying | `research/postiz/ui-research.md`, `docs/evidence/postiz-analytics.png` / `-dark.png` |
| UI type and elevation | 24/32 title, 16/24 section, 14/20 body, 12/18 hint; 4px grid; cards 12 radius plus one raised shadow, inputs 8, pills 999; status = dot + text + tint (never colour alone); focus ring 2px/2px offset; reduced-motion fully degraded | walkthrough screenshots (light/dark), `tests/rules.spec.ts` |
| UI week board (round 18) | The calendar gains a list/week switch: seven columns for seven days (UTC Monday first), cards ordered by publish moment inside each with a state-coloured left bar and the time, and a card opens the same detail; prev/next/this week, today highlighted; `mode` and `week` live in the URL | `docs/evidence/postiz-week.png`, `tests/week.spec.ts` (6) |
| UI drag-reschedule (round 19, PG5) | A week card can be dragged onto another column to reschedule: the time of day is kept, the gateway really reschedules, and the card lands in the target column; with the call blocked the failure shows in place and the card stays put (falls back); at 900px the drag still works; dragging published content opens the reschedule dialog instead (republishing must be ticked), so a drag never silently re-delivers | `verify-week-drag.mjs` 8/8, `docs/evidence/postiz-week-drag.png` |
| UI metrics empty state and the review loop (round 28) | (1) An empty series renders as a title + reason + troubleshooting steps, and a successful read shows "Read at 08:05 (your local time)"; (2) the bilingual review document `docs/postiz-ui-review.md` / `.cn.md` collects the nine screenshots, per-screen review findings and changes, and the walkthrough index, and the acceptance table links back to it — closing the design → screenshot → acceptance loop | `verify-ui-polish.mjs` 19/19, `docs/postiz-ui-review.md` || UI list groups and the week view's empty day (round 27) | (1) The list is segmented into **today / this week (next 7 days) / earlier** (the pure `listGroupsOf` has a unit lock; rows keep their original indices so arrow-key movement is unchanged); (2) an empty week column shows "free + ＋ create on this day", and clicking it opens the compose dialog **prefilled with 09:00 local on that day** (measured `2026-11-02T09:00`); (3) the board carries a standing hint: drag a card onto another day to reschedule, or use ⋯ → move to this day with a keyboard | `verify-ui-polish.mjs` 18/18, `tests/list-groups.spec.ts`, `docs/evidence/ui-review/{01,03}*.png` |
| UI media page and loading skeletons (round 26) | (1) On an asset card, delete became a corner icon (measured at the card's right edge and above its middle, with an `aria-label`), sizes read in a human unit (1024 → `1.0 KB`, `formatBytes` has a unit lock), and the ingest form says plainly that it records metadata only (name/type/size); (2) the empty state is now a title + a sentence + steps; (3) the loading state of the list, metrics and media is now **skeleton blocks** (with `/media` delayed, three skeleton cards were measured on screen) | `verify-media.mjs` 10/10, `tests/format-bytes.spec.ts`, `docs/evidence/postiz-media.png` |
| UI settings cards and dark layering (round 25) | (1) The settings page's four sections are now one card each (title + one-line purpose + content), a key row shows its full hint with a "Copy / Copied" button (the clipboard content was asserted equal to the hint), and the webhook placeholder is `https://example.com/hook` (no longer a clipped sentence); (2) the dark theme lifts cards one layer (`layer-2`), strengthens hairlines and brightens tertiary text — measured card `rgb(44,44,46)` against page `rgb(21,21,23)`, Δ23 | `verify-settings.mjs` 8/8, `docs/evidence/postiz-settings.png`, `postiz-settings-dark.png`, `ui-review/07-settings.png`, `08-calendar-dark.png` |
| UI density and action hierarchy (round 24) | (1) The three-step guide folds (open by default for a newcomer, the fold is kept in local storage and survives a reload), so a daily user no longer scrolls past the tutorial; (2) list rows now lead with the **body** (14px/600) and demote the moment and state to a second line; (3) the detail's actions are split: reschedule owns the primary row, delete sits below a divider in the danger colour (`rgb(236,19,19)`) and still asks twice; (4) the metrics page draws a **real SVG line** (7 points) with a direction sign (↑/↓/→, never colour alone), says "vs the previous N days", and drops the table that repeated the KPIs | `verify-ui-polish.mjs` 14/14, `docs/evidence/postiz-polish.png`, `ui-review/{01,02,05}*.png` |
| UI local time and the compose dialog (round 23) | (1) The list, detail and week cards all read **local time**: relative wording (Today 18:42 / Tomorrow 09:00 / Friday 09:00) with UTC on the second line (the detail also names the zone); the week board groups by **local day** and a drag keeps the local time of day; (2) the compose body is 178px tall and the publish moment became a local `datetime-local` picker plus quick chips (in an hour / tomorrow 9 / next Monday 9), with a note naming both the local zone and the UTC the gateway receives — no more typing ISO | `verify-compose.mjs` 10/10, `tests/time-local.spec.ts` (7), `tests/week.spec.ts`, `docs/evidence/ui-review/{01,02,04}*.png` |
| UI review fixes (round 22) | (1) The week view's detail became a **floating panel**, so the seven columns are no longer squeezed (measured ≥ 148px per column; the old side-by-side detail crushed them to ~95px and broke words one character per line); (2) the detail's release link now renders as a clickable "Open the post ↗" (an empty value renders no row at all, so no label-without-value lines); (3) the media list filters soft-deleted assets on the server (`listMediaOf` with a unit lock) and no longer prints a placeholder alt | `verify-week-drag.mjs` 12/12, `docs/evidence/ui-review/03-week-view.png`, `02-calendar-detail.png`, `06-media.png` |
| UI delete content (round 21) | The detail card gains "Delete this content": one click expands a confirmation strip that says a post already published on the platform is not withdrawn and the history stays; confirming calls `POST /postiz/api/post-delete`, soft-deletes the whole group, cancels its jobs, removes it from the list, closes the detail and leaves an "Deleted — the history is still kept" note; deleting the same group again answers 404 `POST_NOT_FOUND`, and a missing `rootPostId` answers 422 `VALIDATION_FAILED` (not a 500) | `verify-delete.mjs` 8/8, `docs/evidence/postiz-detail-delete.png` |
| UI narrow window and stability (round 20) | At 900px the board keeps seven columns, scrolls horizontally, and the page does not overflow; rescheduling at that width is verified through the card menu (Playwright's synthetic drag occasionally fails to deliver a drop after a viewport change, while desktop drag has its own assertions); the real crash root cause is recorded: concurrent instance startups time out on the `.credentials.yaml` write lock and the startup fails — clearing the stale `.lock` and keeping one instance makes it stable | `verify-week-drag.mjs` 9/9 |
| UI keyboard path (round 20) | Every week card offers "move to this day": Tab to the button, Enter to expand the seven days, Enter to pick one — the same handler a drag uses (time of day kept; published content opens the reschedule dialog); the current day is disabled; a keyboard move never re-delivers published content | `verify-week-keyboard.mjs` 9/9, `docs/evidence/postiz-week-keyboard.png` |
| UI media cards | The media page moves from a table to a card grid: name, type (image/video), size, date, status badge, delete; the ingest form stays | `docs/evidence/postiz-media.png` |
| UI metrics KPIs | One KPI card per metric (latest value, change, a CSS-only mini bar chart) with the table as the drill-down; no chart library | `docs/evidence/postiz-analytics.png` |
| PG page inventory | Every page of pages.md exists on the host: calendar, post, analytics, media, settings, preview, billing and agent (eight `/apps/postiz/*` pages, each mounting its tool group and its first-screen real body) | `tests/composition.spec.ts` |
| PG panel's four pages | The panel's four pages (calendar, metrics, media, settings) each carry a hint, the four states and real data; metrics shows the series and its change with an honest empty state; media shows the roster, processing states, ingest and soft delete; settings has four independent sections (channels and quota, members, API keys, webhooks) | walkthrough 11/11, `docs/evidence/postiz-pages.png` |
| PG1 URL state restore | Tab, channel, days, page and state filter all live in the query string; an illegal value falls back and is corrected; a reload restores the same view; a filter change resets the page while a search keystroke does not | `tests/view-state.spec.ts` (7), walkthrough "a reload restores the same tab" |
| PG2 back and forward | A tab or filter change pushes, the search replaces; going back returns to the previous tab (measured by the walkthrough) | walkthrough "back restores the previous tab" |
| PG3 offline metrics page | With `/postiz/api/analytics` blocked the metrics page shows a failure (a readable sentence) instead of hanging, and keeps the channel and range | walkthrough "a broken metrics read shows a failure" |
| PG4 read-only by role | This deployment is single-organization with no platform-operator role: the billing page and the settings sections are refused or allowed by the gateway, and the "member read-only" matrix is not implemented | recorded deviation (no role principal) |
| UX1 self-explanatory onboarding (round 15) | The header states what the page does and the three steps (connect a channel → write content and pick a moment → it publishes on time), each section carries a title and a hint (content groups / channels and quota), the four channel actions explain themselves on hover, the empty state repeats the same three steps, and the shortcut line is labelled | walkthrough 16/16, `docs/evidence/postiz-panel.png` |
| SY17 panel interactions | The compose dialog opens and Esc closes it; a row opens its detail and Esc closes it; the first row takes keyboard focus — the walkthrough clicks neither 新建 nor 改期, so nothing is written | walkthrough |
| SY22 panel loads cleanly | The client module registers into the real host without console errors or page errors (checked by capturing the browser console during the whole walkthrough) | walkthrough |
| G1 generation stream | With quota, `POST /postiz/api/assistant/generate` streams chunks, one candidate per variant and a closing `done`, then the usage of this period grows by the candidate count | `tests/assistant.spec.ts`, real node |
| G2 exhausted quota | With the period's usage at the cap the stream answers a single `error` event (`AI_QUOTA_EXCEEDED`) and ends — no candidate, no usage growth | `tests/assistant.spec.ts` |
| G3 broken model | A model that fails ends the stream as an `error` event (`GENERATION_FAILED`) and is logged; the iteration terminates instead of hanging | `tests/assistant.spec.ts` |
| G4 generated content is reviewed | An over-long generated candidate submitted through the normal path is refused by the same review (`VALIDATION_FAILED`) and never lands or queues | `tests/assistant.spec.ts` |
| Generation principal guard | A request without an organization is refused loudly **before** usage is written; a usage row with an empty principal made the storage domain refuse to open at the next boot (found on the real node, fixed, regression-locked) | `tests/assistant.spec.ts` |
| W1 seat cap | A single-person tier refuses the second invitation with `QUOTA_EXCEEDED` and the member list stays unchanged; a disabled member stops holding a seat; a team tier invites and sends the invitation mail | `tests/workspace.spec.ts`, real node (seat refusal observed on the STANDARD default before the effective-plan fix) |
| W2 duplicate invitation | Inviting an email already in the organization answers a conflict carrying its current state (e.g. `INVITED`) and adds no second membership row; the email is compared case-insensitively | `tests/workspace.spec.ts`, real node |
| W4 comment anchors | A comment anchored to a body slice stays visible after the body is rewritten and its anchor is marked `invalid` with the current slice for comparison; an anchor whose quote does not match the body is refused up front; a comment without an anchor answers `none`; resolve/reopen keeps the comment listed | `tests/workspace.spec.ts` |
| W3 organization switch | not implemented | This deployment is single-organization (`main`): there is no membership principal to switch. Recorded as a deviation rather than faked. |
| T1 feed rule creates one group per entry | One run over a feed with two entries creates two content groups, schedules them by the rule (the next suggested slot or now) and records both entry ids; auto-published content carries `creationMethod: AUTOPOST` | `tests/automation.spec.ts`, real node |
| T2 a second run skips known entries | The same feed again creates nothing and answers the skipped entry ids; a different rule still publishes its own entries (seen is per rule) | `tests/automation.spec.ts`, real node |
| Feed failure / review refusal | An unreachable feed records `lastError` and waits for the next round; a submission refused by the review does **not** mark the entry seen (so the next round retries) and folds the per-channel rejection lines into `lastError` | `tests/automation.spec.ts` |
| T5 webhook address guard | A loopback, private, link-local, `*.internal`/`*.local` or non-HTTP(S) address is refused **at save time** with a sentence naming the range; a public address still saves and dispatches | `tests/billing-guard.spec.ts`, real node |
| P2 monthly content cap | Groups (not rows) created in the current month are counted; past the tier's cap a submit is refused with `QUOTA_EXCEEDED` naming the cap, and queued content is untouched | `tests/billing-guard.spec.ts` |
| P4 self-hosted billing | With no payment credentials (`billing.mode: auto`, the default) the plan reports `ULTIMATE` and quota checks are bypassed; `configured` restores tiered enforcement | `tests/billing-guard.spec.ts`, real node |
| N1 channel metrics | The channel series answers one entry per metric with one point per day (a missing day is a zero, never a gap) and a period-over-period change; the same channel + day count yields the same series | `tests/analytics.spec.ts` |
| N2 renewal before read | A token inside the 5-minute window is renewed first (`renewed: true`); a refused renewal answers an empty series and leaves the channel `REFRESH_NEEDED` | `tests/analytics.spec.ts` |
| N3 unsupported / failed fetch | A channel without the analytics capability answers an empty series; a failed platform fetch answers empty plus a warning — a missing metric never reads as a publish failure | `tests/analytics.spec.ts` |
| N4 range handling | Days clamp into 1..90 (default 7); the change is 0 on a zero base instead of faking a percentage | `tests/analytics.spec.ts` |
| SY9 three-day live repeat chain | partially verified | The wait math, the occurrence key and the independent registration are unit-tested; a live chain needs a clock over days. |
| SY12 organization switch | not applicable yet | Single fixed organization (`main`); membership is not wired to a principal. |
| Visual browser walk-through of the panel | not verified | The loader row, the built client module and the gateway are all verified; clicking through the panel needs a browser driver or a human. |
| SY18 public API rate limit | verified on the real node | Under `/postiz/api/public/v1`: a key with `limitPerMinute: 3` answered 200 three times and then `429 RATE_LIMITED` with `retry-after: 60` and `details.retryAfterSeconds`; a second key answered 200 in the same window (per-key buckets); a revoked key answered 401; the key list returns only an 8-char hint while the store holds only SHA-256. Unit-locked in `tests/public-api.spec.ts`. |
| ~~SY18 public API rate limit~~ (old note) | | The HTTP/public API layer of the design is not built (the `/postiz/api` gateway is the panel's own face, not the public API). |
| SY19 webhook decoupling | not implemented | The webhook module is peripheral and not built. |
| SY21 e-mail notification recovery | not implemented | Only in-site task-center notices are wired. |
| SY18 public API rate limit | not implemented | The outbound/public API layer (API keys, per-key buckets, `429` + `Retry-After`) is not built; the `/postiz/api` gateway is the panel's own same-origin face and has no key identity yet. |
| SY20 media processing failure | implemented (M1–M4), verified on the real node | The media library lands the record first, stores second, processes third: a storage failure rolls the record to `error` with its reason (`M2`), a processing failure keeps the record `error` and never blocks the draft (`M3`), and only a `ready` asset may be delivered — a processing/failed/deleted/unknown reference refuses the channel with a sentence naming it (`MEDIA_INVALID`). Removal is a soft delete: published content and the platform copy are untouched (`M4`). Evidence: `tests/media.spec.ts`; real node: ingest → `processing` → `ready` (+thumbnail), submit with the asset accepted, delete → submit `422 MEDIA_INVALID … 已删除`, draft with the same reference accepted. |
| ~~SY20 media processing failure~~ (old note) | | Media rules are validated per channel (a breach refuses that channel with `MEDIA_INVALID`) and a draft still lands; the upload/processing pipeline itself (thumbnails, retries, rollback records) is not built. |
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

