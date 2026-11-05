# @veren/forum-growth

Behaviour in, progress and rewards out: the module that turns what a member did into tasks, points, experience, levels and badges.

## When To Use It

Depend on this package when one domain event (a topic published, a comment written, a like cast, a check-in, an accepted answer) must advance the tasks it satisfies and pay out whatever those tasks grant.

Do **not** use it to change content. Growth only consumes events and configuration; its only inputs are a member id and an event type, and its only outputs go through `GrowthStore`.

## What It Contains

| Module | Contents |
| --- | --- |
| `engine.ts` | `GrowthEngine.handleEvent` — advance every task for one event, and report what happened per task |
| `levels.ts` | `levelFor`, `levelProgressOf`, `crossedMilestone`: levels are derived from experience, never incremented |
| `ports.ts` | `GrowthStore` (tasks, progress, completion, levels) and the record shapes |

## The Rules It Enforces

- **Progress and reward live or die together.** The store commits the progress advance, the completion record, the points, the experience, the badge and the new level in one call — "完成记录已写、奖励未发" is structurally impossible.
- **Idempotency is the completion record's unique key**, not an application-level check. A replayed event reports `duplicate` and pays nothing.
- **A level is derived.** Editing the thresholds re-answers every member's level on the next read; it is never accumulated in place.
- **The period cap is respected before the reward is computed**, so a capped task does not even advance.
- **A failing task never throws.** The event has already happened; reward failures must not undo content. They are reported as `failed` and the other tasks still run.

## Development

```bash
pnpm --filter @veren/forum-growth test
pnpm --filter @veren/forum-growth typecheck
pnpm --filter @veren/forum-growth build
```

Source files carry bilingual (Chinese/English) JSDoc.
