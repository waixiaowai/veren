# @veren/forum-discuss

Replies, acceptance and votes — everything that happens on top of content that already exists.

## When To Use It

Depend on this package when a member replies to a topic, an article or another comment; when a question's asker accepts an answer; or when someone casts a discussion vote.

Do **not** use it to rewrite content or to decide whether a comment is allowed. Content bodies belong to `@veren/forum-publish`, and the comment gate belongs to `@veren/forum-trust` — this package only calls it.

## What It Contains

| Module | Contents |
| --- | --- |
| `comments.ts` | `writeComment` (two-level threads, counter maintenance), `deleteComment` |
| `acceptance.ts` | `acceptAnswer`, `revokeAcceptance`, `forceQuestionVerdict` |
| `votes.ts` | `castVote` with the single/multiple rules |
| `ports.ts` | `DiscussStore` — the three transactional seams |

## The Rules It Enforces

- **Acceptance is the only settlement entry.** Publishing and editing cannot pay a bounty; only `acceptAnswer` can.
- **State and ledger commit together.** "Solved but never paid" is structurally impossible.
- **A repeat acceptance is idempotent.** Accepting the same answer again returns success and pays nothing.
- **Revoking writes a reverse entry**, so a cancelled acceptance nets to zero. Replacing one answer with another reclaims the old payout before paying the new one.
- **Paying yourself is not a settlement.** When the asker accepts their own answer, no ledger entry is written.
- **Threads stop at two levels.** A reply to a reply is refused rather than silently flattened, because a thread that can go arbitrarily deep has no stable cursor.
- **A comment is never diverted to review.** It has no review queue, so the gate can only pass or reject it.
- **Repeated voting returns "already voted"**, not an error, so a front end can retry safely.

## Development

```bash
pnpm --filter @veren/forum-discuss test
pnpm --filter @veren/forum-discuss typecheck
pnpm --filter @veren/forum-discuss build
```

Source files carry bilingual (Chinese/English) JSDoc.
