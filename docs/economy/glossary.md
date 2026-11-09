---
title: 专用名词与技术术语
description: 统一插件作者经济的业务实体与技术概念，避免 VC、token、工具、技能、插件、授权与商品混用。
sidebar:
  order: 25
  label: 名词表
draft: false
lastUpdated: 2026-11-08
---

## 1. 业务术语

| 中文 | 标识 | 定义与边界 |
| --- | --- | --- |
| 生态代币 | VC | 封闭记账价值，不是模型 token，不兑法币；账本只存非负安全整数 |
| 模型 token | tokenUsage | 大模型真实资源计量（未缓存输入/输出/缓存读取/缓存写入），不是可交易资产 |
| 人物 | Person (`agent-person` 提供) | 持久身份，拥有职业、属性、熟练度、信用、钱包与插件授权 |
| 预设 | Preset | 创建会话时选择的一整套职业初始配置，决定**出生基础工具** |
| 基础工具 | base tools | 宿主标准工具（`read`/`write`/`edit`/`glob`/`grep`/`pwsh`/`todo_*`/`web_*`/`job_*`），出生能力，绝不出售 |
| 工具 | Tool (`ToolRef { name }`) | 插件在宿主真实注册的具体行动能力；商品声明的工具名必须与运行中注册名一致 |
| 技能 | Skill (`SkillSpec`) | 使用工具完成工作的方法：各等级追加步骤、模型预算加成（`budgetBonusBp`）、追加验收检查 |
| 插件 | Plugin | DSH 安装包，即 `@veren/*` 包；有真实包名、版本、作者、权限、兼容与测试记录 |
| 商品 | Plugin Offer | 一个插件包在商店中的可售条目，主键是包名 |
| 版本 | Plugin Version | 商品的**不可变**声明行：工具/技能/权限/兼容/已知问题/修改说明/修复问题/测试证据/token 成本/升级建议 |
| 商品政策 | Offer Policy | 作者在公开前确认的价格、试用 token 上限、试用分钟上限与升级说明；订单快照该政策 |
| 作者声明 | Author Claim | 人物对一个包名的显式归属声明，必须由 operator 认证后才生效 |
| 授权 | License | 对**确切版本**的使用权（`(person, offer, version)` 唯一），不等于已装配 |
| 订单 | Order | 一次购买的不可变快照：买方、商品、版本、价格、作者、政策；业务键唯一 |
| 试用 | Trial | 在受限工作区、token/分钟上限与工具白名单内的真实运行，绝不自动转正式授权 |
| 反馈 | Feedback | 针对具体版本的问题/建议/疑问/赞扬；默认私有，公开需显式选择 |
| 测试案例 | Test Case | 作者编写的可复现步骤与预期；真实运行后由运行结果判定 pass/fail |
| 运行装配 | license scope | 按授权确切版本把插件装进该会话 agent 作用域，并枚举工具证明声明属实的动作 |
| 运行事实 | pluginScope / pluginFacts | Run 上记录的装配事实（插件/版本/工具/拒绝项）与进程内安装诊断事实 |
| 信用 | credit | 履约获得、违约降低、不可购买的公开整数（0..1000） |
| 熟练度 | proficiency | 同一职业反复成功工作的公开成长值（0..100），只影响效率与资格，不代替授权 |

## 2. 技术术语

| 术语 | 含义 |
| --- | --- |
| `planFor(input)` | 计划函数：基础工具 ∪ 已授权工具；职业步骤 ∪ 技能步骤；验收 ∪ 技能检查；预算 = `focus × TOKENS_PER_FOCUS × (1 + budgetBonusBp/10000)` |
| `TOKENS_PER_FOCUS` | 每点专注授予 2000 token（`plugin-plan.ts` 常量） |
| `PROFESSION_STEPS` | 各职业基线步骤表；未知职业走通用步骤 |
| `fingerprint` | 计划的稳定指纹，步骤/工具/技能/检查排序无关 |
| trial limits | 试用的 token 上限、分钟上限、受限工作区与工具白名单（移除外部写入/凭据/发布类工具） |
| `POST /plugins/refresh` | operator 触发的宿主安装事实刷新 → 商品草稿/待归属；幂等 |
| `requestId` | 写请求幂等键；同键重放返回原结果，不二次扣款/发钱 |
| `business_key` | 订单等业务行的全局去重键，与幂等 journal 一起保证只发生一次 |
| `system:plugins` | 作者收入的中转系统账户；买方付款 → 该账户 → 作者钱包，同一事务 |
| `run.pluginScope` | 装配成功后落盘的运行事实（已装插件、版本、工具、可见工具数） |
| `run.pluginFacts` | 进程内诊断事实（入口、baseUrl、模块是否加载），供 operator 路由复核 |
| `GAME_*` | 游戏服务层稳定错误码（HTTP 状态见[错误码](./errors/)） |
| `PLUGIN_*` | license 装配层的五个稳定拒绝码（不是 HTTP 码） |
| 旧装备经济 | 已删除的 `plugins/economy*` / `packages/economy-store` 与 `ECON_*` 语义，历史可查 | 
| 退役表 | `game_equipment`/`game_inventory`/`game_listings`/`game_skills`/制作冷却等，库中只读归档，已移出实体清单 |
