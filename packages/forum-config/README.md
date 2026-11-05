# @veren/forum-config

The site's typed configuration: one cached snapshot that every module reads, one validated write path that the operator console drives, and one anonymous projection that carries no credentials.

## When To Use It

Depend on this package when a forum module needs a site-wide switch or bound instead of a hard-coded constant: whether a content module is open, whether posting needs a verified mailbox or a captcha, how long a session token lives, the question bounty range, attachment whitelist and size cap, which login providers are on, per-message-type notification channels, injected scripts, or dictionaries.

Do **not** depend on it from outside the forum: consumers use `@veren/forum`.

## What It Contains

| Module | Contents |
| --- | --- |
| `snapshot.ts` | `ConfigSnapshot` and its sections, `DEFAULT_CONFIG`, and `mergeConfig` (partial patches merge, they never replace) |
| `validate.ts` | `validateConfigPatch`: every rule is one clause of config.md or trust.md, reported as a dotted field path |
| `public-face.ts` | `publicConfigOf`: the guest-visible subset, plus `moduleOpen` and `loginMethodsOf` |
| `service.ts` | `ConfigService`: cached `snapshot()`, `save()` that validates before writing any key, and `invalidate()` after commit |

## The Rules It Enforces

- **A missing key is never an error.** It takes the default, so an upgrade that adds a key cannot stop the site from starting.
- **Validate first, then commit every key at once.** An invalid patch writes nothing; the old configuration keeps serving and the operator sees field-level issues.
- **Credentials never reach the guest face.** The only way to publish a value anonymously is to add it to `publicConfigOf` — an omission is always deliberate.
- **Cache invalidation happens after the commit**, never before: a failed write must not make readers reload a value the database never accepted.

## Development

```bash
pnpm --filter @veren/forum-config test
pnpm --filter @veren/forum-config typecheck
pnpm --filter @veren/forum-config build
```

Source files carry bilingual (Chinese/English) JSDoc.
