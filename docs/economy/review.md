---
title: 校验记录与待确认假设
description: 已核实事实、核心判定、参数假设、文档校验与实现状态，明确未验证范围。
sidebar:
  order: 26
  label: 校验与假设
draft: false
lastUpdated: 2026-11-08
---

## 1. Verified Facts

本轮改写前已读：`docs/economy/game-economy.md`、`plugin-economy.md`、`implementation.md`（§23–§25）；真实代码 `packages/game-domain/src/{plugin-economy,plugin-plan,plugin-upgrade,types,work,proficiency,credit,attributes}.ts`、`plugins/game-character/src/{routes-plugin,plugin-*,read-actions,entities/plugin-*}.ts`、`plugins/game-runner/src/{license-plan,license-scope,planner,character-economy,plugin-snapshot,economy-bridge,plugin-facts}.ts`、`plugins/game-ui/src/client/{plugin-types,plugin-gateway,plugin-api,store-*,author-*,tab-store,tab-character,tab-report,body}.tsx`；真实证据 `artifacts/game-browser/ten-acceptance-final.json`、`economy-*.json`、`ui-smoke-*.png`。

已确认的实现事实：旧装备经济应用（`plugins/economy*`、`packages/economy-store`）已删除；`packages/economy-domain` 仅作为钱包/金额词汇被保留复用；游戏后端为 `game-character`（`/game/character/api`）与 `game-runner`（`/game/api`），内核为 `game-kernel`，规则为 `game-domain`，面板为 `game-ui`。

## 2. Core Decisions

1. 采用**插件作者经济**：工具与技能来自插件，商品由安装事实自动起草，作者认证后公开，试用/购买得到**确切版本**授权，运行按授权装配，反馈与测试案例驱动版本升级。
2. 删除装备经济全部概念：无装备/槽位/耐久/材料/配方/库存/工作区扩容；不保留改名副本。
3. 基础工具是出生能力，永不出售；商品声明的工具名必须与宿主注册名一致。
4. 作者身份必须"人物显式声明 + operator 认证"；安装者不会自动成为作者。
5. 价格与试用政策由作者在 publish 时确认，并作为订单快照；已售版本不可变。
6. 装配以 license 驱动，失败逆序清理，`pluginScope` 是运行事实；无授权快照时 fail loud（`GAME_PLAN_UNAVAILABLE`）。
7. VC 与 token 分开计量，无默认汇率；未报告保持未报告。
8. 退款、参考价、暂停销售（`suspended` 路由）与完整经济指标**未实现**，文档明确标待办。

## 3. Assumptions

| 编号 | 假设与默认值 | 影响 |
| --- | --- | --- |
| A-1 | VC 封闭流通，已获用户选择 | 账本、权限与合规；若接真实资产需重做托管 |
| A-2 | 价格由作者设定，首版无手续费/审核费/上架费 | 若引入费用需价格快照与对账 |
| A-3 | 同主版本升级免费，跨主版本按新版本付费 | 升级订单与授权历史 |
| A-4 | 试用上限由作者定（token/分钟），工作区受限 | 试用 Run 与预算 |
| A-5 | 授权不可转售，下架不撤权 | 二手市场需另立转让/版税规则 |
| A-6 | 单宿主权威账本与单库 | 跨宿主/多租户需独立一致性设计 |
| A-7 | 产品面是宿主游戏面板七个页签 | 若独立端需重做导航与权限入口 |
| A-8 | 技能随授权版本声明生效，不自动学习 | 若恢复"学习"动作需新的领域规则与界面 |
| A-9 | 插件由作者真实开发维护，不自动生成 | 自动升级/自动安装不在方案内 |
| A-10 | 示例插件 `@veren/game-demo-tool` 是演示品 | 正式商品需要作者真实开发 |

## 4. Validation

2026-11-08 改写后运行 `node scripts/check-docs.mjs`（包级 README/domain 声明 → 源码前缀校验），结果以命令输出为准；文档站构建与浏览器实测未在本轮执行。本轮只改 `docs/economy` markdown，未改代码、未重启服务、未提交 git。

设计期 Mermaid 图沿用既有 `assets/diagrams/*.svg`（`states.svg`/`architecture.svg`）引用；本轮新增的 mermaid 代码块是文本规范，未重新导出 SVG。

## 5. Implementation Status

以 `implementation.md` §24/§25 记录为准（本节不另造数字）：

- 十条验收：有真机证据（`ten-acceptance-final.json` 逐条列出证据文件名与真实 id）。
- 测试基线（§25）：domain 27、kernel 44(+1 skip)、runner 123(+1 skip)、character 152、ui 48、auth 5、agent-person 25 → **424 passed / 2 skipped**；§24 另有 430 passed 的中间基线。
- 门禁（§25）：`check:src-artifacts` clean、`check-function-length` 游戏包 0 命中、`check:dead-exports`、`check:docs` 270/26、`check:locales` 87=87、`check:hardcoded-labels` 0、`check:four-states`、`check:plugins` 96 manifests 通过。
- 真机复核：重启后商店 1 个 public 商品（0.2.0，版本 2，10 VC）、买家"我的授权"两行（0.2.0/0.1.0）、作者工作台反馈 4/通过测试 1/收入 10 VC/销售 2、计划显示基础工具与授权技能、幂等刷新与重复下单均不重复产生行。

## 6. Open Items

1. 真实库 license 迁移 13 行 pending（旧 `install_ref` 全是宿主基础包，无可诚实映射），待业务裁决是否人工映射。
2. 宿主"新会话预设复用 standard 空白会话"限制：第二职业身份需 RPC `session/create`，见[权限](./permissions/)。
3. 退款、参考价、suspended 路由、完整经济指标未实现。
4. 真人可用性阈值（完成率/错误数/SEQ）仍待测，见[可用性](./usability/)与[试运行](./usability-trial/)。
5. `docs/economy` 本轮已按插件经济改写；`implementation.md` 作为证据来源保留原样（仅本轮前由他人修正）。
