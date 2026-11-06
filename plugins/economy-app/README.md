# @veren/economy-app

The economy application: one Veren application over `@veren/economy`, ten pages under `/apps/economy/...`, and 28 page-scoped `economy__*` model tools.

## When to use it

Use it when a DSH deployment already runs `@veren/economy` (the service behind `ctx.economy`) and the economy should be reachable as a product: users open the pages, and each page session carries exactly the tools its page needs. The app never writes the tables itself — every read and write goes through the economy service face passed in at assembly, and the acting person always comes from the page session.

**Skip it** when the service alone is enough — headless deployments, service-level tests, or another UI that already owns these pages. Installing this package is what turns the economy into an application; without it the service still works but there are no pages and no page tools.

## What it registers

One `ctx.effect` owns the whole wiring: the application definition → ten pages → the page runtime binding. Any failing step rolls the finished ones back in reverse, so there is never a half-wired "app present, pages missing" state; disposing the plugin unwinds pages → definition in reverse.

| Element | Value |
| --- | --- |
| App id | `economy` |
| Entry page | `home` (`/apps/economy/`) |
| Tool prefix | `economy` (full names `economy__<local>`) |
| Pages | 10 (P-HOME … P-POLICY) |
| Page-scoped tools | 28 local names (unique, ≤24 chars each) |
| Service injects | `apps`, `pageRegistry`, `economy` |

## Page matrix

Every page is a module-level `PageFC` rendered exactly once on the page session's real Agent. The body is the open-time static frame (title, purpose, mounted tools, actor state, the four-state legend); the first-screen read is the body's own lifecycle — an effect starts it and the result rides `agent.followup` as one message. Nothing is fetched by the host, and the frame never pretends the data already arrived.

| Page | URL | Read | Writes | Tools mounted |
| --- | --- | --- | --- | --- |
| P-HOME | `/apps/economy/` | health, budget | no | `list_quests`, `get_health`, `get_budget` |
| P-QUEST | `/apps/economy/quests/` | quest list (optional `?status=`) | yes | `list_quests`, `publish_quest`, `open_quest` |
| P-QUEST-DETAIL | `/apps/economy/quests/:questId` | quest, delivery, settlement | yes | `get_page_quest`, `claim_page_quest`, `submit_delivery`, `settle_page_quest`, `cancel_page_quest`, `propose_change` |
| P-MARKET | `/apps/economy/market/` | catalog + price reference (optional `?kind=`, `?text=`) | yes | `search_market`, `quote_listing`, `buy_listing` |
| P-ASSET | `/apps/economy/assets/:assetId` | one asset, quote, price reference | yes | `get_asset`, `quote_listing`, `buy_listing` |
| P-CRAFT | `/apps/economy/craft/` | own craft orders + review fee | yes | `create_craft`, `fund_craft`, `advance_craft`, `review_craft`, `list_crafts` |
| P-INVENTORY | `/apps/economy/inventory/` | licenses, produced assets, mount note | yes | `list_licenses`, `consume_license`, `list_crafts`, `get_budget` |
| P-WALLET | `/apps/economy/wallet/` | budget, balance, usage, parameters | yes | `get_budget`, `set_allowance`, `fund_person`, `record_usage` |
| P-FORUM | `/apps/economy/discussions/` | referenced quest/listing (`?referenceKind=&referenceId=`) | yes | `propose_change`, `decide_proposal`, `apply_proposal` |
| P-POLICY | `/apps/economy/policy/` | aggregate health + published parameters | no | `get_health`, `get_parameters` |

## Tool matrix

Tools are built per page, not globally: the acting person (`personId` / `controllerId`) rides into the tool definition from the page session, so "whose money moves" cannot be forged — it is not a parameter. A write tool without an actor refuses with `ECON_FORBIDDEN` and never calls the service. A structured `EconomyError` keeps its code (`ECON_*`); any other exception folds into the app's stable `economy/tool-failed`.

### Quests

| Local tool | Page | What it does | Service method |
| --- | --- | --- | --- |
| `list_quests` | home, quests | read-only inventory, optional status filter | `quests.list` |
| `publish_quest` | quests | escrow the reward and publish, idempotent by key | `quests.publish` |
| `open_quest` | quests | open the detail page with the actor carried in the URL | `pageRegistry.openUrl` |
| `get_page_quest` | quest | this page's quest facts (no arguments) | `quests.read` (+ delivery/settlement) |
| `claim_page_quest` | quest | claim this page's quest as the page actor | `quests.claim` |
| `submit_delivery` | quest | submit the delivery (claimant only) | `quests.submit` |
| `settle_page_quest` | quest | decide as an independent reviewer | `quests.settle` |
| `cancel_page_quest` | quest | publisher cancels and the escrow is refunded | `quests.cancel` |

### Market

