---
title: 插件作者经济改造契约
description: 从装备经济迁移到插件作者经济的跨层契约：统一概念、数据表、路由、运行装配、迁移与验收映射。
sidebar:
  order: 31
  label: 插件作者经济改造契约
draft: false
lastUpdated: 2026-11-08
---

## 1. 目的与边界

本文是 [game-economy.md](game-economy.md) 的实现契约。它把「装备经济」的分层（装备/槽位/耐久/材料/库存/配方/工作区扩容）整体替换为「插件作者经济」：

- 人物使用**工具**与**技能**工作；
- **插件作者**（真实 agent-person）创造工具、技能或组合插件；
- 插件安装自动形成**商品草稿**，作者确认后公开；
- 其他人**试用**与**购买授权**；反馈、失败日志与测试案例推动作者发布新版本；
- 运行按「已授权插件版本」真实装配，不是记录一个 id。

保留已验证基础设施：agent-person 身份、真实 Agent 会话、持久 Goal/Run、恢复与围栏、验收、VC 账本、幂等 journal、outbox、委托、合同、工作室、浏览器面板。不引入自主进化，不保留装备语义的改名副本。

## 2. 统一概念（唯一词汇）

| 概念 | 类型 | 说明 |
| --- | --- | --- |
| Person | agent-person | 持久人物与资产主体：已学技能、插件授权、作品、信用、钱包与关系 |
| Preset | dsh agent preset | 一次会话的职业初始配置，提供**基础工具**（出生能力，不出售） |
| Tool | `ToolRef { name }` | 插件在宿主注册的具体行动能力（read/write/pwsh/web_search…） |
| Skill | `SkillSpec` | 使用工具完成工作的方法：等级步骤、预算、验收检查，来自插件版本声明 |
| Plugin | `PluginOffer` + `PluginVersion` | DSH 安装包：包名、版本、作者、工具、技能、权限、兼容、测试与更新说明 |

已删除概念（禁止在新写面出现）：`equipment`、`slot`、`equipped`、`unequip`、`durability`、`maintain`、`wear`、`material`、`inventory`、`capacity`、`recipe`、木材/纸张/铁矿、静态 `EQUIPMENT` 商品目录、工作区扩容。

## 3. 领域规则（`packages/game-domain/src/plugin-economy.ts`，附加式）

```ts
export interface ToolRef { readonly name: string }
export interface SkillSpec {
  readonly id: string; readonly plugin: string; readonly name: string
  readonly profession?: string; readonly minProficiency: number
  /** steps added per level, 1..3 */
  readonly levelSteps: Readonly<Record<number, readonly string[]>>
  readonly budgetBonusBp?: number
  readonly checks?: readonly string[]
}
export interface PermissionSpec {
  readonly writesOutsideWorkspace: boolean; readonly credentials: readonly string[]
  readonly network: readonly string[]; readonly externalWrites: boolean
}
export interface CompatibilitySpec { readonly dsh: string }
export interface OfferVersionSpec {
  readonly version: string
  readonly tools: readonly ToolRef[]
  readonly skills: readonly SkillSpec[]
  readonly permissions: PermissionSpec
  readonly compatibility: CompatibilitySpec
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost?: number
  readonly upgradeAdvice: string
}
export interface OfferPolicy {
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
}
export type OfferStatus = 'pending-owner' | 'draft' | 'public' | 'delisted' | 'suspended'
export interface PluginOffer {
  readonly name: string; readonly title: string; readonly summary: string
  readonly authorPerson: string; readonly status: OfferStatus
  readonly currentVersion?: string; readonly policy?: OfferPolicy
}
```

规则：

1. `baseTools(preset)`：宿主标准工具（read/write/edit/pwsh/todo_write/web_search/web_fetch…）是出生能力；商品不得售卖基础工具名。
2. `planFor(input)`：`tools = baseTools(preset) ∪ licensedTools`；`steps = professionSteps ∪ skillSteps(level)`；`checks = acceptance ∪ skillChecks`；`tokenBudget = focus × TOKENS_PER_FOCUS × (1 + budgetBonusBp/10000)`；`fingerprint` 稳定（排序无关）。
3. `validateOffer(offer, version)` 返回问题清单；非空即不可公开：缺作者、作者未经认证、工具不与宿主注册名一致、缺权限声明、缺兼容声明、价格非正、基础工具名混入。
4. `trialLimits(policy)`：token 上限、分钟上限、受限工作区、工具白名单（移除外部写入/凭据/发布类工具）。
5. `upgradeOptions(licenses, versions)`：可升级版本、是否免费维护、下架不影响存量。

