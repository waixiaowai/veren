# @veren/devlink

Publishes a local development server on a public HTTPS subdomain through your
frp server, with no manual frp install and no hand-written client config.

- First use downloads the `frpc` for this platform (pinned 0.72.0, SHA256
  verified) if no local client is configured;
- `devlink_setup` saves the frp server address and token once;
- every publish is an independent `frpc` process, so links never disturb each
  other or a fixed tunnel.

## Quick start

1. Install from the Veren market (**Discover** → **Dev tunnels**) or with
   `dsh plugin --profile <profile> add @veren/devlink`.
2. In a session:

```
devlink_setup({ serverAddr: "43.240.223.138", serverPort: 7000, token: "<frp auth.token>" })
devlink_publish({ port: 3001 })
```

3. Open the returned `httpsUrl`. `devlink_list()` shows links;
   `devlink_stop({ name })` releases one.

If frp is already installed, nothing needs downloading: point `frpcPath` at the
existing executable, and the token is read from `baseConfigPath` as before.

## Tools

| Tool | Arguments | Returns |
|---|---|---|
| `devlink_setup` | `serverAddr`, `token`, optional `serverPort` | `serverAddr`, `serverPort`, `saved` |
| `devlink_publish` | `port` (required), `name` (optional) | `name`, `url`, `httpsUrl`, `port`, `pid` |
| `devlink_list` | none | `name`, `port`, `url`, `httpsUrl`, `pid`, `running`, `startedAt` |
| `devlink_stop` | `name` | `name`, `stopped` |

A publish returns only after the public address routes; any failure kills the
started process and removes that link's `.toml` and `.pid`. A stop kills the
process, removes those two files, and keeps the log.

## How the client is provisioned

- Resolution order: `frpcPath` if it exists → a previously installed managed
  copy → download.
- The download tries the official GitHub release first, then mirrors
  (`ghfast.top`, `gh-proxy.com`); set `frpcDownloadBase` to use exactly one
  source, for example a private mirror.
- The archive SHA256 is checked before extraction: version 0.72.0 ships pinned
  hashes, other versions read the release checksum file, and `frpcSha256`
  overrides both.
- Installation goes to `frpcInstallDir/<version>/frpc(.exe)`, per user by
  default; extraction uses the platform `tar`.
- Set `autoInstallFrpc: false` to forbid downloads.

## Configuration

Row config keys, all optional:

| Key | Default | Meaning |
|---|---|---|
| `baseDomain` | `dev.veren.top` | A link is `<name>.<baseDomain>`. |
| `serverAddr` | from setup record or base config | frp server host. |
| `serverPort` | `7000` | frp control port. |
| `authTokenFile` | — | File holding only the token. |
| `frpcPath` | `C:\ProgramData\frp\frpc.exe` | An existing frpc; skipped when absent. |
| `baseConfigPath` | `C:\ProgramData\frp\frpc.toml` | Existing client config, read-only. |
| `linksDir` | `C:\ProgramData\frp\links` (Windows) | Link files and the setup record. |
| `maxLinks` | `5` | Largest number of link configs. |
| `readyTimeoutMs` | `20000` | How long a publish waits for the address. |
| `frpcVersion` | `0.72.0` | Version to download. |
| `frpcDownloadBase` | official + mirrors | One source base for download. |
| `frpcInstallDir` | per-user data dir | Where downloaded clients live. |
| `frpcSha256` | — | Pin the archive hash for a custom build. |
| `frpcDownloadTimeoutMs` | `60000` | Deadline per download attempt. |
| `autoInstallFrpc` | `true` | Allow downloading the client. |

## Development

```powershell
pnpm --dir plugins/devlink run typecheck
pnpm --dir plugins/devlink run build
```

The runtime entry is the compiled `dist/index.js`; `src/` is TypeScript source
and is not loaded by Node. `prepack` builds `dist` before every publish.

## More

Behavior, readiness rule, rollback, and limitations: [docs/DETAIL.md](docs/DETAIL.md).
