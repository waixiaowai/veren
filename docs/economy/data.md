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
| `game_plugin_snapshot` | `(offer_name, version)` | `content_hash`（对排序后的 `path\0sha256\n` 求 sha256）、`entry_locator`（快照内入口模块绝对路径）、`root_dir`、`files_json`（`{path,sha256,bytes}[]`）、`deps_json`、`captured_by`、`create_time`；**只追加**：启动迁移加 `game_plugin_snapshot_immutable` 触发器拒绝 UPDATE，同内容重复抓取幂等、不同内容 `GAME_SNAPSHOT_CONFLICT` |

## 3. Commerce Tables

| 表 | 主键/唯一 | 关键列与含义 |
| --- | --- | --- |
| `game_order` | `id`；`business_key` 唯一 | `buyer`、`offer_name`、`version`、`price_vc`、`author_person`、`policy_json`（政策快照）、`status`(paid/refunded)、时间 |
| `game_license` | `id`；唯一 `(person_id, offer_name, version)` | `order_id`、`scope_json`（声明工具/技能/权限快照）、`create_time` |
| `game_trial` | `id` | `person_id`、`offer_name`、`version`（显式版本试用时记录确切版本）、`run_id`、`goal_id`、`workspace`、`status`(created/running/passed/failed/stopped)、`tokens`、`duration_ms`、`result_json` |
| `game_feedback` | `id`；唯一 `(offer_name, version, reporter, run_id)` | `offer_name`、`version`、`reporter`、`author_person`、`run_id`、`trial_id`、`kind`(bug/idea/question/praise)、`title`、`body`、`status`(open/acked/resolved/closed)、`resolution`、`visibility`(private/public)、`fixed_version`、`shared_at` |
| `game_test_case` | `id`；部分唯一 `(feedback_id, version) WHERE feedback_id <> ''` | `offer_name`、`version`、`feedback_id`、`author_person`、`steps`、`expected`、`actual`、`assertions_json`、`manual`(0/1)、`status`(draft/needs-review/running/pass/fail)、`run_id`、`goal_id` |
| `game_studio_license` | `id`；唯一 `(studio_id, offer_name, version)` | `source_license_id`（共享来源的个人授权）、`granted_by`、`status`(active/revoked)、`create_time`、`update_time`；撤销只改 status，历史保留 |

`license.scope_json` 是购买时对该版本声明的授权快照（工具名、技能、权限）；运行装配先读 `game_plugin_snapshot` 的不可变字节，`scope` 只决定声明面，不从当前商品行反推。

### 3.1 Unique Indexes And Triggers

| 名称 | 对象 | 作用 |
| --- | --- | --- |
| `game_order_business_uq` | `game_order(business_key)` | 订单业务键真 UNIQUE（幂等只落一行） |
| `game_license_version_uq` | `game_license(person_id, offer_name, version)` | 同一人同一版本只有一条授权 |
| `game_feedback_run_uq` | `game_feedback(offer_name, version, reporter, run_id)` | 同一 run 同一人一条反馈 |
| `game_test_case_feedback_version_uq` | `game_test_case(feedback_id, version)` 部分唯一 | 一个反馈的一个版本只由一个案例证明 |
| `game_plugin_snapshot_version_uq` | `game_plugin_snapshot(offer_name, version)` | 快照唯一内容身份 |
| `game_plugin_snapshot_immutable` | `game_plugin_snapshot` 触发器 | 拒绝任何 UPDATE（append-only） |
| `game_studio_license_combo_uq` | `game_studio_license(studio_id, offer_name, version)` | 工作室共享组合唯一 |

启动迁移 `schema-migration.ts` 会把"存在但无 UNIQUE"的声明索引重建（先查重复：无重复 → `CREATE UNIQUE INDEX`，有重复 → `GAME_SCHEMA_REPAIR` fail loud 并给重复键样本）；旧库一次性修复用 `scripts/game/repair-plugin-unique-indexes.mjs`（默认备份、可 `--dry-run`）。

## 4. Core Game Tables (unchanged)

`game_characters`、`game_proficiency`、`game_credit_events`、`game_quests`、`game_quest_states`、`game_wallet_accounts`、`game_wallet_transactions`、`game_wallet_entries`、`game_studios`、`game_studio_members`、`game_studio_decisions`、`game_contracts`、`game_projects`、`game_works`、`game_run_metrics`、`game_settlement`、`game_starter_grants`、`game_cancellations`、`game_write_journal` 仍在使用。钱包分录保持双重记账与不可变追加；`game_studio_capabilities` 已移出实体清单，库中只读。

## 5. Usage

`Usage` 由 `uncachedInputTokens`、`outputTokens`、`cacheReadTokens`、`cacheWriteTokens` 四个非负整数组成；输出含 reasoning，禁止另加一次。未报告保持未报告，不补零。token 原始事实留在持久会话日志，游戏域只保存归集引用与快照。

## 6. Retired Tables (Read-Only History)

装备经济的表已移出实体清单，库中保留为**只读历史**：`game_equipment`、`game_inventory`、`game_listings`、`game_studio_assets`、`game_studio_capabilities`、旧 `game_skills`、`game_craft_cooldowns` 等。没有任何同步、读取或写入路径；旧路由与实体在 Phase C 删除（commit 历史可查）。

## 7. Migration

- 旧授权只在**显式映射**给出 `(installRef → offerName, version)` 时才写入 `game_license`；授权 id 由 `(person, offer, version)` 派生，唯一索引兜底，重复执行幂等；迁移从不移动资金。
- 无法映射的行进入 pending 清单，不自动发放。真实库当前 **13 行 pending**（旧 `install_ref` 全是宿主基础包，无可诚实映射），保持 pending，需业务裁决是否人工映射。
- 材料、耐久、槽位、配方字段不迁移为新概念；旧结算规则版本已 bump 且不再校验容量/库存。
- 版本快照不回填：旧库 0.1.0/0.2.0 没有快照，运行按契约返回 `PLUGIN_VERSION_UNAVAILABLE` 并提示升级；新发布版本在
  `publishVersion` 写版本行之前抓取快照，失败即发布失败。
