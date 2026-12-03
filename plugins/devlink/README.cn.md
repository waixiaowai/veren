# @veren/devlink

把本地开发服务器通过你的 frp 服务器发布为公网 HTTPS 子域：**不用手工装 frp，也不用手写客户端配置**。

- 首次使用会按当前平台自动下载 `frpc`（默认 0.72.0，SHA256 校验），本地已有客户端时不下载；
- `devlink_setup` 一次保存 frp 服务器地址与 token；
- 每条链路是独立的 `frpc` 进程，互不影响，也不会干扰固定隧道。

## 快速开始

1. 从 Veren 插件市场（**Discover** → **Dev tunnels**）安装，或
   `dsh plugin --profile <profile> add @veren/devlink`。
2. 在会话里调用：

```
devlink_setup({ serverAddr: "43.240.223.138", serverPort: 7000, token: "<frp auth.token>" })
devlink_publish({ port: 3001 })
```

3. 打开返回的 `httpsUrl`。`devlink_list()` 看列表，`devlink_stop({ name })` 释放地址。

如果本机已经有 frp：把 `frpcPath` 指向现有可执行文件即可，token 仍从 `baseConfigPath` 读取，无需 setup、也无需下载。

## 工具

| 工具 | 参数 | 返回 |
|---|---|---|
| `devlink_setup` | `serverAddr`、`token`，可选 `serverPort` | `serverAddr`、`serverPort`、`saved` |
| `devlink_publish` | `port`（必填）、`name`（可选） | `name`、`url`、`httpsUrl`、`port`、`pid` |
| `devlink_list` | 无 | `name`、`port`、`url`、`httpsUrl`、`pid`、`running`、`startedAt` |
| `devlink_stop` | `name` | `name`、`stopped` |

发布要等公网地址真正可路由才返回；任何一步失败都会杀掉已启动的进程并删掉该链路的
`.toml` 与 `.pid`。停止会杀进程、删这两个文件，保留日志。

## frpc 的自动安装

- 解析顺序：`frpcPath` 存在就用它 → 已安装的托管副本 → 下载；
- 下载先试 GitHub 官方 release，失败再试镜像（`ghfast.top`、`gh-proxy.com`）；
  设 `frpcDownloadBase` 可固定单一来源（比如自己的镜像）；
- 解压前校验 SHA256：0.72.0 内置各平台哈希；其他版本读取 release 的 checksum 文件；
  `frpcSha256` 可覆盖两者；
- 安装到 `frpcInstallDir/<version>/frpc(.exe)`（默认用户数据目录），解压用系统 `tar`；
- `autoInstallFrpc: false` 可彻底禁止下载。

## 配置

行配置键（全部可选）：

| 键 | 默认 | 说明 |
|---|---|---|
| `baseDomain` | `dev.veren.top` | 链路地址为 `<name>.<baseDomain>` |
| `serverAddr` | 取 setup 记录或主配置 | frp 服务器地址 |
| `serverPort` | `7000` | frp 控制端口 |
| `authTokenFile` | — | 只存 token 的文件 |
| `frpcPath` | `C:\ProgramData\frp\frpc.exe` | 已有 frpc；不存在时自动安装 |
| `baseConfigPath` | `C:\ProgramData\frp\frpc.toml` | 已有客户端配置，只读 |
| `linksDir` | Windows 为 `C:\ProgramData\frp\links` | 链路文件与 setup 记录 |
| `maxLinks` | `5` | 链路上限 |
| `readyTimeoutMs` | `20000` | 发布等待就绪的时限 |
| `frpcVersion` | `0.72.0` | 要下载的版本 |
| `frpcDownloadBase` | 官方 + 镜像 | 固定单一下载源 |
| `frpcInstallDir` | 用户数据目录 | 下载的客户端存放位置 |
| `frpcSha256` | — | 自定义构建的哈希 |
| `frpcDownloadTimeoutMs` | `60000` | 单次下载超时 |
| `autoInstallFrpc` | `true` | 是否允许自动下载 |

## 开发

```powershell
pnpm --dir plugins/devlink run typecheck
pnpm --dir plugins/devlink run build
```

运行时入口是编译产物 `dist/index.js`；`src/` 是 TypeScript 源码，Node 不直接加载。
每次发布前 `prepack` 会自动构建 `dist`。

## 更多

行为、就绪判定、回滚与限制见 [docs/DETAIL.md](docs/DETAIL.md)。
