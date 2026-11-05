# @veren/forum-console

The operator's view over rules that live elsewhere — and the audit trail that proves what happened.

## When To Use It

Depend on this package when an administrator opens the overview, pages any management table, triggers a sensitive operation that must be recorded, or runs a batch action.

Do **not** use it to implement a business rule. The console owns exactly three things: a read-only aggregation, one pagination protocol, and an append-only audit trail. Every mutation an operator triggers is delegated to the owning module, so approving from the console and approving from the site run the same code.

## What It Contains

| Module | Contents |
| --- | --- |
| `list.ts` | `listPage` (permission check plus normalisation), `normalizePage`, `viewCodeOf` |
| `audit.ts` | `audit` (append-only), `runBatch` (per-item results), `batchSucceeded` |
| `index.ts` | `overview` |
| `ports.ts` | `ConsoleStore`, `PageQuery`, `PageResult`, `OverviewMetrics` |

## The Rules It Enforces

- **The console never owns a second copy of a business rule.** It reads and it reports; it delegates.
- **One pagination semantic for every table**, with the page size clamped at `100` — an over-large request still returns correct paging information rather than an error.
- **The one rule the console may own is "who may look."** The read code is derived as `dashboard.<resource>.view`, so adding a resource means registering it in `@veren/forum-access`, not here.
- **A sensitive write always leaves a trace.** `audit` can only append — an audit trail that can be edited is not one.
- **A batch reports every item.** One failure never aborts the run, because the operator asked for twelve bans and must learn which eleven happened.

## Development

```bash
pnpm --filter @veren/forum-console test
pnpm --filter @veren/forum-console typecheck
pnpm --filter @veren/forum-console build
```

Source files carry bilingual (Chinese/English) JSDoc.
