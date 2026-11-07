# @veren/game-auth

Use when a game HTTP surface must accept the DSH shell's own authenticated browser session instead of a pasted operator token: it verifies the signed `dsh-auth-*` cookie against the host's `client-connection/browser-session` signing secret and answers an allow/deny decision without touching the host's Connection code. Skip it when writes only ever use an operator token, or when the deployment intentionally stays anonymous on loopback.

## What it verifies

- Cookie name `dsh-auth-<base64url(sha256(authority))>`, where authority is `host` over plain HTTP and `origin` over TLS.
- Value `<v1|v2>.<base64url(payload)>.<base64url(HMAC-SHA256(secret, payload))>`.
- Payload fields `version`, `authority`, `issuedAt`, `expiresAt` (and `id` for API cookies), not expired and from the same authority.

## Development

```bash
pnpm --filter @veren/game-auth build
pnpm --filter @veren/game-auth test
```
