# @veren/forum-notify

Turning what happened into something a member can read — and failing without anyone noticing.

## When To Use It

Depend on this package when something that already happened must reach a member: an in-site message, an e-mail, or both, depending on what the operator has switched on for that kind of notice.

Do **not** use it to decide whether the event should have happened. Notify owns受众、渠道与投递记录; the business module owns the event.

## What It Contains

| Module | Contents |
| --- | --- |
| `send.ts` | `sendNotice` — channel selection, throttle, failure isolation |
| `links.ts` | `detailPathOf` — the detail link derived from the message type, once |
| `inbox.ts` | `unreadCount`, `messagePage`, `markAllRead` |
| `ports.ts` | `NotifyStore`, `MailTransport`, `ThrottleStore` |

## The Rules It Enforces

- **Failure never reaches the caller.** `sendNotice` does not rethrow: the in-site write and the delivery-log write each sit inside their own guard, and a mail failure only produces a failed log row.
- **A broken mail server cannot cost you your comment.** The in-site message is written first and independently; a message-table outage still lets the mail go out.
- **The throttle is keyed by address, not by member.** Two accounts sharing one mailbox receive one mail, not two.
- **Both channels off produces zero side effects** — not an empty message, not a sent mail, not a log row.
- **The detail link is derived from the type**, so renaming a route is one edit rather than a search across every module that can notify.
- **An absent address is silent**, not a failure: no log row, no noise.

## Development

```bash
pnpm --filter @veren/forum-notify test
pnpm --filter @veren/forum-notify typecheck
pnpm --filter @veren/forum-notify build
```

Source files carry bilingual (Chinese/English) JSDoc.
