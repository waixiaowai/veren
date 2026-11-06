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
| channel | `src/channel/` | the adapter registry, the built-in mock adapter, the one-time authorization state machine, the token lifecycle (renewal scan + refresh-and-retry) and the guarded state transitions. |
| authoring | `src/authoring/` | the four-item review, whole-group landing, in-place updates. |
| scheduling | `src/scheduling/` | moment semantics, slot suggestion, reschedule, repeat chains, the job registry. |
| delivery | `src/delivery/` | the job body: deliver, poll async receipts, classify failures, land outcomes, compensate. |
| billing | `src/billing/` | the plan tiers and the channel quota. |
| notify | `src/notify/` | publish success / failure / reconnect notices into the host task center. |
| http | `src/http/` | the `/postiz/api` gateway (calendar, channels, submit, reschedule, channel action/connect) the Web panel calls, plus the calendar projection it renders. |
| app | `src/app.ts`, `src/page-*.tsx`, `src/tools*.ts` | the Veren application: `/apps/postiz/calendar` and `/apps/postiz/post/:postId` pages plus the eleven `postiz__*` tools. |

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
a platform (it also injects `reject` / `timeout` / `unauthorized` / `pending`
failures for acceptance work).

A **real** platform adapter ships too: `mastodon` (Mastodon-compatible
instances). It speaks real HTTP and real OAuth, and a channel remembers the
instance it belongs to, so one adapter serves any compatible instance
(`channel.md` C7 and the instance-migration rule):

```yaml
# the deployment's application credentials (registered on the instance);
# leaving clientId empty keeps the channel unregistered — never faked
mastodon:
  clientId: '…'
  clientSecret: '…'
  redirectUri: 'https://your.host/oauth/callback'
  maxLength: 500
```

Every platform difference lives inside an adapter:

- `publish` / `comment` / `checkStatus` / `finalize` — the delivery face.
- `beginAuthorization` / `completeAuthorization` / `refresh` — the optional
  authorization hooks.
- Errors are thrown as a typed `PlatformFailure` (`unauthorized`, `rate_limited`,
  `rejected`, `unavailable`, `unknown_outcome`). Generic code classifies on that
  `kind` alone — no platform name ever appears in a generic layer. A throttle
  gets one immediate retry without touching the token; an unauthorized response
  refreshes once and retries once; a 5xx or a timeout lands the unconfirmed
  outcome and never redelivers.

Channel governance is part of this package, not of an adapter:

- **Authorization** is a one-time state bound to the organization with a
  lifetime; the state is consumed when the code is exchanged, so a replay,
  expiry or cross-organization use is refused (`OAUTH_STATE_INVALID`). The same
  platform account re-authorizes into the same record (id, slots and history
  kept; only the token swaps).
- **Quota** is a plan tier table; adding a channel past the cap is refused with
  `QUOTA_EXCEEDED`, while re-authorizing an existing channel consumes none.
- **Token renewal** scans every five minutes, renews what is about to expire and
  flips a refused renewal to `REFRESH_NEEDED` plus a reconnect notice — before a
  publish moment, never at it.
- **Runtime 401** refreshes once and retries once; a refused refresh lands
  `RECONNECT_REQUIRED` and never delivers a second time.

## Webhooks and mail (the peripheral reach)

Both are **peripheral by construction**: their work rides the same durable queue
but a failure changes only their own records — a content state is never touched.

- **Webhooks** (`set_webhook` / `list_webhooks` / `delete_webhook`): one endpoint
  per URL, subscribed to the closed event set `published` / `failed` /
  `reconnect_required`. Every delivery is a signed POST — HMAC-SHA256 over
  `${timestamp}.${body}` with `x-postiz-event`, `x-postiz-delivery`,
  `x-postiz-timestamp` and `x-postiz-signature` headers — so the receiver verifies
  it with the secret alone. A failure lands a delivery record with its reason and
  is retried by the queue; after enough consecutive failures the endpoint is
  disabled (circuit) and the reason stays on record (SY19).
- **Mail** (`set_mail_preference` / `list_mail_outbox` / `resend_mail`): the three
  mandatory kinds (published / failed / reconnect_required) are on by default and
  can be switched off per user; an outbox row records `queued` / `sent` / `failed`
  with the attempt count and the last error. A failed send never rolls the
  business back and stays resendable (SY21 / F3 / F4). The transport is an
  interface — the default logs, and a real deployment plugs in its mail service.

## The model tool face

