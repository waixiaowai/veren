# @veren/economy-domain

The ecosystem's pure vocabulary and rules: no Cordis, no storage, no clocks.

## When to use it

Depend on this package when you implement one economy module (ledger, quest, settlement, market, rights, craft, catalog, mount, policy, patron, social) and need the shared vocabulary: branded ids, the stable error table, the four state machines, integer VC arithmetic and the ledger invariants. Every rule here is a pure function, so each is unit-testable without a database, a host or a clock.

**Skip it** when you consume the economy as a whole — depend on `@veren/economy`, which re-exports what a host needs and hides which type belongs to which module.

## What it contains

| Module | Content |
| --- | --- |
| `ids.ts` | Branded ids (`AccountId`, `QuestId`, `OrderId`, `LicenseId` …) and closed sets: asset kinds, hold purposes, budget periods |
| `amount.ts` | Integer VC arithmetic: legality, basis-point fees rounded up, exact charges, overflow refusal |
| `errors.ts` | The complete error table from `errors.md`, `EconomyError`, code lookup and retryability |
| `states.ts` | Quest, order, craft and license transition tables plus final/editable predicates |
| `ledger.ts` | The five balance operations, balance assertions, transaction balance and supply conservation |
| `access.ts` | Party/controller predicates: edit, cancel, deliver, review-conflict, license usability, allowance decisions |
| `usage.ts` | The four model-token buckets, aggregation that keeps "unreported" separate, budget checks |

## Rules it enforces

- **Codes are strings, copy is not an interface.** Clients branch on `error.code`; `error.message` is localised text and never parsed.
- **Closed sets cannot drift.** Each enum is an `as const` tuple and the member type is derived from it.
- **Terminal means terminal.** A missing edge in a transition table is an illegal transition returning `ECON_STATE_CONFLICT`.
- **Cordis, storage and clocks are absent.** That absence is what makes the rules testable on their own.

## Development

```bash
pnpm --filter @veren/economy-domain test
pnpm --filter @veren/economy-domain typecheck
pnpm --filter @veren/economy-domain build
```

Source JSDoc is bilingual (Chinese/English), including the module header and every export.