| Local tool | Page | What it does | Service method |
| --- | --- | --- | --- |
| `search_market` | market | read-only catalog search by kind/text | `market.search` |
| `quote_listing` | market, asset | quote with author price, fee and total | `market.quote` |
| `buy_listing` | market, asset | buy only after `expected_total` matches (else `ECON_PRICE_STALE`, no charge) | `market.quote` + `market.buy` |
| `get_asset` | asset | one asset: license terms, uses, version, dependencies, total | `market.search` + `market.quote` |

### Production and rights

| Local tool | Page | What it does | Service method |
| --- | --- | --- | --- |
| `create_craft` | craft | create a draft (free), idempotent by key | `crafts.create` |
| `fund_craft` | craft | pay the non-refundable review fee | `crafts.fund` |
| `advance_craft` | craft | author advances funded→testing→review | `crafts.advance` |
| `review_craft` | craft | independent review; approve publishes an immutable version | `crafts.review` |
| `list_crafts` | craft, inventory | the actor's own production orders | `crafts.list` |
| `list_licenses` | inventory | the actor's licenses and remaining uses | `rights.list` |
| `consume_license` | inventory | consume one use, idempotent by execution id | `rights.consume` |

### Wallet and governance

| Local tool | Page | What it does | Service method |
| --- | --- | --- | --- |
| `get_budget` | home, inventory, wallet | balance, both limit kinds and usage | `patron.budget` + `ledger.balance` |
| `set_allowance` | wallet | the page actor (the granting user) sets VC and token limits | `patron.setAllowance` |
| `fund_person` | wallet | transfer VC from the page actor to a person | `patron.fund` |
| `record_usage` | wallet | record one token aggregate; unreported stays unreported | `patron.recordUsage` |
| `propose_change` | forum, quest | record a proposal against one revision (no money moves) | `social.propose` |
| `decide_proposal` | forum | the counterparty accepts/rejects | `social.decide` |
| `apply_proposal` | forum | apply an accepted proposal, writing the new revision | `social.apply` |
| `get_health` | home, policy | aggregate health, no private flows | `policy.health` |
| `get_parameters` | policy | newest published parameters | `policy.parameters` |

## The acting person

A page session supplies the actor through the URL query string: `?personId=<id>&controllerId=<id>`. Pages state the actor's presence honestly; a page that needs one and lacks it renders `unavailable` instead of inventing data. `open_quest` carries the actor into the newly opened detail page URL, so a user flow keeps its identity without a second prompt. No tool accepts `personId`, `controllerId` or `payer_id` as an argument.

A production deployment that can resolve a session to a person should extend this resolution (the app currently treats the URL as the page session's identity source); the actor is wired through one function (`actorFromParams` in `src/runtime.ts`).

## Four states

One-shot bodies cannot show a loading state, so the read paths distinguish the honest cases instead:

- **ready** — data rows are rendered.
- **no data** — nothing exists yet; the text names the creation entrance.
- **filter matched nothing** — a filter is active and nothing matched; clearing it retries (kept apart from "no data").
- **unavailable** — this section cannot answer (no actor supplied, no mount list, usage unreported); other sections still read.
- **failed** — the read failed and the reason (with the stable code when there is one) is returned as text; filters are kept.

## Development

```bash
pnpm install --filter @veren/economy-app --ignore-scripts
pnpm --filter @veren/economy-app typecheck
pnpm --filter @veren/economy-app test
pnpm --filter @veren/economy-app build
```

Type checking and building read `@veren/economy`'s built declarations, so build the service package first when its API changed:

```bash
pnpm --filter @veren/economy build
```

Tests run on a fake service face (`tests/helpers/fake-economy.ts`) — no database, no ORM; every row factory derives from the app's real exported row types, so a backend entity change fails type checking instead of drifting silently. The suite covers registration order and rollback, tool-name uniqueness, each page's body/tool face/instructions agreement, the four-state texts, every tool's happy path and the structured refusals (missing actor, service code passthrough, stale quote charging nothing, unknown exception folding).

## Layout

| File | Responsibility |
| --- | --- |
| `src/index.ts` | plugin entry: config, injects, one-effect wiring |
| `src/definition.ts` | app identity, ten page URLs, catalog definition |
| `src/app-host.ts` | registration host seam, definition → pages assembly, reverse rollback |
| `src/economy-face.ts` | explicit service-face construction and runtime |
| `src/runtime.ts` | assembly slot, full tool names, first-screen delivery, actor parsing |
| `src/text.ts` | Markdown helpers, VC/token formatting, four-state wording |
| `src/read.ts` | value-or-failure read folding |
| `src/tool-kit.ts`, `src/tool-result.ts` | output contract and outcome normalization |
| `src/views-*.ts` | each face's model-readable read body |
| `src/pages-*.tsx` | the ten module-level page components and their contract faces |
| `src/tools*.ts` | the 28 tool builders and the per-page matrix |