Thirty-eight tools, all prefixed `postiz__`: four reads (`list_posts`,
`list_channels`, `post_detail`, `suggest_slot`), three writes (`submit_post`,
`reschedule_post`, `delete_post`), four channel-governance
(`connect_channel`, `finish_channel_connect`, `channel_action`,
`renew_channels`) and six peripheral (`set_webhook`, `list_webhooks`,
`delete_webhook`, `set_mail_preference`, `list_mail_outbox`, `resend_mail`) and
three API-key (`create_api_key`, `list_api_keys`, `revoke_api_key`) and five
media (`ingest_media`, `list_media`, `media_status`, `delete_media`,
`upload_ticket`) analytics (`channel_analytics`) and four feed-automation (`set_autopost_rule`,
`list_autopost_rules`, `run_autopost_rule`, `delete_autopost_rule`) and six
workspace (`list_members`, `invite_member`, `set_member_state`, `add_comment`,
`list_comments`, `resolve_comment`) and two generation (`generate_content`,
`draft_week`).
Secrets never appear in any answer.

## Generation

`assistant.md` G1–G4: `POST /postiz/api/assistant/generate` streams events as Server-Sent
Events and `generate_content` gives the model-callable equivalent.

- **Quota first**: the org's monthly candidate quota is judged before anything else;
  an exhausted quota answers one `error` event (`AI_QUOTA_EXCEEDED`) and ends.
- **The stream always closes**: a model failure ends it as an `error` event
  (`GENERATION_FAILED`) — a hanging connection is never left behind.
- **A candidate stays a candidate**: `draft_week` lands whole weeks as `draft` intent
  only, and generated text submitted through the normal path passes the same review
  (an over-long candidate is refused, never queued).
- **Two model implementations**: the default template generator answers deterministic
  candidates so the quota/close/review rules are verifiable on any deployment; a real
  model plugs in through the `AssistantModel` seam (`createLlmModel` wraps the DSH LLM
  streaming call — its output is just one more candidate).

## Workspace (members and comments)

- **Members** (`invite_member` / `list_members` / `set_member_state`): a
  single-person tier refuses a second member with `QUOTA_EXCEEDED` (the list
  stays unchanged); a duplicate email answers a conflict carrying its current
  state instead of creating a second membership; a member is **disabled, never
  deleted**, and a disabled member stops holding a seat. The invitation rides the
  existing mail outbox, so a mail failure is recorded rather than rolling the
  membership back.
- **Comments** (`add_comment` / `list_comments` / `resolve_comment`): a comment
  may be anchored to a body slice (`start` / `end` / `quote`, validated against the
  current body). When the body is later rewritten the anchor is reported
  `invalid` **and the comment stays visible**, with the current slice alongside the
  quoted one — a discussion is never lost to an edit. Resolving keeps the comment
  in the list.

**Recorded deviation:** this deployment is single-organization (`main`), so the
design's organization switch (W3) is not implemented — there is no membership
principal to switch. It is reported as a deviation rather than faked.

## Feed automation

`automation.md` T1/T2: a rule binds a feed url, the target channels and four
options; `run_autopost_rule` (or `POST /postiz/api/autopost-run`) reads the feed,
dedupes by entry id, and submits through **exactly the same review chain** a manual
submit uses — automation never bypasses the review.

- The feed reader understands RSS, Atom and JSON and normalizes all three into one
  entry shape.
- Dedupe is keyed by rule + entry id; the seen mark is written **after** a
  successful submission, so a refused submit retries on the next run instead of
  skipping the entry forever.
- A refused submit records the per-channel rejection lines in `lastError`; an
  unreachable feed records the reason and waits for the next round.
- Auto-published content carries `creationMethod: AUTOPOST`, so an audit can tell
  it from manual work.
- The feed address passes the same internal-address guard as a webhook.

## Billing and the webhook address guard

- **Monthly content cap** (`billing.md` P2): the cap counts *groups* created in
  the current month (rows of one group count once); past the tier's cap a submit
  is refused with `QUOTA_EXCEEDED` naming the cap, and queued content is
  untouched.
- **Self-hosted billing** (`billing.md` P4): `billing.mode: auto` (the default on
  a deployment without payment credentials) reports the highest tier and skips
  the quota checks; `billing.mode: configured` restores tiered enforcement with
  `billing.plan`.

```yaml
billing:
  mode: auto        # auto | configured | selfhost
  plan: STANDARD    # only meaningful with mode: configured
```

