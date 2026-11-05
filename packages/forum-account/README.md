# @veren/forum-account

Identity resolution and write eligibility for the forum, built on top of `@veren/auth-core`.

## When To Use It

Depend on this package when a forum module needs to answer *who is this request* or *may this member write right now*: it maps an auth-core session onto the forum's profile, roles and permission codes, and it returns the site's fixed write-eligibility codes.

Do **not** use it to implement sign-in. Registration, password sign-in, session tokens, mailbox verification and password reset are `@veren/auth-core` endpoints (`/sign-up/email`, `/sign-in/email`, `/get-session`, `/sign-out`, `/revoke-session*`, `/send-verification-email`, `/verify-email`, `/reset-password`). This package holds no password digest, mints no token and writes no cookie.

## What It Contains

| Module | Contents |
| --- | --- |
| `ports.ts` | The seams: `AuthGateway` (auth-core), `MemberProfileStore` (the forum's own profile), `RoleSeam` (grants), and `AuthUser` |
| `adapter.ts` | `resolvePrincipal`, `principalFor`, `ensureProfile`, `memberIdOf`, `updateProfile` |
| `eligibility.ts` | `assertWritable` — the one gate every writing module calls — plus the derived observation window |
| `profile.ts` | Profile validation and the field-by-field patch |
| `vocabulary.ts` | Character counting, language-dependent nickname bounds, redirect safety |

## How It Sits On auth-core

| Concern | Owner |
| --- | --- |
| Who you are, how you sign in, mailbox verification, password reset | `@veren/auth-core` |
| Community profile: nickname, avatar, description, counters | this package |
| Roles → permission codes | `@veren/forum-access` |
| May this member write right now (`1`/`1001`/`1002`/`1003`) | this package |

The forum member id is **derived** from the auth-core user id (`u_<userId>`), one direction only: the forum never mints an identity auth-core has not issued, so a request body can never name a member the session did not resolve.

## The Rules It Enforces

- **The principal comes from the session, never from the request body.** This is what prevents horizontal privilege escalation.
- **The observation window is derived, not stored.** It is a comparison of the registration instant against the configured length, so it cannot drift from the clock.
- **Mute and disable are different.** A mute blocks writing only (`1001`); a disable blocks everything (`1002`).
- **The check order is fixed**: not-logged-in, disabled, muted, observing — each with its own code so the client can offer the right next step.

## Development

```bash
pnpm --filter @veren/forum-account test
pnpm --filter @veren/forum-account typecheck
pnpm --filter @veren/forum-account build
```

Source files carry bilingual (Chinese/English) JSDoc.