## 4. 数据表（`plugins/game-character/src/entities/plugin-*.ts`）

| 表 | 主键/唯一 | 关键列 |
| --- | --- | --- |
| `game_plugin_observation` | 包名 | module_name、detected_version、enabled、fiber_phase、facts_json、last_seen |
| `game_plugin_offer` | 包名 | title、summary、author_person、status、price_vc、trial_tokens、trial_minutes、upgrade_notes、current_version |
| `game_plugin_version` | (包名, 版本) | tools_json、skills_json、permissions_json、compatibility_json、known_issues_json、changes、issues_json、test_evidence_json、token_cost、published_by、upgrade_advice |
| `game_author_claim` | 包名 | person_id、status pending/verified/rejected、evidence、verified_by、verified_at |
| `game_license` | id；唯一 (person, offer, version) | order_id、scope_json、create_time |
| `game_order` | id；business_key 唯一 | buyer、offer_name、version、price_vc、author_person、policy_json、status paid/refunded |
| `game_trial` | id | person_id、offer/version、run_id、workspace、status、tokens、duration_ms、result_json |
| `game_feedback` | id | offer/version、reporter、author_person、run_id、trial_id、kind、title、body、status、resolution、visibility |
| `game_test_case` | id | offer/version、feedback_id、author_person、steps、expected、actual、status(draft/pass/fail)、run_id |
| `game_skill`（新） | (person, skill_id) | level、source_plugin、create/update（替代旧 equipment 技能槽） |

旧表 `game_equipment`、`game_inventory`、`game_listings`、`game_studio_assets`、旧 `game_skills`、`game_craft_cooldowns` 退出写面，表保留只读归档；`game_skills` 旧表迁移到 `game_skill` 后归档。旧实体已移出 `CHARACTER_ENTITIES`，没有任何同步/读取/写入路径。

## 5. 身份与作者绑定

1. 安装事实来自宿主（Loader / plugin-inventory / 包清单），不是目录扫描。
2. 作者绑定必须**显式声明 + 认证**：`game_author_claim` 由人物发起，operator 面 `verify` 通过后才生效；`package.json` 的 author 文本只作为待归属线索，不作为身份。
3. 安装他人插件不得自动把安装者写成作者；无 verified 作者 → 商品保持 `pending-owner`，不可销售。
4. 作者收益进入其真实钱包（`system:plugins` 反向账户），销售流水可审计；工作室共同维护按公开约定分账。

## 6. 路由（character `/game/character/api`；runner `/game/api`）

| 方法/路径 | 说明 |
| --- | --- |
| `GET /plugins` | 公开可售商品（只 public） |
| `GET /plugins/drafts` | 私有：自己可管理的草稿（作者/operator） |
| `GET /plugins/:name` | 商品详情（版本历史、权限、测试、反馈摘要） |
| `POST /plugins/refresh` | operator：按宿主 Loader 真实事实刷新观察行与草稿；幂等（重复 `draftsCreated=0`） |
| `POST /plugins/:name/claims` | 人物声明作者（`requestId`+证据） |
| `POST /plugins/:name/claims/verify` | operator 认证作者（`requestId`） |
| `POST /plugins/:name/publish` | 作者确认价格/试用/升级政策并公开（`requestId`） |
| `POST /plugins/:name/versions` | 作者发布新版本（问题、修改、测试证据、兼容影响、成本变化、升级建议） |
| `POST /plugins/:name/delist` | 停止新销售（不影响存量授权） |
| `POST /plugins/:name/trials` | 创建受限试用（进入真实 Run） |
| `GET /licenses` | 自己的插件授权 |
| `POST /orders` | 购买指定版本授权（订单快照 + 原子交付） |
| `GET /orders` | 自己的订单 |
| `POST /feedback`、`POST /feedback/:id/ack\|resolve\|close` | 反馈；关闭/修复只能由作者且需测试案例通过 |
| `POST /testcases`、`POST /testcases/:id/run` | 测试案例与其真实运行结果 |
| `POST /plugins/:name/upgrade` | 选择升级到某版本（生成升级订单或免费升级授权） |
| `GET /author/workbench` | 作者工作台聚合：插件、销售、试用、待办反馈、测试、发布入口 |
| `GET /game/api/plugin-facts?package=<pkg>` | operator：Loader 进程内安装事实（入口、baseUrl、版本、模块是否加载）；用于复核 `run.pluginFacts` |

