# @veren/forum-engage

The lightweight relations between members and content: likes, favorites, follows and check-ins.

## When To Use It

Depend on this package when a member reacts to content or to another member, checks in for the day, or when a newly published item must reach its author's followers.

Do **not** use it for content facts or rewards. Engagement holds no content and computes no reward; it emits what changed so the caller can notify and grow.

## What It Contains

| Module | Contents |
| --- | --- |
| `reactions.ts` | `like`, `unlike`, `favorite`, `unfavorite`, `follow`, `unfollow`, `checkIn`, `fanOutToFollowers`, plus `checkedInToday` / `streakAlive` for the panel |
| `ports.ts` | `EngageStore` and the result shapes |

## The Rules It Enforces

- **A repeated action succeeds with no effect.** Liking, favoriting or following twice is not an error — it is a no-op — so a client can retry blindly after a timeout.
- **The relationship and its counter commit together**, so a count can never drift from the rows behind it.
- **A check-in is the one action that fails on repeat**, because "already checked in" is information the member needs.
- **A streak is derived from yesterday's row**, not from a stored counter, so a member who missed a day restarts at one without any nightly job.
- **Following yourself is refused.** It would inflate a follower count with one click.
- **The feed is a projection.** A fan-out failure is swallowed: a stale timeline must never cost the author their topic.

## Development

```bash
pnpm --filter @veren/forum-engage test
pnpm --filter @veren/forum-engage typecheck
pnpm --filter @veren/forum-engage build
```

Source files carry bilingual (Chinese/English) JSDoc.
