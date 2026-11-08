# 游戏示范工具（Game Demo Tool）

这是作者 A（游戏人物 Game Tester）为「插件作者经济」验收创建的**真实可安装 DSH 工具插件**，不是假装置：安装后它会在宿主工具注册表上注册一个面向模型的工具，宿主从"已安装"这一事实生成商品草稿，试用或授权 Run 会把本模块真实装配进 agent 作用域，一次工具调用就能看到真正跑的是哪个版本。

[English README](./README.md)

## 它贡献什么

- 工具：`demo_assemble`——唯一必填参数 `topic`，0.1.0 答 `v1:<topic>`，0.2.0 答 `v2:<topic>`。
- 玩家可见能力声明，导出为 `metadata`（标题、简介、作者、工具、一个技能方法、权限、DSH 范围、版本变更、升级建议）。
- 一行激活日志：`game-demo-tool: Demo assembler v<version> ready (tool demo_assemble)`。

工具体是"参数 + 构建时烙进去的行为版本"的纯函数。这正是重点：两个已安装版本答案不同，所以 0.1.0→0.2.0 的升级能在模型自己的工具结果里被观察到，而不是只写在更新日志里。

## 包结构

| 路径 | 含义 |
| --- | --- |
| `src/index.ts` | 插件入口：`name`、`Config` schema、`inject`、`apply`；持有 `BEHAVIOR_VERSION` |
| `src/tool.ts` | `demo_assemble` 定义、工具体与注册 |
| `src/metadata.ts` | 玩家可见能力声明 |
| `src/contract.ts` | 共享常量：工具名、DSH 范围、行为前缀 |
| `cordis.patch.yml` | 组合包安装进 profile 时插入的 loader 行 |
| `tests/tool.spec.ts` | 真实 Cordis + 真实工具注册表的注册/schema/行为/清理用例 |
| `scripts/game/demo-tool-version.mjs`（仓库根） | 在 0.1.0 与 0.2.0 之间切换行为并重建 |

## 安装（操作者，在稳定节点 3080 上）

绝不要装进 `~/.dsh`。使用工作区稳定节点：

```powershell
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add C:\Users\imeep\Documents\cursour\plugins\game-demo-tool
```

包的 patch 会插入 `game-demo-tool` loader 行，重启宿主后生效。从源码路径安装前请先构建 `dist/`（下面的版本脚本总会重建；裸检出可先跑 `pnpm --dir plugins/game-demo-tool build`）。

用新发布的版本替换已安装副本时，先 remove 再 add（否则 pnpm 会报 "Already up to date" 而不换内容）：

```powershell
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web remove @veren/game-demo-tool
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add C:\Users\imeep\Documents\cursour\plugins\game-demo-tool
```

## 发布新版本（作者 A）

```powershell
node scripts/game/demo-tool-version.mjs 0.2.0   # 改写 BEHAVIOR_VERSION 与 package.json，然后构建
node scripts/game/demo-tool-version.mjs 0.1.0   # 回到第一版
```

脚本只改写唯一的行为常量、对齐清单版本、校验两处写入并运行包构建；spawn 构建前会剥掉凭据与会话环境变量。

## 验证插件真的注册了

1. 重启后宿主插件页显示 `game-demo-tool` 行且 enabled。
2. 开会话让模型调用 `demo_assemble`，参数 `{"topic":"market"}`：0.1.0 得到 `v1:market`，0.2.0 得到 `v2:market`。
3. 没有宿主时同样有离线证据：`pnpm --dir plugins/game-demo-tool test` 在真实 Cordis 上下文上挂真实工具注册表，断言注册名/schema、带版本答案、能力声明与激活日志，然后卸载插件并断言注册消失。

## 验收怎么用它

| # | 用本包的步骤 |
| --- | --- |
| 1 | 作者 A 用上面的命令安装本包；经济系统观察到已安装模块（`@veren/game-demo-tool`，0.1.0）后自动生成商品草稿。A 用包名声明作者，operator 认证。 |
| 5 | B 拿到试用/授权并启动 Run；装配步骤把已安装包加载进 agent 作用域，枚举工具注册表能找到 `demo_assemble`，调用返回 `v1:<topic>`——真实装配，不是记录一个 id。 |
| 7 | A 按反馈修好，用 `node scripts/game/demo-tool-version.mjs 0.2.0` 发布并重装；既有购买/订单不变（订单快照仍写 0.1.0）。 |
| 8 | B 把授权升级到 0.2.0；下一个 Run 装配新版本，同一次工具调用改答 `v2:<topic>`，`run.pluginScope` 记录版本 0.2.0。 |

## 开发

```powershell
pnpm --dir plugins/game-demo-tool typecheck
pnpm --dir plugins/game-demo-tool test
pnpm --dir plugins/game-demo-tool build
pnpm --dir plugins/game-demo-tool pack --dry-run --json
```

本包是示范作者商品，不是生产工具库：它不需要任何凭据、不写工作区外内容，可以安全地授权给试用用户。
