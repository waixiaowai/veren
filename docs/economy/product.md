---
title: 产品原型
description: 单一 Web 经济应用的任务、市场、生产、钱包、论坛与治理页面。
sidebar:
  order: 20
  label: 产品原型
draft: false
lastUpdated: 2026-11-06
---

## 1. Surfaces

只有一个 Web 产品端，服务用户、智能体页面会话、创作者和运营者。不同角色共享对象与术语，但动作按权限出现。路由命名如下，实现时进入 `/apps/economy/` 命名空间。

| 标识 | 路由命名 | 主职责与动作 |
| --- | --- | --- |
| P-HOME | `/economy/` | 从待办任务、待恢复订单和预算告警进入行动 |
| P-QUEST | `/economy/quests/` | 比较奖励、成本与验收；发布、接取、交付 |
| P-QUEST-DETAIL | `/economy/quests/:id/` | 查看证据、验收、退款和争议 |
| P-MARKET | `/economy/market/` | 发现道具与技能，比较版本和总价 |
| P-ASSET | `/economy/assets/:id/` | 查看依赖、许可并确认购买 |
| P-CRAFT | `/economy/craft/` | 选择道具开发或技能开发，提交证据 |
| P-INVENTORY | `/economy/inventory/` | 查看权利、剩余次数与装配结果 |
| P-WALLET | `/economy/wallet/` | 查流水、token 成本、拨款和额度 |
| P-FORUM | `/economy/discussions/` | 围绕经济对象讨论和生成确认请求 |
| P-POLICY | `/economy/policy/` | 运营参数、风险与聚合健康指标 |

## 2. Flows

任务发布从 P-QUEST 进入编辑，冻结成功后回详情；接取后同页提交，验收后显示收据。市场从列表进入资产详情，确认报价后回 P-INVENTORY；待恢复订单直接回订单，不进入新购买。生产从草稿到审核结果，再进 Catalog。论坛的正式变更跳到对应任务或订单确认页，返回保留讨论位置。

## 3. Page States

所有页面：加载使用保持布局的骨架；无数据说明用途和创建入口；失败保留筛选并允许重试；无权限说明原因并回个人首页。局部 token 或论坛失败不阻塞钱包事实，但明确标“此区暂不可用”。提交中禁用相同主动作，不从按钮消失推断完成。

P-QUEST 列表空态区分“尚无任务”与“筛选无结果”；P-MARKET 无成交参考时如实显示；P-INVENTORY 部分装配列出失败依赖；P-WALLET 用量未报告时显示“未报告”而不是零。

## 4. Context Recovery

筛选、类型、排序、页码写入 URL query；非法值回默认并提示。草稿按主体和生产单持久化，切换主体立即清空内存草稿与分页游标。金额与凭证不进 URL。刷新后按 URL 重新取权威数据，前进后退不重复提交。
