---
title: 系统验收与追溯
description: 插件作者经济十条验收的真机证据、最终完成状态与待办边界。
sidebar:
  order: 24
  label: 系统验收
draft: false
lastUpdated: 2026-11-08
---

## 1. Ten Acceptance (Authoritative)

以 [插件经济契约 §9](./plugin-economy/) 的十条验收为准；证据全部来自 `implementation.md` §24 的真机记录，原始文件在 `artifacts/game-browser/`。

真机环境：稳定测试节点（`DSH_HOME=deepseek\.dsh`，3080）；作者 A = `agent_b2913013…`（Ada Verify，researcher）；买家 B = `agent_bb014800…`（Plugin Buyer，artisan，经 RPC `session/create {agentPreset:"artisan"}`）；商品 = 真实安装的 `@veren/game-demo-tool`（0.1.0 → 0.2.0）。

| # | 验收 | 真机证据 |
| --- | --- | --- |
| 1 | A 安装自己的插件 → 草稿自动出现 | `economy-author.json`；`plugin-facts-probe.mjs` 输出 `@veren/game-demo-tool 0.1.0 enabled active`；`POST /plugins/refresh`（operator）→ `{observed:1, pendingOwner:["@veren/game-demo-tool"]}`；草稿详情 title/summary 来自真实包 manifest |
| 2 | A 确认价格与试用政策 → 商品公开 | `economy-author.json`、`economy-policy.json`、`economy-01-store-public.png`；claims → operator verify（`status=draft`）→ 发布 0.1.0 版本 → publish（10 VC、试用 300000 tokens/10 分钟）→ `GET /plugins` 可见 |
| 3 | B 在受限环境试用，真实工具被调用并生成反馈 | `economy-buyer-trial.json`、`trial-acceptance-03-trial.png`；试用 `trial_23b13c52…`，run `run_687188fa…` completed attempt 1，证据 `trial-notes.md (1368 bytes)`；`pluginScope.installed=[{@veren/game-demo-tool, 0.2.0, tools:[demo_assemble]}]`；受限参数见该 JSON；试用不发授权/订单/奖励 |
| 4 | B 购买后 A 收到一次收入、B 获得指定版本授权 | `economy-buyer-acceptance.json`；`ten-acceptance-final.json` 记录订单 `order_5fe5a88c…`（0.1.0，10 VC，paid）、`order_9fe53aa4…`（0.2.0，0 VC，paid），授权 `license_e19833aa…`、`license_9bf27d9a…`；作者工作台 `salesCount=2, revenueVc=10`；同 `requestId` 重放返回同一订单，已拥有版本 `reused:true` 不扣费 |
| 5 | B 工作中真实装配插件（不是数据库记录） | `ten-acceptance-final.json` 的 `trial.pluginFacts`：`{found:true, version:"0.2.0", moduleLoaded:true, entry.baseUrl:"…/profiles/web/"}`；`trial.pluginScope.installed` 记录安装后重枚举的 `demo_assemble`（`toolCount=102`）；`GET /game/api/plugin-facts?package=@veren/game-demo-tool` 可复核 |
| 6 | B 提交失败反馈与可复现测试案例 | `economy-feedback-close.json`、`trial-acceptance-05-public-feedback.png`；反馈 `feedback_67726a79…`（public，run `run_84a2806c…`）；测试案例 `testcase_499376e4…` 为 pass（run `run_1bf33fc8…`）、`testcase_1bd1139b…` 为 fail（run `run_443a3c41…`）；反馈 `resolved`，工作台 `feedbackCount=5`、`passingTests=1` |
| 7 | A 修好发新版本，旧购买记录不变 | `economy-publish-version.json`、`economy-upgrade.json`；`demo-tool-version.mjs 0.2.0` → profile remove/add → 宿主事实 0.2.0；发布新版本后 `versionCount=2`、`currentVersion=0.2.0`；订单/授权历史未改写（0.1.0 授权仍在） |
| 8 | B 选择升级，下一 Run 使用新版本 | `economy-upgrade.json`、`ui-smoke-buyer-插件商店.png`；`POST /plugins/:name/upgrade {version:0.2.0}` → `{paid:false, alreadyOwned:false}`（同 major 免费），licenses 变为 `["0.2.0","0.1.0"]`；新试用 run `run_687188fa…` 的 `pluginScope.installed` 版本为 0.2.0，notes 出现 `v2:` 结果 |
| 9 | 重启后商品/反馈/订单/授权/运行一致 | `economy-final-acceptance.json`、`economy-final-store.png`；重启后 `GET /plugins` 仍 1 个 public 商品、`currentVersion=0.2.0`、`versionCount=2`、反馈 5、通过测试 1；授权两行；订单两条；trial 历史保留；`pluginScope` 0.2.0 仍在 kernel |
| 10 | 重复安装/订单/通知不重复生成 | `economy-final-acceptance.json`、`economy-ui-smoke.json`；`refresh` 两次 `{observed:1, draftsCreated:0, draftsUpdated:0, pendingOwner:[]}`；同 `requestId` 重复下单返回同一订单；不同 `requestId` 买已拥有版本 `reused:true` 不加授权；作者收入仍 10 VC；`game_write_journal` 业务键唯一 |

