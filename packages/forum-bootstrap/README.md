# @veren/forum-bootstrap

Turning an empty deployment into a site someone can sign into — exactly once, and safely on retry.

## When To Use It

Depend on this package when a freshly deployed instance must be protected before it has an owner, and when an operator runs the install flow: the one-time token, the empty-database precondition, the migrations, the seed data and the first administrator.

Do **not** use it for anything that happens after installation. Once the marker is written, config writes belong to `@veren/forum-config` and account creation belongs to `@veren/auth-core`.

## What It Contains

| Module | Contents |
| --- | --- |
| `gate.ts` | `mayPassInstallGate`, `isInstallPath`, `installRequiredBody` — the 428 gate and its allow-list |
| `install.ts` | `Installer` (status + install), `ensureSetupToken`, `mintSetupToken`, `timingSafeEqual` |
| `ports.ts` | `BootstrapStore`, `SetupTokenFile`, and the install shapes |

## The Rules It Enforces

- **The gate fails closed.** Only the installer paths and the two reads the install page needs (`/api/config/configs`, `/api/user/current`) pass before installation. A look-alike prefix such as `/api/installer-anything` does not.
- **The token comes before everything.** A fresh instance exposed to the internet can otherwise be claimed by whoever asks first.
- **The password policy is checked *before* the database is touched** — a weak password must not cost a connection attempt.
- **A non-empty database is refused.** Initialising over someone's data is not recoverable.
- **The installed marker is written last.** A failed migration leaves the site installable and the token file intact, so the operator fixes the cause and retries.
- **The token is single-use and deleted on success**, so the install endpoint cannot be replayed.
- **The token lives in a file, not a row.** The database it protects may not exist yet.

## Development

```bash
pnpm --filter @veren/forum-bootstrap test
pnpm --filter @veren/forum-bootstrap typecheck
pnpm --filter @veren/forum-bootstrap build
```

Source files carry bilingual (Chinese/English) JSDoc.