- **Webhook address guard** (`automation.md` T5): a loopback, private,
  link-local, `*.internal`/`*.local` or non-HTTP(S) endpoint is refused **at save
  time** with a sentence naming the range. An honestly recorded boundary: an
  address that only resolves into the internal network (DNS rebinding) could only
  be caught by judging the resolved address at delivery time, which this
  repository does not do yet.

## Analytics

Metrics are read on demand and never written back: `channel_analytics` (and
`GET /postiz/api/analytics?channelId=…&days=…`) answers one series per metric with
one point per day and a period-over-period change. Three rules from analytics.md
land as written:

- Metrics are read on demand — no cache, no archive, no duplicate fetch.
- A token inside the 5-minute window is renewed first (`renewed: true`); a
  refused renewal answers an empty series and leaves the channel
  `REFRESH_NEEDED`.
- A channel without the analytics capability, or a failed fetch, answers an
  empty series (plus a log) — **a missing metric is never reported as a publish
  failure**, and the empty answer is what the screen renders as its empty state.

The day range clamps into 1..90 (default 7); the trend is computed from the
series itself, and a zero base answers 0 instead of a fake percentage. Platform
fields are translated inside the adapter — generic code only knows
`label / points / percentageChange`.

## Media library

The media face follows media.md's ordering: **the record lands first, the object
second, processing third**.

- `ingest_media` registers a `processing` record, then stores the object. A
  storage failure rolls the record to `error` with the reason (never a record
  without an object); a successful store attaches the path and enqueues the
  processing pass.
- Processing (`runMediaProcessing`) turns the asset `ready` with a thumbnail, or
  marks it `error` with the reason — **the record stays**, so a failed asset is
  still visible and a draft can still be saved (M3).
- Only a `ready` asset may be delivered: the submit gate refuses a channel whose
  media is processing, failed, deleted or unknown, naming the asset
  (`MEDIA_INVALID`). Drafts skip that gate.
- Removal is a soft delete: published content and the platform copy are
  untouched (M4); later deliveries referencing it are refused with the reason.
- Embedded uploads get a short-lived one-time ticket (`upload_ticket`), kept in
  memory only — a restart invalidates every ticket, deliberately.

## Public interface (API keys + rate limit)

`/postiz/api/public/v1` is the outbound face for scripts and other programs. It
authenticates with an API key (`Authorization: Bearer pos_…`), and every answer
follows the design's shape `{ statusCode, code, message, details? }`:

| Route | Purpose |
| --- | --- |
| `GET /postiz/api/public/v1/me` | the key's principal, the org's plan and the current window usage |
| `GET /postiz/api/public/v1/posts` | the calendar rows of the key's organization |
| `GET /postiz/api/public/v1/channels` | the channels (no token) |
| `POST /postiz/api/public/v1/posts` | submit content (`type`: draft / schedule / now / update) |

Keys are minted through `create_api_key` (or `POST /postiz/api/api-key`): the
plaintext `pos_…` is returned **once**; the store keeps only its SHA-256 and an
8-char hint. Each key gets its own per-minute bucket (90 by default); over the
cap the answer is `429 RATE_LIMITED` with a `retry-after` header and
`details.retryAfterSeconds`, so one caller can never starve another key. A
revoked key authenticates as `API_KEY_REVOKED`.

## HTTP gateway

The Web panel talks to `/postiz/api` (same-origin, JSON envelope
`{ ok, data }` / `{ ok: false, error }`):

| Route | Purpose |
| --- | --- |
| `GET /postiz/api/calendar` | rows (four states + the in-flight hint), channels, quota |
| `POST /postiz/api/submit` | submit a group (draft / schedule / now / update) |
| `POST /postiz/api/reschedule` | move a root (schedule needs `republish` for a published one) |
| `POST /postiz/api/channel-action` | disable / enable / disconnect / reconnect |
| `POST /postiz/api/channel-connect` | connect a channel (folds the two-step authorization into one browser call) |

Secret fields (tokens, refresh tokens) never appear in any of these answers.

## Package layout

- `src/index.ts` — the plugin entry: opens the domain, assembles the faces, opens
  the delivery queue, registers the app/tools/pages, starts the pump and sweep,
  and mounts the gateway.
- `src/runtime.ts` — the assembled face set (the store, the registry, the bound
  submit / schedule / delete / channel-governance closures).
- `src/config.ts` — `@deepseek-ai/schemastery` config: sweep grace window, sweep
  cadence, pump kick cadence.
- `src/http/` — the gateway (routes, envelope, calendar projection, mounting).
- `src/channel/` — the adapter contract, the mock, authorization, governance,
  the outward projection.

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