汇总文件：`artifacts/game-browser/ten-acceptance-final.json`（逐条列出上述证据文件名与真实 id）。

### 1.1 复跑命令

以下脚本在稳定测试节点（`DSH_HOME=deepseek\.dsh`，3080）上执行；没有该节点时脚本自行失败，不写正式环境：

```bash
node scripts/game/plugin-facts-probe.mjs      # 宿主 Loader 安装事实
node scripts/game/plugin-economy-smoke.mjs    # 商品/订单/授权/装配链路冒烟
node scripts/game/economy-final-acceptance.mjs # 重启后一致性（生成 economy-final-acceptance.json）
node scripts/game/economy-ui-smoke.mjs        # 面板七页签（生成 ui-smoke-*.png / economy-ui-smoke.json）
node scripts/game/collect-ten-acceptance.mjs  # 汇总十条验收（生成 ten-acceptance-final.json）
node artifacts/game-browser/run-trial-acceptance.mjs # 试用+反馈真机流程
```

版本演练用 `node scripts/game/demo-tool-version.mjs 0.2.0`（重建演示插件）；迁移审计用 `node scripts/game/migrate-legacy-licenses.mjs`（只发显式映射，其余 pending）。

## 2. Final Status

| 系统 | 状态 | 说明 |
| --- | --- | --- |
| 人物 | 已交付 | `agent-person` 持久身份；出生即有基础工具；属性/熟练度/信用/钱包 |
| 劳动 | 已交付 | 真实 Agent 执行；成果、成本、失败原因与运行指标 |
| 工具 | 已交付 | 来自真实插件；购买后按授权版本装配并在运行时枚举证明 |
| 技能 | 已交付（随授权版本） | 技能来自授权版本声明，进入计划步骤/预算/验收；**独立"学习技能"动作未实现** |
| 作者 | 已交付 | 声明 + operator 认证；发布版本、定价、反馈处理、测试案例 |
| 商店 | 已交付 | 安装事实 → 草稿 → 认证 → 公开；基础工具不出售 |
| 反馈 | 已交付 | 反馈 + 测试案例 + 版本升级 + 免费升级链路 |
| 委托 | 沿用既有 | 委托/结算/工作室既有能力未重写 |
| 工作室 | 沿用既有 | 成员、决议、合同 |
| 稳定 | 已交付 | 幂等刷新/下单、重启一致、装配失败逆序清理、试用终局回写 |
| 边界 | 已交付 | 无装备/材料/耐久；无自主进化；无自动安装或扩权 |

## 3. Remaining Gaps

1. 退款路由未实现（订单状态值域保留 `refunded`）。
2. 商品 `suspended`（风险隔离）状态已定义但无触发路由。
3. 价格参考/同类成交/自动定价未实现。
4. 完整每周经济指标未实现；只有运行指标。
5. 真人可用性阈值（完成率/错误数/SEQ）待测，见[可用性](./usability/)与[试运行](./usability-trial/)。
6. 真实库 license 迁移 13 行 pending（无可诚实映射），保持不发放。
7. 示例插件 `@veren/game-demo-tool` 是演示品，只证明链路，不提供真实生产能力。

以上任一项不得在界面、文档或汇报中写成"已完成"。
