# @veren/web-api-key-gate

Reach the dsh Web GUI through **one fixed API key** instead of the per-launch random token.

The official launcher mints a fresh process token on every `dsh web` start and prints `dsh web: http://127.0.0.1:<port>/?token=<43 chars>`. That token lives only in the running process, so the printed URL changes every start and cannot be bookmarked. This plugin adds a front authorization on the SPA entry: a browser presenting the configured key is redirected to Connection's **current** exchange URL, and the official token exchange then mints the ordinary `dsh-auth-*` cookie exactly as it always would.

Use it when a deployment needs a stable, bookmarkable entry (a kiosk, a personal dashboard shortcut, an internal team URL). Skip it when the printed launch URL is enough, when a reverse proxy already owns authentication, or when the deployment sits behind a proxy that rewrites `Host`/`Cookie` — this plugin depends on the browser's own authority.

## What it does not do

- **It never reads, replaces, or reimplements the launch token.** Token generation and verification stay in the official Connection package, unmodified. The plugin only asks Connection for the current exchange URL at request time (`ctx.connection.authenticatedUrl()`), which is how it is always "the latest" token.
- **It does not modify any official source.** It registers on free web-server seats (`exact /`, `exact /index.html`) and one `connection/request` listener. It never registers a route the official plugins own (`/api`, `/connect`, `/auth`, …), and it never claims the fallback seat that `frontend-static` owns.
- **It does not mint cookies itself.** Every cookie involved is the official `dsh-auth-*`, minted by official code.

## Flow

```
Browser ── GET / ───────────────► [key gate] no usable key ──► key page (prompt + input + button)
                                   │ the form submits GET /?apiKey=<key>
                                   ▼
Browser ── GET /?apiKey=<key> ──► [key gate] key missing/wrong ──► key page again (with an error line)
                                   │ key correct
                                   ▼
                         ctx.connection.authenticatedUrl()
                                   │ always-current process token
                                   ▼
                         303 to /?token=<current token>
                                   │
                                   ▼
                         official authorizeIndex()
                                   │
                                   ▼
                     dsh-auth-* cookie + 303 to clean ./
        ── GET / ───────────────► [key gate] valid dsh-auth-* cookie → SPA index
        ── /api/… ──────────────► [data gate] `connection/request` waterfall:
                                   re-admits every request, 401 otherwise
```

A browser that already holds a valid `dsh-auth-*` cookie goes straight through — the key is required only to *obtain* the cookie, never on every request.

**Recovery is the point of the page.** A browser can arrive holding a *stale* `?token=` link (the process restarted, so the old token is dead) or an *expired* `dsh-auth-*` cookie. Both are refused by the official check, and that refusal must never be the entry's final answer — otherwise the user is stranded with `dsh web authentication required; reopen the URL printed by dsh web.` and no way to present their key. This gate captures the official response: a redirect is replayed verbatim, a refusal falls through to the key page ("your previous session expired"), and a verified key always wins over a stale token or cookie.

The prompt page is a self-contained document with no JavaScript: a prompt line, one password field, and a submit button. It works with scripting disabled, and submitting it is an ordinary `GET /?apiKey=…`. A programmatic caller (any method other than `GET`/`HEAD`) still receives the machine-readable `401` text body instead of the page.

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `apiKey` | — (required) | The fixed access key. A missing or whitespace-only value **fails the plugin load**, so the server never silently runs ungated. |
| `allowQueryParam` | `true` | Accept the key from `?apiKey=`. This is the only carrier a plain browser bookmark can use. |
| `keyHeader` | `x-dsh-api-key` | Header consulted for the key. An empty string disables the header path. |
| `publicOrigin` | — | Explicit listener origin for host builds without `webServer.getOrigin()`. Only used on such builds. |
| `distIndex` | auto | Absolute path of `index.html` inside the frontend dist root. Omitted, the plugin resolves the running runtime's `@deepseek-ai/dsh-web-frontend`. This plugin owns `exact /`, so it renders the index itself; an unresolvable entry fails the load. |

Turning **both** carriers off fails the load: a gate that accepts no key would refuse every entry, which is a misconfiguration worth catching at startup rather than at the first request.

### Security trade-off (read this before deploying)

A key in the query string appears in browser history, in the `Referer` of any outbound navigation, and in reverse-proxy access logs. The plugin sends `referrer-policy: no-referrer` on its own redirects, but it cannot erase history or upstream logs. For anything beyond loopback or a trusted LAN:

- terminate TLS at the listener (`webServer.tls`) so the key is not sent in the clear;
- keep access logs short-lived, or
- set `allowQueryParam: false` and present the key through `keyHeader` from a script or browser extension.

No rate limiting is applied: the key is long-lived and fixed, so lockout policies hurt the operator more than an attacker who already guesses a high-entropy key. Use a long random value.

## Composition points

`webServer` named routes on the free `exact /` and `exact /index.html` seats; `ctx.connection.authenticatedUrl()`, `authorizeIndex()`, and `admit()`; the `connection/request` waterfall. Every registration goes through `ctx.effect`, so unloading the plugin removes routes and the listener in reverse order with no residue.

### Dependency declaration

The plugin declares **no `@deepseek-ai/dsh-*` peer dependencies** — only `@deepseek-ai/cordis`, which must be the host's instance. `dsh-client-connection` and `dsh-host-webserver` are `import type`-only here, so they live in `devDependencies` for type checking and tests.

This is deliberate: a `dsh-*` *peer* makes the profile installer resolve a concrete copy into the profile's `node_modules`, which **shadows the host's own package**. A loose peer range can resolve to a newer prerelease than the running host accepts, and the loader then disables that host row as incompatible — with the plugin silently never activating. Declaring them as dev-only keeps resolution entirely in the host's hands.

## Known boundaries

- **Static assets stay public** (official design): JS/CSS under the dist root are served by `frontend-static` without authentication. Only the entry HTML is gated; everything of consequence goes through `/api`, which the data gate protects.
- **No named users or roles.** This is a single shared key, not an identity system. When you need per-user sign-in, use `@veren/web-login-gate` (`plugins/auth`) instead; the two plugins are alternatives that both claim `exact /`, so **do not install both** — the second registration throws `webserver: duplicate exact route "/"`.
- **`/connect` and the launcher's printed token are unchanged.** Anyone with console access can still exchange the process token; they are inside the trust boundary by definition.
- The `dsh-auth-*` cookie lifetime is the official `cookieMaxAgeDays` (default 30 days); this plugin sets no TTL of its own.

## Development

```sh
pnpm install
pnpm run build      # tsc
pnpm run typecheck  # tsc --noEmit
pnpm run test       # vitest
```

Layout: `src/index.ts` (plugin entry, `Config`, policy resolution) · `src/entry.ts` (entry handler, exchange URL, data gate) · `src/key.ts` (constant-time key extraction and comparison) · `src/listener.ts` (origin facts across host builds) · `src/respond.ts` (401/303/HTML helpers) · `src/types.ts` (types only).