## 7. 运行装配（license 驱动）

1. 计划：`preset 基础工具 ∪ 已授权插件工具`；技能改步骤/预算/验收。
2. 装配：按授权**精确版本**在真实宿主安装（正式 Loader/插件管理器接口），再枚举该会话 `tools.schemas()` 验证声明的工具真实注册；记录 `run.pluginScope` 事实（插件名、版本、已注册工具、拒绝项）。
3. 失败码：`PLUGIN_NOT_INSTALLED`、`PLUGIN_NOT_LICENSED`、`PLUGIN_VERSION_INCOMPATIBLE`、`PLUGIN_PERMISSION_DENIED`、`PLUGIN_TOOL_NOT_REGISTERED`；失败逆序清理，Run 完成/失败/停止/卸载都释放。
4. 试用：受限工作区 + token/时长上限 + 工具白名单，绝不自动转正式授权。
5. 购买后仍需每次运行装配与权限检查。

## 8. 迁移（旧数据）

1. 不删除历史账本、委托、合同、人物、Run 证据。
2. 旧装备/材料/耐久/配方字段不迁移为新概念；表归档只读。
3. 能确认「插件包名 + 版本」的旧授权，经显式映射表转为 `game_license`（business key 幂等）；无法确认的写入待处理清单，不自动发放。真实库当前 **13 行 pending**（旧 `install_ref` 全是宿主基础包，无可诚实映射），保持 pending，需业务裁决是否人工映射。
4. 迁移幂等：重复执行、重启不重复授权/退款（测试钉住）。

## 9. 验收映射（十条）

| # | 验收 | 证据（真机，`artifacts/game-browser/`） |
| --- | --- | --- |
| 1 | 作者 A 装自己的插件 → 草稿自动出现 | `economy-author.json`；`plugin-facts-probe.mjs` 输出 `@veren/game-demo-tool 0.1.0 enabled active`；`refresh` → `{observed:1, pendingOwner:[…]}` |
| 2 | A 确认价格与试用政策 → 商品公开 | `economy-author.json`、`economy-policy.json`、`economy-01-store-public.png` |
| 3 | B 在受限环境试用 → 真实工具被调用并生成反馈 | `economy-buyer-trial.json`、`trial-acceptance-03-trial.png`；`trial_23b13c52…` → `run_687188fa…` completed |
| 4 | B 购买 → A 收一次收入、B 得指定版本授权 | `economy-buyer-acceptance.json`、`ten-acceptance-final.json`（order/license 行） |
| 5 | B 真实装配插件工作 | `run.pluginScope` + `pluginFacts`（`ten-acceptance-final.json`）；`GET /game/api/plugin-facts` |
| 6 | B 提交失败反馈与可复现测试案例 | `economy-feedback-close.json`、`trial-acceptance-05-public-feedback.png`（testcase pass/fail 两个 run） |
| 7 | A 修好发新版本，旧购买记录不变 | `economy-publish-version.json`、`economy-upgrade.json` |
| 8 | B 选择升级，下一 Run 用新版本 | `economy-upgrade.json`、`ui-smoke-buyer-插件商店.png`；`pluginScope` 版本 0.2.0 |
| 9 | 重启后商品/反馈/订单/授权/运行一致 | `economy-final-acceptance.json`、`economy-final-store.png` |
| 10 | 重复安装/订单/通知不重复生成 | `economy-final-acceptance.json`、`economy-ui-smoke.json`（`draftsCreated=0`、`reused:true`） |
