# @veren/harness2

把 Harness² 实验控制台的**三个只读核心域**以可注入服务的形式挂进 DSH 宿主。
它从命令行执行器写进运行根目录的产物里重建可查询的读模型，绝不写入新事实。

> 范围：设计文档「核心域」——`catalog`、`recursion`、`score` **三个**。
> 外围模块（`gateway`、`stream`、`launch`、`harness`、`browse`、`export`）
> 刻意不在本插件范围内。

## 什么时候用

当一个 DSH 组合需要把 Harness² 控制台的核心读模型暴露给页面，让页面能回答
「跑了什么」「为什么采纳这份装备」「这些数字能不能信」时使用。只需要外围模块，
或换用别的实验后端时跳过本包。

## 提供什么

本包是 `Plugin.Object`（`apply`），在宿主 context 上以 `@veren/core` 令牌注册
三个服务：

- service: `harness2-catalog`（事实入口：扫描与归一化、命名空间解析、口径一致性
  判定、任务状态派生、增量重扫、快照与变更通知、一致性报告，共七个功能）
- service: `harness2-recursion`（过程重建：阶段节点、三类依据血缘、证据对照、
  采纳归属以 `id_map` 为准、反思与库关联、不可用字段清单，共六个功能）
- service: `harness2-score`（测量：对齐、分母、聚合、花费、八类告警、基线对照、
  对照矩阵，共七个功能）

依赖方向单一：`recursion` 与 `score` 消费 `catalog`，`catalog` 只依赖运行根
产物。三者全部只读——控制台绝不改写运行根（设计不变量「只读优先」）。

## 配置

配置用 `@deepseek-ai/schemastery` 定义（仓库规则）。只声明「去哪读」与
默认分页；所有口径事实（bench / substrate / mode / k / seed）一律来自产物的
`config.json`，绝不来自配置。

```yaml
# cordis.patch.yml
- insert:
    - id: harness2
      name: '@veren/harness2'
      config:
        runsRoot: '/absolute/path/to/runs'   # 运行根绝对路径（必填）
        defaultLimit: 50                     # 列表默认分页，1–200
```

`runsRoot` 留空在装配时 fail loud（`RUNS_ROOT_NOT_CONFIGURED`），不会静默降级
成一个空控制台。

## 安装

本插件声明了 `dsh.bundle.patch`，作为 profile 层加载：

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add <路径>/plugins/harness2
```

按「稳定测试节点」约定，务必确认 `DSH_HOME` 指向 dev home，**绝不是** `~/.dsh`。

## 消费服务

```ts
import type { CatalogService } from '@veren/harness2'
import { CatalogToken } from '@veren/harness2'

// 消费方插件 inject: ['harness2-catalog']，然后：
const catalog = ctx.get(CatalogToken)   // 或声明合并后的 ctx.harness2Catalog
const units = catalog.listUnits({ bench: 'lab', limit: 50 })
const episode = catalog.getEpisode(units.items[0].unitId, taskSlug)
```

`recursion.project(unitId, taskSlug, mode)` 返回完整或部分 `RecursionProjection`；
`score.summarize(unitId)` 返回 `ScoresResponse`（`summaries` / `warnings` /
`base` / `identity` / `generatedAt`）。

## 遵守的设计不变量

1. 单一事实来源——界面上每个数字都能追溯到文件与行。
2. 口径不可混——`config.json` 不一致只外显标注，不静默合并。
3. 未判分不等于零分——判分失败单列，绝不当 0 分。
4. 预算恒等式——`R == 4k`、`P == 3k`；不成立是告警，不是静默修正。
5. 只读优先——运行根目录绝不写入。
6. 缺证据不补猜——缺失字段带原因码标「不可用」。

## 开发

```bash
pnpm --dir plugins/harness2 run build       # tsc → dist/（prepack 自动触发）
pnpm --dir plugins/harness2 run typecheck   # tsc --noEmit
pnpm --dir plugins/harness2 run test        # vitest *.spec.ts
```

源码遵循仓库规则：中英双语注释、单文件单一职责、单文件 300 行以内、
单函数体 30 行以内、本地导入带 `.ts` 后缀、全 ESM / NodeNext。

英文手册见 [README.md](./README.md)。
