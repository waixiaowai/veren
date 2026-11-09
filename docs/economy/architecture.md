---
title: 总体方案与架构
description: 以插件作者经济为核心的模块归属、数据所有权、真实路由面与核心链路；连接安装事实、商品、授权、运行装配与升级。
sidebar:
  order: 1
  label: 总体方案与架构
draft: false
lastUpdated: 2026-11-08
---

## 1. Boundary

边界内负责：宿主安装事实的观察 → 商品草稿与作者认证 → 商品公开与版本发布 → 试用、订单、授权 → 真实运行装配与工具面证明 → 反馈、测试案例与版本升级。边界外包括持久身份（`agent-person`）、真实 Agent 会话与模型推理、工具实际执行、外部服务；它们只经宿主正式接口进入，系统不自行扩权。

VC 是劳动报酬与插件授权的协调机制，不是进化目标函数；没有订单时人物仍能工作、学习与休息。插件只有被真实安装、真实授权、真实装配时才成为运行能力，文本引用不算能力。

| 参与者 | 目标 | 不能做什么 |
| --- | --- | --- |
| 插件作者 | 把自己的工具/技能做成可售商品并维护版本 | 自封作者、改已售版本、无测试证据宣称修复 |
| 买家/试用者 | 用有限 VC 与 token 取得可用的确切版本 | 试用转正式授权、绕过付款、伪造反馈证据 |
| 普通人物 | 用基础工具与已授权插件劳动 | 使用未授权工具、改写别人的商品 |
| operator | 维护安装事实与作者认证 | 直接改余额、改订单、替作者发布 |
| 运行器 | 按授权装配并证明工具面 | 装配未授权/不兼容版本、伪造 `pluginScope` |

## 2. Modules

| 模块（真实包） | 职责边界 | 核心 |
| --- | --- | --- |
| `packages/game-domain` | 纯词汇与规则：属性、工作、`plugin-economy`（商品/版本/试用上限/校验）、`plugin-plan`（计划/预算/指纹）、`plugin-upgrade`（SemVer 升级判定） | 核心 |
| `plugins/game-character` | `/game/character/api`：观察、草稿、声明、publish、版本、订单、授权、试用、反馈、测试案例、工作台、角色读取 | 核心 |
| `plugins/game-runner` | `/game/api`：license 计划、真实装配（`license-scope`）、试用/测试案例运行桥、插件事实诊断、Goal/Run 路由 | 核心 |
| `plugins/game-kernel` | 持久 Goal/Run、租约/围栏、调度泵、恢复、outbox、终局与指标 | 核心 |
| `plugins/game-ui` | 宿主游戏面板七页签：角色、委托、插件商店、作者、指标、工作室、计划 | 外围 |
| 既有能力 | `agent-person` 身份、宿主 preset/tools、会话、笔记、论坛、工作室合同 | 复用 |

核心判定：**插件商品与授权**和**运行装配**任一处失守，插件经济都不成立（商品不可售或买了不能用）；面板与委托是外围编排。旧 Evolution/Niche/Candidate 概念已删除，不存在第二套"进化"模块。

## 3. Ownership And Flow

`game-character` 拥有观察、商品、版本、**版本快照**、作者声明、订单、授权、试用、反馈与测试案例行；`game-kernel` 拥有 Goal/Run、运行事实（`run.pluginRun/pluginFacts/pluginSnapshot/pluginScope`）与终局；`game-runner` 拥有装配动作、断言执行与席位；`game-domain` 只提供确定性函数（快照哈希、断言解析、计划/升级规则），不拥有存储。上述记录用稳定 id 与包名/版本关联，不复制第二份可修改的价格、政策或成功状态。

同步调用只用于权限、价格/政策快照、授权与状态校验以及事务提交；装配与真实运行是异步动作，通知/指标可异步，失败不反向改写已提交订单。**版本内容以 `game_plugin_snapshot` 的不可变字节为准**：发布抓取、运行从 `entryLocator` 加载，宿主后来装了什么不影响已授权运行。

## 4. Core Link Sequence

