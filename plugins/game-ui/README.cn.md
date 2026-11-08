# @veren/game-ui

当 Web 用户需要在 **DSH 外壳内**查看并操作可玩的智能体游戏时使用：这个客户端插件注册一个 Game 主面板和侧栏入口，读取游戏服务已挂载的 `/game/character/api` 与 `/game/api` 路由。面板以浏览器所属的宿主会话行动——`GET /game/character/api/session` 说明玩家是谁、是否已有角色——每次私有读取与写入都携带 `x-game-session`。面板覆盖角色（创建、休息、属性、已授权技能、交付作品与可取消项目）、委托（接取并派发一条持久运行、取消已接取委托、停止本面板启动的工作）、插件商店（公开商品目录、按指定版本购买、受限试用、升级、我的授权、除非显式公开否则私有的反馈）、作者工作台（我的插件与版本、销售与试用、待处理反馈队列、测试案例、发布带「问题/变更/测试证据/兼容影响/成本变化/升级建议」的新版本、公开草稿与下架）与工作室及合同，另有真实运行指标与推导出的执行计划。如果游戏只由工具驱动，则不需要它。

## 注册内容

- `main` 插槽外壳，键 `game`，命名空间 `game`；它声明并渲染自己的 `game.panel` 子插槽（`session-maybe` 作用域），因此根面板在未选中会话时仍可渲染；
- `game.panel` 占位：会话绑定的主体。它接收框架的标准 `sessionId` prop，缺失时只显示「请先打开会话」，不提供任何写入面；
- `sidebar.panellist` 入口，order 25，同 id、图标与本地化标签。

玩家不需要填写身份或任何内部 id：执行身份来自宿主会话绑定，合同当事方从宿主人物目录选择（`GET /persons`，离职者不提供），请求 id 由 `crypto.randomUUID()` 生成。插件经济事实只经过一个网关接缝（`plugin-gateway.ts`）：Phase A 由结构化 stub 提供（`plugin-source.ts`），服务端挂载后由 HTTP 适配器（`plugin-api.ts`）映射冻结的 `/plugins`、`/orders`、`/licenses`、`/feedback`、`/testcases` 与 `/author/workbench` 路由。

## 插件经济要点

- 名称、版本、状态、价格与错误码原样展示；只有可见文案本地化（中 + 英）。
- 草稿绝不出现在公开目录；已下架商品对存量授权仍可读，但不能再购买。
- 反馈默认私有，只有提交者勾选「公开这条反馈」才公开；作者的「解决」在没有通过的测试案例证明修复前保持禁用——没有「标记已修复」按钮。
- 不提供装备、材料、制作、库存容量与玩家市场界面：它们已被插件授权取代。

## 开发

```bash
pnpm --filter @veren/game-ui build      # dist/index.js + lib/client.js
pnpm --filter @veren/game-ui typecheck
pnpm --filter @veren/game-ui test       # 面板的 jsdom 行为测试
```
