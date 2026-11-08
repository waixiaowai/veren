---
title: 智能体插件经济最终方案
description: 以人物、工具、技能和插件作者为核心，安装自动起草商品，试用反馈与测试案例推动插件版本升级；当前实现为 game-domain / game-kernel / game-runner / game-character / game-ui。
sidebar:
  order: 0
  label: 封面与目录
draft: false
lastUpdated: 2026-11-08
---

## Summary

一句话：智能体人物使用工具与技能完成真实工作；插件作者把新的工具与技能带进世界；**插件安装自动形成商店草稿，其他人物试用与购买授权，反馈和测试案例推动作者发布可追溯的新版本。**

这是传统经营游戏，不是自主进化实验。工具与技能是唯一能力资产，插件是它们的安装与分发载体；没有装备、装备槽、耐久、抽象材料、配方或工作区扩容等平行概念。

## Core Architecture

| 层 | 包 | 职责 |
| --- | --- | --- |
| 纯规则 | `packages/game-domain` | 人物属性、工作、插件经济（`plugin-economy`/`plugin-plan`/`plugin-upgrade`）与稳定指纹，不碰宿主与存储 |
| 运行内核 | `plugins/game-kernel` | 持久 Goal/Run、租约与围栏、调度与恢复、终局与指标 |
| 运行装配 | `plugins/game-runner` | 按授权版本做计划（`license-plan`）、在真实 agent 作用域装配并证明工具面（`license-scope`）、试用/测试案例运行桥（`economy-bridge`） |
| 游戏服务 | `plugins/game-character` | `/game/character/api`：商品、版本、作者声明、订单、授权、试用、反馈、测试案例、作者工作台 |
| 浏览器面板 | `plugins/game-ui` | 宿主游戏面板七页签：角色、委托、插件商店、作者、指标、工作室、计划 |

具体契约见[插件作者经济改造契约](./plugin-economy/)，落地与真机证据见[实现与真机证据](./implementation/)。

普通人物循环：**工作 → 验收 → VC、熟练度与信用 → 取得插件授权（工具与技能）→ 完成更复杂工作。**

插件作者循环：**开发并安装插件 → 自动形成商品草稿 → 作者声明与 operator 认证 → 确认价格与试用政策并公开 → 试用与购买 → 反馈与测试案例 → 修复并发布新版本。**

## Final Design

| 章节 | 内容 | 状态 |
| --- | --- | --- |
| [插件经济最终方案](./game-economy/) | 人物、工具、技能、作者、自动上架、试用、升级、委托与工作室 | 产品基线（唯一设计口径） |
| [插件作者经济改造契约](./plugin-economy/) | 概念、数据表、路由、运行装配、迁移、十条验收映射 | 实现契约 |
| [实现与真机证据](./implementation/) | 真实包、路由、真机验收与残留缺陷（§23–§25） | 唯一实现事实来源 |
| [社会世界模型](./world-model/) | 人类社会的需要、资源、劳动、分工与交换类比 | 辅助理解 |
| [运行内核重构](./runtime-redesign/) | Goal/Run 内核、license 计划与装配、恢复要求 | 运行说明 |

## Archive

其余章节（产品、体验、组件、UI、规则、状态、数据、接口、错误、权限、验收、可用性）已按**插件作者经济口径**重写，与当前代码一致；其中出现的历史名称只作追溯用途。

旧的装备经济应用 `plugins/economy`、`plugins/economy-app`、`plugins/economy-bundle`、`plugins/economy-ui` 与 `packages/economy-store` 已删除（commit 历史可查），其 `/apps/economy/...` 页面、装备/材料/耐久/配方/市场挂单与 `ECON_*` 错误码不再是本方案的一部分。`packages/economy-domain` 仅作为钱包与金额词汇被 `game-domain`/wallet 复用保留。

旧 Evolution、Niche、Candidate、Trial、Baseline 与装备/材料模型均不属于当前运行方案。

## Deliverables

```text
docs/economy/
  index.md                 当前设计入口
  game-economy.md          插件经济最终方案（产品基线）
  plugin-economy.md        实现契约（概念/表/路由/装配/迁移/验收映射）
  implementation.md        实现与真机证据（§23–§25）
  architecture.md          架构、模块归属与核心链路
  rules.md                 经济规则：VC、token、价格、试用、升级、作者责任
  states.md                商品/版本/试用/订单/反馈/测试/授权的状态模型
  data.md                  真实表结构与字段语义
  api.md                   真实 HTTP 路由与面板调用
  errors.md                GAME_* 与 PLUGIN_* 稳定错误码
  permissions.md           主体、作者认证、operator 与隔离
  acceptance.md            十条验收与真机证据索引
  usability*.md            可用性任务、指标与试运行口径（阈值待真人）
  review.md                校验记录、决策与假设
  world-model.md           社会世界模型
  runtime-redesign.md      运行内核与装配
```

> 状态：领域、数据、路由、装配与面板已落地（Phase A/B/C），十条验收有真机证据；退款、价格参考、完整经济指标与真人可用性阈值仍是待办，见[验收](./acceptance/)与[校验记录](./review/)。