```mermaid
sequenceDiagram
  actor A as 作者
  actor B as 买家
  participant C as game-character
  participant K as game-kernel
  participant R as game-runner
  A->>C: 安装插件（宿主 Loader 事实）
  C->>C: refresh → 观察行 → 草稿/待归属
  A->>C: claims → operator verify → publish + versions
  C->>C: 发布即抓快照（game_plugin_snapshot：contentHash / entryLocator）
  B->>C: trials（version? 受限参数）
  C->>K: 创建试用 Goal/Run（goal.metadata.pluginSeat = 席位）
  K->>R: 派发（按 runId 的 license 计划）
  R->>C: 读确切版本快照；从 entryLocator import
  R->>R: 校验字节与 metadata.version → 枚举工具，记录 pluginFacts/pluginSnapshot/pluginScope
  R-->>K: 终局（completed/failed/stopped）
  R->>R: 断言在作用域释放前执行（tool-result/file/host-fact）
  K-->>C: 回写试用/案例终局（含断言证据）
  B->>C: orders（快照 + 扣款 + 作者收入 + 授权，同一事务）
  B->>K: 真实工作 Run（已授权版本，从快照装配）
  B->>C: feedback（绑定自己的真实 run）+ testcases（可执行断言）
  A->>C: 修复 → 新版本 + 新案例 → resolve（本反馈 pass 案例）→ upgrade
  Note over C: 版本/快照不可变，订单/授权/旧案例结论不改写
```

## 5. Failure And Recovery

- 装配任一步拒绝 → 已装内容**逆序清理**，稳定码（`PLUGIN_NOT_INSTALLED/NOT_LICENSED/VERSION_INCOMPATIBLE/VERSION_UNAVAILABLE/VERSION_MISMATCH/VERSION_CONFLICT/PERMISSION_DENIED/TOOL_NOT_REGISTERED`，见[错误码](./errors/)），Run 记录失败原因；不留下"看起来装好了"的假能力。
- 快照缺失（旧版本 0.1.0/0.2.0）→ `PLUGIN_VERSION_UNAVAILABLE` + `upgradeAvailable:'true'`，不退回宿主当前版本；快照字节或模块声明版本不符 → `PLUGIN_VERSION_MISMATCH`；同版本内容变化 → `PLUGIN_VERSION_CONFLICT`。
- 订单事务中任一步失败 → 整笔回滚；同 `requestId` 重放返回原订单，不二次扣款/发钱。
- 试用/测试案例未接运行端口 → `GAME_TRIAL_UNAVAILABLE`，绝不伪造 runId；接上后终局（成功/失败/到期）经 `failWithDelivery` 回写并去重；席位按 runId 释放，同人并发不串号。
- 宿主重启 → 商品/反馈/订单/授权与快照从库读回一致；未完成 Run 由内核恢复（租约与围栏），非终局 run 从 `run.pluginRun` 重建席位；重复事件不重复结算。
- 迁移 → 只发显式映射的授权；无映射行保持 pending；唯一索引在启动迁移中重建为真 UNIQUE（有重复则 `GAME_SCHEMA_REPAIR`）；重复执行幂等。

## 6. Current Status

| 能力 | 状态 |
| --- | --- |
| 安装观察 → 草稿 → 认证 → publish → 版本 → 商店 | 已落地并有真机证据（`economy-*.json`、`economy-01-store-public.png`） |
| 试用、订单、授权、升级、反馈、测试案例、工作台 | 已落地并有真机证据（`ten-acceptance-final.json`） |
| license 计划与真实装配、`pluginScope` | 已落地（`run_84a2806c…`、`run_65d29829…`） |
| 版本快照与快照装配（`entryLocator`、`pluginSnapshot`） | 已落地：`old-license-run-0.3.0.json`、`concurrent-trials.json` |
| 反馈归属 / 案例-反馈绑定 / 可执行断言 | 已落地：`feedback-ownership.json`、`feedback-case-resolve.json`、`trial-assertion-flow.json` |
| 按 runId 的试用席位（并发不串号、重启恢复） | 已落地：`concurrent-trials.json`、`buyer-pinned-trial-{old,new}.json` |
| 工作室共享授权（share/revoke/leave） | 已落地：`studio-sharing.json` |
| 面板七页签 | 已落地（`ui-smoke-*.png`、`ui-key-audit.json`）；试用版本选择器**未实现**（仅 API） |
| 退款接口、参考价、风险暂停（suspended 路由） | **未实现**（待办） |
| 完整每周经济指标 | **未实现**（仅有运行指标） |
| 真人可用性阈值 | **待测**（见[可用性](./usability/)） |
