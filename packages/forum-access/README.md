# @veren/forum-access

The single place that answers "may this principal do this", for both the API guard and the console's menu visibility.

## When To Use It

Depend on this package when a request must be allowed or refused on a permission code rather than on a hand-written `if`: the admin route map, the owner short-circuit, the owned-resource rule, and the resolution from member to role to permission set.

Do **not** depend on it for login state. Access holds no session and never parses a token: the account module hands it a `Principal`, and access only reads it.

## What It Contains

| Module | Contents |
| --- | --- |
| `permissions.ts` | The permission catalogue (every `dashboard.<resource>.<action>` code, its group, both names and a sort number), `validateCatalogue`, and the shape check |
| `guard.ts` | `Principal`, `can`, `canManageOwned`, the admin route map with `requiredCodes`, and `guard` — the one enforcement point |
| `roles.ts` | Role and join records, `effectivePermissions` / `effectiveRoles`, `planAssignment`, `unknownCodes` |

## The Rules It Enforces

- **Fail closed.** An admin path nobody mapped is refused with `2`, never allowed by omission. Adding an admin route means registering its code.
- **The owner short-circuits.** The site can always rescue itself, whatever the permission bindings say.
- **Authorship is not a capability.** `canManageOwned` still requires the code for the resource's own author; being an author never grants an action on its own.
- **A disabled role stops contributing immediately.** Permission sets are resolved on every request, not cached across the role's status change.
- **The UI and the API answer alike.** `visible` is literally `can`, so a page cannot offer an action the API then refuses.

## Development

```bash
pnpm --filter @veren/forum-access test
pnpm --filter @veren/forum-access typecheck
pnpm --filter @veren/forum-access build
```

Source files carry bilingual (Chinese/English) JSDoc.
