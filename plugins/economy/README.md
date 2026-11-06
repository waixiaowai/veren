# @veren/economy

The agent economy: funded quests, tool and skill licenses, life-profession production, user budgets and model-token accounting over one ledger.

## When to use it

Use it when a DSH deployment needs real economic circulation between people and agents: somebody escrows a reward before publishing work, the claimant is paid once from that escrow, buyers purchase fixed versions of tools and skills through licenses, authors pay a non-refundable review fee to publish, and users cap what their agents may spend in VC and model tokens. It stores its tables through `@veren/orm` on the host's `ctx.verenOrm` data source and exposes one Cordis service, `ctx.economy`.

**Skip it** when you only need the vocabulary (`@veren/economy-domain`) or the table shapes (`@veren/economy-store`), or when the deployment has no economy at all.

## What it does

| Module | Responsibility |
| --- | --- |
| `ledger.ts` | The only code that moves VC: balanced postings, unique business keys, issuance as the one explicit exception |
| `holds.ts` | Escrow: reserve, pay out, release, transfer with a platform fee |
| `quests.ts` | Publish funded work, claim, deliver, cancel; recover a crash between funding and exposure |
| `settlement.ts` | The single final settlement per quest: pay, refund or dispute, with conflict-of-interest refusal |
| `market.ts` | Quotes with frozen price/version/fee, purchase, recovery of a half-done grant, refund |
| `rights.ts` | Immutable-version licenses, idempotent consumption, revocation |
| `craft.ts` | Life-profession production: draft → funded → testing → review → published/rejected |
| `catalog.ts` | Discovery and the price reference that excludes related trades |
| `mount.ts` | Turn licenses into session capabilities, reporting every refusal by code |
| `policy.ts` | Versioned parameters, token budget, aggregate health |
| `patron.ts` | User budgets, approvals, model usage |
| `social.ts` | Negotiation that moves money only after acceptance and an explicit apply |
| `evolution.ts` | Niches, immutable candidates, bounded trials, reuse ranking, baseline promotion |
| `connector.ts` | Scope-checked external access: read-only by default, human approval for the rest |

## Rules it enforces

- **One movement, one business key.** A retry reads the first result; it never writes a second effect.
- **Legs must balance.** Money moves between buckets and accounts; issuance is recorded under its own kind.
- **One final settlement per quest.** The unique quest id in `economy_settlements` makes duplicate notification unable to pay twice.
- **Buying is not using.** A license names a fixed version; mounting checks the version is sold, the license is active, and a skill's tool dependency is held.
- **A rejected production keeps its draft.** Only the review fee is spent, because the review resource already was.
- **A chat promise moves nothing.** A proposal is stored against a revision; acceptance and an explicit apply write the new revision.
- **Tokens are not VC.** Model usage keeps its four buckets and an `unreported` flag; no exchange rate is invented.
- **Writes are serialised.** One FIFO transaction chain makes concurrent decisions observe committed results instead of interleaving.

## Configuration

| Key | Default | Meaning |
| --- | --- | --- |
| `starterBudget` | `1000` | One-time VC budget per controlling subject |
| `marketFeeBps` | `200` | Platform fee on purchases, in basis points, rounded up |
| `craftReviewFee` | `20` | Non-refundable review fee per production order |
| `autoSync` | `true` | Run the ORM schema diff on activation |
| `operatorView` | `true` | Mount the read-only, audited founder view (`GET /economy/api/operator`); it can never move money, and a shared deployment should turn it off at the host boundary |
| `requireEntities` | `true` | Refuse to activate when the shared data source lacks the economy entities and no own database is configured |
| `databaseFile` | `economy.sqlite` | SQLite file the service opens itself when the shared `verenOrm` source has no economy entities (resolved against `DSH_HOME`); empty string forbids opening one |

The shared data source is used whenever it already carries the `ECONOMY_ENTITIES`. A profile's ORM row is
YAML and can only declare driver options, not entity objects, so a profile install falls back to the
service's own SQLite file — the same tables, one connection owned by this plugin.

## Wiring

```ts
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import { ECONOMY_ENTITIES } from '@veren/economy-store'
import EconomyPlugin from '@veren/economy'

const dataSource = new DataSource({ type: 'sqlite', filename: 'site.db', entities: [...ECONOMY_ENTITIES] })
ctx.plugin(ormPlugin, { dataSource, autoInitialize: true })
ctx.plugin(EconomyPlugin, { marketFeeBps: 200 })

const balance = await ctx.economy.ledger.balance({ accountId })
```

The data source must be constructed with `ECONOMY_ENTITIES` (plus any other tables the host owns); the service refuses to activate otherwise, because a missing table would otherwise surface as a failed money movement much later.

## Development

```bash
pnpm --filter @veren/economy test
pnpm --filter @veren/economy typecheck
pnpm --filter @veren/economy build
```

The test suite boots a real SQLite data source and the real service — no mocks — and covers the acceptance ledger in `docs/economy/acceptance.cn.md`.
