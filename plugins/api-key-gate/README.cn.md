# @veren/web-api-key-gate

用**一个固定 API Key** 访问 dsh Web GUI，替代每次启动都会更换的随机 token。

官方启动器在每次 `dsh web` 启动时都会新铸一个进程 token，并打印 `dsh web: http://127.0.0.1:<port>/?token=<43 位>`。该 token 只存在于运行中的进程里，因此打印出来的链接每次启动都不同、无法收藏。本插件在 SPA 入口加一道前置授权：携带正确 key 的浏览器被重定向到 Connection **当次**的兑换 URL，随后由官方 token 兑换照旧铸出普通的 `dsh-auth-*` Cookie。

当部署需要一个稳定、可收藏的入口（信息亭、个人仪表盘快捷方式、团队内部固定链接）时使用本插件。打印出的启动链接已够用、反代已负责认证、或部署位于会改写 `Host`/`Cookie` 的代理之后时，不要使用——本插件依赖浏览器自身的 authority。

## 它不做什么

- **绝不读取、替换或重新实现 launch token。** token 的生成与校验始终留在官方 Connection 包中，未做任何改动。插件只在请求发生时向 Connection 索要当次兑换 URL（`ctx.connection.authenticatedUrl()`），这就是它永远拿到“最新”token 的方式。
- **不修改任何官方源码。** 它只注册 Web 服务器的空闲位（`exact /`、`exact /index.html`）与一个 `connection/request` 监听器；绝不注册官方插件已占用的路由（`/api`、`/connect`、`/auth` 等），也不抢占 `frontend-static` 拥有的 fallback 位。
- **不自己铸 Cookie。** 全流程涉及的 Cookie 都是官方 `dsh-auth-*`，由官方代码铸出。

## 流程

```
浏览器 ── GET / ───────────────► [key 门禁] 无可用密钥 ──► 密钥页（提示 + 输入框 + 按钮）
                                  │ 表单以 GET /?apiKey=<key> 提交
                                  ▼
浏览器 ── GET /?apiKey=<key> ──► [key 门禁] 密钥缺失/错误 ──► 再次显示密钥页（带错误提示行）
                                  │ 密钥正确
                                  ▼
                        ctx.connection.authenticatedUrl()
                                  │ 永远最新的进程 token
                                  ▼
                        303 到 /?token=<当次 token>
                                  │
                                  ▼
                        官方 authorizeIndex()
                                  │
                                  ▼
                    dsh-auth-* Cookie + 303 到干净路径 ./
       ── GET / ───────────────► [key 门禁] 有效 dsh-auth-* Cookie → SPA 入口
       ── /api/… ──────────────► [数据闸门] `connection/request` waterfall：
                                  每条请求重新准入，否则 401
```

已持有有效 `dsh-auth-*` Cookie 的浏览器直接放行——key 只用于**获得** Cookie，绝不要求每条请求都携带。

**页面存在的意义就是恢复入口。** 浏览器可能带着**旧 `?token=` 链接**（进程重启后旧 token 已死）或**过期 `dsh-auth-*` Cookie** 到来。两者都会被官方校验拒绝，而这个拒绝绝不能成为入口的最终答案——否则用户就被困在 `dsh web authentication required; reopen the URL printed by dsh web.` 上，完全没有提交密钥的途径。本门禁会捕获官方响应：重定向原样重放，拒绝则回落到密钥页（提示"之前的会话已失效"），而校验通过的密钥永远优先于旧 token 或过期 Cookie。

提示页是**不含 JavaScript** 的自包含文档：一行提示、一个密码输入框、一个提交按钮。禁用脚本时依然可用，提交就是一次普通的 `GET /?apiKey=…`。程序化调用方（方法非 `GET`/`HEAD`）仍会收到机器可读的 `401` 文本正文，而不是这个页面。

## 配置

