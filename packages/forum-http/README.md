# @veren/forum-http

One envelope, one request pipeline, and no business rules.

## When To Use It

Depend on this package when the forum's capabilities must be reachable over HTTP: every endpoint returns the same envelope, every request takes the same four steps, and every domain refusal reaches the client with its own code intact.

Do **not** use it to implement a rule. If you find yourself writing `if` on content state or member state here, the rule belongs in the module that owns it.

## What It Contains

| Module | Contents |
| --- | --- |
| `envelope.ts` | `Envelope`, `CursorPage`, `OffsetPage`, `ok`, `fail`, `envelopeOf`, `cursorPage`, `offsetPage` |
| `pipeline.ts` | `runPipeline`, `findRoute`, `matchPath`, `RouteEntry`, `PipelineDeps` |

## The Rules It Enforces

- **The install gate wins over everything**, because an uninstalled site has no owner to authenticate against (SYS-02).
- **Identity is resolved before permission is checked**, because "are you logged in" and "may you" are different answers (SYS-04).
- **Three refusals travel three ways**: `428` for the install gate (a precondition), `401` for a missing session, and `200` with an error envelope for a permission refusal — `2` is a business answer the console must render.
- **HTTP status carries transport facts only.** The business result, including its numeric code, lives inside the envelope, so a client reads one shape and branches on one number.
- **An unexpected error never reaches the browser.** A stack trace or a driver message becomes the generic code with a fixed text; only structured refusals keep their own code and copy.

## Development

```bash
pnpm --filter @veren/forum-http test
pnpm --filter @veren/forum-http typecheck
pnpm --filter @veren/forum-http build
```

Source files carry bilingual (Chinese/English) JSDoc.
