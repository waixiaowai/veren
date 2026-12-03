# Dev tunnels

Publishes a local HTTP server on `<name>.<baseDomain>` through an frp server, so
a dev server can be reached over HTTPS without touching nginx or frps. The
plugin needs no hand-installed client: on first publish it downloads the `frpc`
for the running platform when the configured executable is absent.

Each link is an independent `frpc` process with its own config file, so links
do not disturb each other or a fixed tunnel.

## Setup

Two ways to supply the frp endpoint and token:

1. **One-time setup record (recommended when frp is not installed here).**
   Call `devlink_setup({ serverAddr, serverPort, token })`. The record is
   written to `connection.json` inside `linksDir` and reused by every publish.
   The token is never echoed back.
2. **Existing frp client config.** When `baseConfigPath` exists, `auth.token`,
   `serverAddr`, and `serverPort` are read from it, exactly as before. The file
   is only ever read.

Explicit config keys (`serverAddr`, `serverPort`, `authTokenFile`) win over the
setup record, which wins over the base config.

## Tools

| Tool | Arguments | Returns |
|---|---|---|
| `devlink_setup` | `serverAddr`, `token`, optional `serverPort` | `serverAddr`, `serverPort`, `saved` |
| `devlink_publish` | `port` (required), `name` (optional) | `name`, `url`, `httpsUrl`, `port`, `pid` |
| `devlink_list` | none | `name`, `port`, `url`, `httpsUrl`, `pid`, `running`, `startedAt` |
| `devlink_stop` | `name` | `name`, `stopped` |

A publish waits until the public address routes before it returns. On any
failure it kills the process it started and removes that link's `.toml` and
`.pid`, so a failed publish leaves no half-configured link and no orphan
process.

`url` is the HTTP form of the address; it answers `301` and redirects to
`httpsUrl`, the address to use.

## Client provisioning

- Resolution order: existing `frpcPath` → previously installed managed copy →
  download.
- Downloads try the official GitHub release, then the built-in mirrors
  (`ghfast.top`, `gh-proxy.com`). `frpcDownloadBase` replaces the list with one
  base URL.
- Integrity: version 0.72.0 has pinned SHA256 hashes for every supported
  platform; another version reads `frp_sha256_checksums.txt` from the release,
  and `frpcSha256` overrides both. An archive is never installed unverified.
- The archive is extracted with the platform `tar`; only `frpc` is copied to
  `frpcInstallDir/<version>/frpc(.exe)`.
- Supported targets: Windows x64/arm64, macOS x64/arm64, Linux x64/arm64/arm.
  Other platforms fail with a readable error and need `frpcPath`.
- `autoInstallFrpc: false` forbids downloads; `frpcVersion` selects the release
  (0.72.0 is the pinned default).

## Configuration

Set these keys in the plugin row's `config` in the profile patch. All keys are
optional.

| Key | Default | Meaning |
|---|---|---|
| `baseDomain` | `dev.veren.top` | Wildcard domain; a link is `<name>.<baseDomain>`. |
| `serverAddr` | setup record / base config | frp server host. |
| `serverPort` | `7000` | frp server control port. |
| `authTokenFile` | — | File holding only the token. |
| `frpcPath` | `C:\ProgramData\frp\frpc.exe` | Existing client; absent triggers provisioning. |
| `baseConfigPath` | `C:\ProgramData\frp\frpc.toml` | Read-only source of token and endpoint. |
| `linksDir` | `C:\ProgramData\frp\links` on Windows, per-user data dir elsewhere | Link files and `connection.json`. |
| `maxLinks` | `5` | Largest number of link configs allowed. |
| `readyTimeoutMs` | `20000` | How long a publish waits for the address to route. |
| `frpcVersion` | `0.72.0` | Release to download. |
| `frpcDownloadBase` | official + mirrors | Single download base URL. |
| `frpcInstallDir` | per-user data dir | Where downloaded clients are installed. |
| `frpcSha256` | — | Expected archive hash for a custom build. |
| `frpcDownloadTimeoutMs` | `60000` | Deadline per download attempt. |
| `autoInstallFrpc` | `true` | Allow downloading the client. |

The base config is only read. When no setup record, token file, or base config
provides a token, publish fails with a message naming `devlink_setup`.

## Files and behavior

- `<name>.toml` — the generated client config: token auth, TLS control channel,
  HTTP proxy with `subdomain = <name>`, and the two client-side overrides
  `X-Forwarded-Proto: https` and `X-Forwarded-Ssl: on`. frp rewrites
  `X-Forwarded-Proto` to `http` on its plain-text vhost listener, so without the
  overrides a backend behind the TLS terminator would see the wrong scheme.
- `<name>.log` — frpc log kept by the plugin, including after a stop.
- `<name>.pid` — pid of the link's `frpc` process.
- `connection.json` — endpoint and token written by `devlink_setup`, readable by
  the current user only where POSIX modes exist.

`devlink_list` reports `running` from the pid file plus a live process check;
it does not prove the process is `frpc`.

## Readiness and failure

A publish returns once both conditions hold: `frpc` logged
`[<name>] start proxy success`, and `https://<name>.<baseDomain>/` answered with
an HTTP status. A `404` alone is not taken as proof of routing, because the
edge also answers `404` for a subdomain that no client holds. `readyTimeoutMs`
bounds the wait; on timeout the publish fails with the log path, and the link is
rolled back.

## Limits

- Windows, macOS, and Linux are supported for provisioning; stopping uses
  Windows `taskkill /PID <pid> /T /F` on Windows and direct signals elsewhere.
- Links live in one `linksDir` on one machine; each link runs one `frpc`.
- Links created by hand with another client appear in `devlink_list` and can be
  stopped with `devlink_stop`.
- The plugin stops the `frpc` processes it started when it is unloaded and on a
  normal harness exit. A forcibly killed harness process cannot run that
  cleanup, and such a leftover process is not otherwise reaped; stop it with
  `devlink_stop`.
- Automatic download needs network access to the release source; in a closed
  network, pre-install frp and set `frpcPath` (or `autoInstallFrpc: false` for
  an explicit error).
