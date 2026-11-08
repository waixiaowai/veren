# @veren/game-runner

可玩游戏的宿主侧：它把持久目标变成**真实的工作**——经宿主自己的会话路径创建或恢复一个受限 Agent 会话、
投递一条工作消息、确认持久化，并确定性地验收被接受的文件。它还挂载了一小块 `/game/api` JSON 面，
因此无需任何浏览器页面即可启动并检查目标。

## 何时使用

需要真跑游戏目标时使用它。如果只需要内核的表或规则词汇，用
[`@veren/game-kernel`](../game-kernel/README.cn.md) 与
[`@veren/game-domain`](../../packages/game-domain/README.cn.md) 就够了。

## 它拥有什么

| 单元 | 职责 |
| --- | --- |
| `GameRunnerService` | 一个 `ctx.gameRunner`：拥有 worker 与验收器，启动并投递目标 |
| `HostWorker` | 创建或恢复受限 Agent 会话、装好本次运行的装备、投递一条工作消息并 flush 落盘 |
| `tool-scope` | 推导运行的工具作用面，把每种已装备能力的真实 DSH 工具插件装进 agent 作用域，证明声明的工具名并限制其余工具 |
| `tool-plugins` | 把每个被绑定的包名映射到本部署真正携带的插件模块 |
| `planner` | 把目标变成持久化的验收项与运行计划，含技能解锁的内容检查 |
| `FileVerifier` | 按验收项判定运行：每个指名的文件都必须存在、非空，并满足声明的 `contains:` / `json-field:` 规则 |
| `mountRunnerHttp` | `/game/api` 路由，只在部署带 web 服务器时挂载 |

执行者从不宣布成功：观察与验收是独立步骤；不是文件声明的验收项会以明确的"需人工"证据行失败，
而不是猜一个结论。工具面无法变成真实的运行——缺少已装备能力、包加载不到、插件注册了不同的工具、
限制被拒绝——会在投递任何工作之前失败，因此未知能力绝不会被悄悄授予。

## JSON 面

| 方法 | 路由 | 作用 |
| --- | --- | --- |
| `POST` | `/game/api/goals` | 一次调用创建、激活并投递目标 |
| `GET` | `/game/api/goals/:id` | 读一个目标 |
| `GET` | `/game/api/runs/:id` | 读一次运行 |
| `POST` | `/game/api/runs/:id/verify` | 验收一次已完成的运行 |
| `POST` | `/game/api/tick` | 领取并投递下一个可运行 |

## 配置

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `preset` | `standard` | 提供会话出生能力的宿主 preset |
| `cwd` | `process.cwd()` | 目标未指定工作区时的基准目录 |
| `provider` / `model` | 空 | 工作会话可选的覆盖 |
| `apiToken` | 空 | 写操作所需的操作者令牌；为空即拒绝一切写入 |
| `allowAnonymous` | `false` | 显式不安全开发模式：允许匿名写入，并在日志里声明 |
| `browserSessionAuth` | `false` | 接受 DSH 外壳自身已认证的浏览器 Cookie 写入 |

组合包里不携带任何令牌：操作者令牌是部署机密，属于 profile 自己的配置；已登录外壳的浏览器
根本不需要令牌。

## 开发

```bash
pnpm --filter @veren/game-runner build
pnpm --filter @veren/game-runner typecheck
pnpm --filter @veren/game-runner test
```
