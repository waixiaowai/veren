# @veren/game-bundle

只含配置的组合包，用一个 profile 层装好可玩游戏的**运行内核**：

1. `@veren/game-kernel` —— 持久目标、持久运行、租约调度、重启恢复、只追加的运行事件；
2. `@veren/game-runner` —— 真实 `HostWorker`（经宿主自己的路径创建/恢复受限 Agent 会话、投递一条
   工作消息、确认持久化）、确定性文件验收器，以及 `/game/api/*` 触发面。

它没有运行时代码：每条 `insert` 行按包名从组合包依赖解析，因此内核与运行器可作为一组开关。

## 安装

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add <repo>/plugins/game-bundle
```

profile 必须已经提供 `verenOrm`（任何打开共享 ORM 连接的组合包，例如 app-host 或经济组合包）。内核注入
该服务后自己打开 `game-kernel.sqlite`，因为 YAML 的 ORM 行无法声明内核实体的对象。

## 使用

```bash
curl -X POST http://127.0.0.1:3080/game/api/goals \
  -H 'content-type: application/json' \
  -d '{"title":"写总结","description":"读笔记并写出 summary.md",
       "acceptance":["summary.md"],"workspace":"<绝对工作区>"}'
```

调用会创建目标、激活它、领取运行、用配置的 `standard` preset 创建/恢复真实 Agent 会话、投递工作消息并
记录 `dispatched`。`GET /game/api/runs/:id` 显示持久状态；`POST /game/api/runs/:id/verify` 执行确定性
文件检查并完成或失败该运行。裁决以证据记录；模型自称的“完成”不是裁决。

## 外壳内面板

组合包同时插入 `@veren/game-ui`：DSH 外壳内的 Game 主面板与侧栏入口。面板读取
`/game/character/api` 与 `/game/api`，展示委托（接取并启动真实运行）、玩家市场与真实运行指标，
写操作携带 `x-game-token`。重启后点击侧栏 **游戏** 即可；独立页面仍在
`/game/character/api/ui`。

## 生产浏览器认证

在 `game-character` 与 `game-runner` 上设置 `browserSessionAuth: true`，即可在游戏写面上接受
DSH 外壳已认证的浏览器会话。插件通过 `ctx.credentials` 读取宿主的
`client-connection/browser-session` 签名密钥，并用 `@veren/game-auth` 校验签名过的
`dsh-auth-*` Cookie，因此已登录 GUI 的浏览器不再需要粘贴令牌。脚本仍可使用操作令牌；
只要令牌写入时就保持该选项关闭。
