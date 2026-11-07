# @veren/game-ui

当 Web 用户需要在 **DSH 外壳内**查看并操作可玩的智能体游戏时使用：这个客户端插件注册一个 Game 主面板和侧栏入口，读取游戏服务已挂载的 `/game/character/api` 与 `/game/api` 路由。面板覆盖委托（接取并启动真实运行）、玩家市场（购买）与真实运行指标，并在每次写入时携带 `x-game-token`。如果游戏只由独立页面 `/game/character/api/ui` 或工具驱动，则不需要它。

## 注册内容

- `main` 插槽面板，键 `game`，命名空间 `game`；
- `sidebar.panellist` 入口，order 25，同 id、图标与本地化标签。

## 开发

```bash
pnpm --filter @veren/game-ui build      # dist/index.js + lib/client.js
pnpm --filter @veren/game-ui typecheck
pnpm --filter @veren/game-ui test
```

写令牌保存在 `localStorage` 的 `game.token`，初始为空：粘贴部署配置的操作者令牌，或者留空、由 DSH 外壳自身已认证的浏览器会话授权写入。
