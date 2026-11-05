# @veren/forum-domain

The forum's fixed vocabulary and rules, shared by every other `@veren/forum-*` package.

## When To Use It

Depend on this package when you are building one of the forum's modules (account, publish, discuss, trust, growth, engage, notify, discover, media, console, bootstrap) and need the site's shared vocabulary: branded identifiers, the error-code table, the content/question/report state machines, and the entity shapes those modules exchange.

Do **not** depend on it from outside the forum: consumers should use `@veren/forum`, which re-exports what a host needs and hides which module owns which type.

## What It Contains

| Module | Contents |
| --- | --- |
| `ids.ts` | Branded identifiers (`MemberId`, `TopicId`, `CommentId`, …) and the value vocabulary: content kinds, entity kinds, sort orders |
| `errors.ts` | The complete error table (`0`, `-1`, `1`, `2`, `1000`–`1004`) and `ForumError`, the one structured error every operation fails with |
| `states.ts` | Content, question and report transition tables as code, plus the derived-expiry rule |
| `entities.ts` | Records transcribed from the data dictionary: member, token, role, category, topic, article, comment, vote, attachment, message, report, task, badge, level and the ledgers |
| `index.ts` | Points arithmetic (`applyScoreDelta`) and period keys (`periodKeyOf`, `dayNameOf`) |

## Design Rules It Enforces

- **Codes are numbers, copy is not.** A client branches on `error.code`; `error.message` is already localised and is never parsed.
- **Closed sets cannot drift.** Every enum is an `as const` tuple whose member type is derived, so a value list and its type can never disagree.
- **Illegal transitions are refused with the prescribed code**, not with a new one: an existing edge taken by a forbidden actor yields `2`, a nonexistent edge yields `-1` with a reason.
- **Nothing here touches Cordis, storage, or a clock.** Every rule is a pure function, so it is unit-testable without any of them.

## Development

```bash
pnpm --filter @veren/forum-domain test
pnpm --filter @veren/forum-domain typecheck
pnpm --filter @veren/forum-domain build
```

Source files carry bilingual (Chinese/English) JSDoc; that convention is what the module headers and every exported symbol follow.
