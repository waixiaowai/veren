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

`game-character` 拥有观察、商品、版本、作者声明、订单、授权、试用、反馈与测试案例行；`game-kernel` 拥有 Goal/Run 与终局事实；`game-runner` 拥有装配动作与 `run.pluginScope` 事实，并写入 `pluginFacts` 诊断；`game-domain` 只提供确定性函数，不拥有存储。上述记录用稳定 id 与包名/版本关联，不复制第二份可修改的价格、政策或成功状态。

同步调用只用于权限、价格/政策快照、授权与状态校验以及事务提交；装配与真实运行是异步动作，通知/指标可异步，失败不反向改写已提交订单。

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
  B->>C: trials（受限参数）
  C->>K: 创建试用 Goal/Run
  K->>R: 派发（license 计划）
  R->>R: 按授权版本装配 + 枚举工具，记录 pluginScope
  R-->>C: 终局回报（passed/failed/stopped）
  B->>C: orders（快照 + 扣款 + 作者收入 + 授权，同一事务）
  B->>K: 真实工作 Run（已授权版本）
  K->>R: 派发与装配
  B->>C: feedback + testcases
  A->>C: 修复 → versions 0.x+1 → upgrade
  Note over C: 版本不可变，订单/授权历史不改写
```

## 5. Failure And Recovery

- 装配任一步拒绝 → 已装内容**逆序清理**，五个稳定码（见[错误码](./errors/)），Run 记录失败原因；不留下"看起来装好了"的假能力。
- 订单事务中任一步失败 → 整笔回滚；同 `requestId` 重放返回原订单，不二次扣款/发钱。
- 试用/测试案例未接运行端口 → `GAME_TRIAL_UNAVAILABLE`，绝不伪造 runId；接上后终局（成功/失败/到期）经 `failWithDelivery` 回写并去重。
- 宿主重启 → 商品/反馈/订单/授权从库读回一致；未完成 Run 由内核恢复（租约与围栏），重复事件不重复结算。
- 迁移 → 只发显式映射的授权；无映射行保持 pending；重复执行幂等。

## 6. Current Status

| 能力 | 状态 |
| --- | --- |
| 安装观察 → 草稿 → 认证 → publish → 版本 → 商店 | 已落地并有真机证据（`economy-*.json`、`economy-01-store-public.png`） |
| 试用、订单、授权、升级、反馈、测试案例、工作台 | 已落地并有真机证据（`ten-acceptance-final.json`） |
| license 计划与真实装配、`pluginScope` | 已落地（`run_84a2806c…`、`run_65d29829…`） |
| 面板七页签 | 已落地（`ui-smoke-*.png`） |
| 退款接口、参考价、风险暂停（suspended 路由） | **未实现**（待办） |
| 完整每周经济指标 | **未实现**（仅有运行指标） |
| 真人可用性阈值 | **待测**（见[可用性](./usability/)） |
