---
title: 数据字典
description: 插件作者经济的真实表结构、字段语义、金额与用量口径、迁移与退役表边界。
sidebar:
  order: 18
  label: 数据字典
draft: false
lastUpdated: 2026-11-08
---

## 1. Identifiers And Amounts

跨边界 `personId`、`requestId`、订单/授权/试用/反馈/测试案例 id 均为非空字符串，由服务端生成（`<prefix>_<uuid>`）；插件以**包名**标识（如 `@veren/game-demo-tool`），版本为 SemVer 字符串。金额 `priceVc`、余额为安全非负整数 VC；时间一律 epoch milliseconds，行内同时保存 `create_time` 与 `update_time`。

写请求的 `requestId` 是幂等键；订单另有 `business_key` 唯一列，承担跨重试的业务去重。同一 `requestId` 重放返回原结果，不二次扣款/发钱。

## 2. Plugin Catalogue Tables

| 表 | 主键/唯一 | 关键列与含义 |
| --- | --- | --- |
| `game_plugin_observation` | `package_name` | `module_name`、`detected_version`、`enabled`(1/0)、`fiber_phase`、`facts_json`、`last_seen`；**宿主事实**，从不手写 |
| `game_plugin_offer` | `name` | `title`、`summary`、`author_person`、`status`、`price_vc`、`trial_tokens`、`trial_minutes`、`upgrade_notes`、`current_version`、时间 |
| `game_plugin_version` | `(offer_name, version)` | `tools_json`、`skills_json`、`permissions_json`、`compatibility_json`、`known_issues_json`、`changes`、`issues_json`、`test_evidence_json`、`token_cost`、`published_by`、`upgrade_advice`；**不可变** |
| `game_author_claim` | `package_name` + `person_id` | `status`(pending/verified/rejected)、`evidence`、`verified_by`、`verified_at`；作者身份唯一来源 |
| `game_skill` | `(person_id, skill_id)` | `level`、`source_plugin`、时间；替代旧装备技能槽的已学技能行 |

## 3. Commerce Tables

| 表 | 主键/唯一 | 关键列与含义 |
| --- | --- | --- |
| `game_order` | `id`；`business_key` 唯一 | `buyer`、`offer_name`、`version`、`price_vc`、`author_person`、`policy_json`（政策快照）、`status`(paid/refunded)、时间 |
| `game_license` | `id`；唯一 `(person_id, offer_name, version)` | `order_id`、`scope_json`（声明工具/技能/权限快照）、`create_time` |
| `game_trial` | `id` | `person_id`、`offer_name`、`version`、`run_id`、`goal_id`、`workspace`、`status`(created/running/passed/failed/stopped)、`tokens`、`duration_ms`、`result_json` |
| `game_feedback` | `id` | `offer_name`、`version`、`reporter`、`author_person`、`run_id`、`trial_id`、`kind`(bug/idea/question/praise)、`title`、`body`、`status`(open/acked/resolved/closed)、`resolution`、`visibility`(private/public)、`shared_at` |
| `game_test_case` | `id` | `offer_name`、`version`、`feedback_id`、`author_person`、`steps`、`expected`、`actual`、`status`(draft/running/pass/fail)、`run_id`、`goal_id` |

`license.scope_json` 是购买时对该版本声明的授权快照（工具名、技能、权限），装配以它为准，不从当前商品行反推。

## 4. Core Game Tables (unchanged)

`game_characters`、`game_proficiency`、`game_credit_events`、`game_quests`、`game_quest_states`、`game_wallet_accounts`、`game_wallet_transactions`、`game_wallet_entries`、`game_studios`、`game_studio_members`、`game_studio_decisions`、`game_studio_capabilities`、`game_contracts`、`game_projects`、`game_works`、`game_run_metrics`、`game_settlement`、`game_starter_grants`、`game_cancellations`、`game_write_journal` 仍在使用。钱包分录保持双重记账与不可变追加。

## 5. Usage

`Usage` 由 `uncachedInputTokens`、`outputTokens`、`cacheReadTokens`、`cacheWriteTokens` 四个非负整数组成；输出含 reasoning，禁止另加一次。未报告保持未报告，不补零。token 原始事实留在持久会话日志，游戏域只保存归集引用与快照。

## 6. Retired Tables (Read-Only History)

装备经济的表已移出实体清单，库中保留为**只读历史**：`game_equipment`、`game_inventory`、`game_listings`、`game_studio_assets`、旧 `game_skills`、`game_craft_cooldowns` 等。没有任何同步、读取或写入路径；旧路由与实体在 Phase C 删除（commit 历史可查）。

## 7. Migration

- 旧授权只在**显式映射**给出 `(installRef → offerName, version)` 时才写入 `game_license`；授权 id 由 `(person, offer, version)` 派生，唯一索引兜底，重复执行幂等；迁移从不移动资金。
- 无法映射的行进入 pending 清单，不自动发放。真实库当前 **13 行 pending**（旧 `install_ref` 全是宿主基础包，无可诚实映射），保持 pending，需业务裁决是否人工映射。
- 材料、耐久、槽位、配方字段不迁移为新概念；旧结算规则版本已 bump 且不再校验容量/库存。
