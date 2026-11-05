# @veren/forum-trust

The judge that stands between a write and the public surface, plus the human moderation that follows it.

## When To Use It

Depend on this package when content must be **admitted before it becomes public**: the moderation gate that answers pass / review / reject, the forbidden-word matcher, the sliding-window rate limiter, report intake and verdicts, and member mutes with their audit trail.

Do **not** use it to change content state. The gate returns a decision; the content module applies it. Trust never rewrites a body and never defines a reward.

## What It Contains

| Module | Contents |
| --- | --- |
| `admission.ts` | `ModerationGate`: `evaluatePublish` and `evaluateComment`, returning `pass` / `review` / `reject` |
| `forbidden-words.ts` | `compileWordList` (plain words and regex, malformed patterns reported not thrown) and `matchFields` |
| `rate-limit.ts` | `RateLimiter` sliding window plus the per-kind, per-scope rule shape |
| `moderation.ts` | `submitReport`, `judgeReport`, `muteMember`, `unmuteMember`, `reportCounts` |

## The Rules It Enforces

- **The check order is not interchangeable.** Mailbox threshold → captcha → global review → forbidden words → member limit → IP limit. Checking throttling first would leak the thresholds to an unverified member.
- **IP throttling only ever rejects.** An IP cannot appeal, so diverting it to review would fill the queue with collateral.
- **Comments are never diverted to review.** They have no review queue, so a rejection is a rejection — otherwise the site creates content nobody can act on.
- **A report never moves content.** Only an administrator disposes of content; a malicious report must not be able to take it down.
- **A mute is never untraceable.** The disposition and its audit entry commit in one call; a permanent mute needs the stronger permission code.

## Development

```bash
pnpm --filter @veren/forum-trust test
pnpm --filter @veren/forum-trust typecheck
pnpm --filter @veren/forum-trust build
```

Source files carry bilingual (Chinese/English) JSDoc.
