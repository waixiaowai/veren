# @veren/economy-store

The economy's persistence layer: every table the design names, declared once as `@veren/orm` entities.

## When to use it

Depend on this package when an economy module (or the host plugin) needs the table shapes and the idempotency uniques that make the rules real: accounts and their balanced ledger, quests and their single settlement, listings and immutable versions, orders and licenses, craft orders, patron budgets, model usage and published parameters. It hands the entities to a `DataSource` the caller already owns — normally the one registered as `ctx.verenOrm` — so the economy never opens a second connection.

**Skip it** when you only consume the economy as a whole; depend on `@veren/economy`, which owns the service and re-exports the entities a host needs.

## What it contains

| File | Tables |
| --- | --- |
| `accounts.ts` | `economy_accounts`, `economy_transactions`, `economy_entries`, `economy_holds` |
| `quests.ts` | `economy_quests`, `economy_deliveries`, `economy_settlements` |
| `market.ts` | `economy_listings`, `economy_versions`, `economy_orders`, `economy_licenses`, `economy_consumptions` |
| `craft.ts` | `economy_crafts`, `economy_reputation`, `economy_negotiations` |
| `patron.ts` | `economy_allowances`, `economy_approvals`, `economy_usage`, `economy_parameters` |
| `columns.ts` | Shared column helpers: code/text/JSON lists, epoch-millisecond columns, numeric `bigint` readback |

## Rules it enforces

- **One row per business key.** Transaction, quest, order, craft, approval and consumption uniques are what turn a retry into the same result instead of a second effect.
- **One final settlement per quest.** The unique on `economy_settlements.quest_id` makes a duplicate notification impossible to write.
- **Versions are immutable.** No API updates a version row; a fix publishes a new version and leaves the sold one alone.
- **No identity table here.** Persons belong to `@veren/agent-person` and credentials to `@veren/auth-core`; this package stores their ids only.
- **Numbers are numbers.** Durable `bigint` columns are read back through a transformer, so VC arithmetic never runs on strings.

## Development

```bash
pnpm --filter @veren/economy-store test
pnpm --filter @veren/economy-store typecheck
pnpm --filter @veren/economy-store build
```

Source JSDoc is bilingual (Chinese/English).
