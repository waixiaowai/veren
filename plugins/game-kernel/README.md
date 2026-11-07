# @veren/game-kernel

The playable game's runnable kernel: **persistent goals, durable runs, lease-based
scheduling, restart recovery and append-only run events**. It is the first slice of
[`docs/economy`](../../docs/economy/game-economy.md) — the game's work loop must run
on real Agent execution, not on hand-filled database rows.

## Why

The old economy recorded outcomes that a caller reported. The redrawn design
requires the system to *do work*: create/restore a real agent session, deliver a
task, observe what happened, verify it, and never double-complete after a crash.
This package is the part that makes that possible without owning execution: the
host injects a `Worker` and a `Verifier`, so the kernel has no model call and no
plugin installation of its own.

## What it owns

| Unit | Responsibility |
| --- | --- |
| `Goal` | what must be true (`acceptance`), budget, stop conditions, revision |
| `Run` | one durable attempt; state, attempt, lease, session id, evidence |
| `RunEvent` | append-only transition facts (never updated) |
| `GameKernel` | activation, claim/lease, transitions, completion, verification |
| `GameKernelService` | one `ctx.gameKernel`, on the shared `ctx.verenOrm` or its own SQLite file |

Run states: `queued → leased → dispatched → observing → verifying → completed`,
plus `waiting`, `retryable`, `revising`, `stopped`, `failed`. Illegal transitions
raise `GAME_INVALID_TRANSITION`; terminal states never move again.

## Composition

```ts
import { GameKernel, openKernelDatabase } from '@veren/game-kernel'

const source = await openKernelDatabase({
  leaseMs: 60_000, maxAttempts: 3, databaseFile: 'game-kernel.sqlite', autoSync: true,
})
const kernel = new GameKernel(source, { leaseMs: 60_000, maxAttempts: 3 })

const goal = await kernel.createGoal({
  title: 'summarise the workspace', description: 'read notes and write summary.md',
  acceptance: ['summary.md exists'], createdBy: 'tester',
})
await kernel.activateGoal(goal.id)
await kernel.tick(worker) // worker creates/resumes a real Agent session
```

A restart only loses in-memory promises: `claimNextEligible()` reclaims a run whose
lease expired as a new attempt, and `complete()` is idempotent — one completion per
run even if the process died between observing and verifying.

## What it does not do

- no model call, no prompt, no tool installation;
- no money movement (budget fields are reserved for the later economy slice);
- no automatic success: verification is an injected `Verifier` (deterministic checks
  first, human acceptance otherwise).

## Test

```bash
pnpm --filter @veren/game-kernel test
```

The cases compose the same Cordis stack a deployment uses (ORM service + kernel
service over a real SQLite data source), covering exclusive leases, lease-expiry
reclaim after restart, worker-failure retries, single completion and illegal
transitions.