| 字段 | 默认 | 含义 |
|---|---|---|
| `apiKey` | —（必填） | 固定访问密钥。缺失或只有空白会让**插件加载失败**，服务器绝不会静默地无门禁运行。 |
| `allowQueryParam` | `true` | 是否接受 `?apiKey=` 携带 key。纯浏览器书签只能走这种方式。 |
| `keyHeader` | `x-dsh-api-key` | 承载 key 的请求头。空串表示关闭请求头方式。 |
| `publicOrigin` | — | 针对没有 `webServer.getOrigin()` 的宿主构建的显式监听器 origin。仅在此类构建上使用。 |
| `distIndex` | 自动 | 前端 dist 根内 `index.html` 的绝对路径。省略时插件定位运行中 runtime 的 `@deepseek-ai/dsh-web-frontend`。本插件占用 `exact /`，入口页由它自行渲染；入口无法解析会让加载失败。 |

**两种**传递方式同时关闭会让加载失败：不接受任何 key 的门禁会拒绝所有入口，这属于值得在启动期而非首次请求时暴露的配置错误。

### 安全权衡（部署前必读）

查询串里的 key 会出现在浏览器历史、任何出站跳转的 `Referer`，以及反向代理的访问日志中。插件对自己的重定向发送 `referrer-policy: no-referrer`，但无法清除历史与上游日志。除本机回环或可信内网之外的场景：

- 在监听器上终止 TLS（`webServer.tls`），避免 key 明文传输；
- 缩短访问日志留存期，或
- 设 `allowQueryParam: false`，改由脚本或浏览器扩展通过 `keyHeader` 提供 key。

本插件不做限流：key 长期固定，锁定策略对运维的伤害大于一个已经猜中高熵 key 的攻击者。请使用足够长的随机值。

## 组合点

Web 服务器空闲位上的 `exact /` 与 `exact /index.html` 命名路由；`ctx.connection.authenticatedUrl()`、`authorizeIndex()`、`admit()`；`connection/request` waterfall。所有注册都走 `ctx.effect`，卸载插件会逆序移除路由与监听器，不留残渣。

### 依赖声明

本插件**不声明任何 `@deepseek-ai/dsh-*` peer 依赖**，只声明必须与宿主同实例的 `@deepseek-ai/cordis`。`dsh-client-connection` 与 `dsh-host-webserver` 在源码里只是 `import type`，因此放在 `devDependencies` 供类型检查与测试使用。

这是刻意为之：把 `dsh-*` 写成**peer** 会让 profile 安装器把一个具体副本解析进 profile 的 `node_modules`，从而**遮蔽宿主自己那份包**。宽松的 peer 区间甚至可能解析出比运行中宿主更新的预发布版本，加载器随即以"不兼容"禁用该宿主行——而插件只会静默地永不激活。声明成 dev-only 把解析权完整交回宿主。

## 已知边界

- **静态资源保持公开**（官方设计）：dist 根下的 JS/CSS 由 `frontend-static` 无认证提供。只有入口 HTML 被闸住；实质性操作都走 `/api`，由数据闸门保护。
- **无具名用户与角色。** 这是一个共享固定 key，不是身份系统。需要按用户登录时请改用 `@veren/web-login-gate`（`plugins/auth`）；两者都占用 `exact /`，属于互斥方案，**不要同时安装**——第二次注册会抛 `webserver: duplicate exact route "/"`。
- **`/connect` 与启动器打印的 token 行为不变。** 能接触控制台的人仍可兑换进程 token；他们按定义就在信任边界之内。
- `dsh-auth-*` Cookie 的生命周期取官方 `cookieMaxAgeDays`（默认 30 天）；本插件不另设 TTL。

## 开发

```sh
pnpm install
pnpm run build      # tsc
pnpm run typecheck  # tsc --noEmit
pnpm run test       # vitest
```

布局：`src/index.ts`（插件入口、`Config`、策略解析）· `src/entry.ts`（入口处理器、兑换 URL、数据闸门）· `src/key.ts`（常量时间提取与比较）· `src/listener.ts`（跨宿主构建的 origin 事实）· `src/respond.ts`（401/303/HTML 辅助）· `src/types.ts`（只放类型）。
