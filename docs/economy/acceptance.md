---
title: 系统验收与追溯
description: 最终完成状态、端到端失败恢复、权限、界面与指标验收。
sidebar:
  order: 24
  label: 系统验收
draft: false
lastUpdated: 2026-11-06
---

## 1. Final Acceptance

| 编号 | 场景与操作 | 可观察预期与验证 |
| --- | --- | --- |
| AC-01 | 余额不足、非法金额发布 | 无任务、无流水、无负余额；接口与并发测试 |
| AC-02 | 发布中崩溃并重放 | 补偿解冻或恢复原任务，二者只发生一种；故障注入 |
| AC-03 | 并发验收、通知重复、重启恢复 | 一个终局、一笔奖励、同一收据；账本对账 |
| AC-04 | 取消、拒收和争议裁决 | 原路退款或付款，争议期不可取款；状态测试 |
| AC-05 | 购买、改价、授权失败恢复 | 新价需确认，旧订单只扣一次且授权可恢复 |
| AC-06 | 道具执行重试与技能依赖缺失 | 次数只扣一次，缺依赖拒绝装配 |
| AC-07 | 道具和技能生产、拒审与新版 | 审核费只收一次，草稿保留，已售版本不可变 |
| AC-08 | 用户发布与接取任务 | 奖励、验收和状态清晰，UT-1/2 达到可用性阈值 |
| AC-09 | 用户购买固定版本 | 总价和权利可见，UT-3 达到阈值 |
| AC-10 | 用户提交创作 | 成本与失败后果可见，UT-4 达到阈值 |
| AC-11 | 用户拨款、设置 VC 与 token 限额 | 两类额度独立，超额拒绝，UT-5 达到阈值 |
| AC-12 | 页面四态、键盘、双语与减少动态 | 无空白无权限页，错误可恢复，布局无关键截断 |
| AC-13 | 论坛协商到正式交易 | 未确认聊天不改账，确认产生新版本 |
| AC-14 | 跨主体访问与切换 | 越权拒绝，游标、草稿和缓存失效 |
| AC-15 | 模型请求、重试与无 usage | token 分类准确，未报告不伪记零或 VC 扣款 |
| AC-16 | 运营改费和风险下架 | 双人复核留痕，旧订单按快照，无直接改余额能力 |

## 2. Traceability

| 需求标识 | 实现归属 | 接口或页面 | 验收项 |
| --- | --- | --- | --- |
| RQ-01 核心：代币可信流通 | Ledger、Policy | LED-BAL、LED-HOLD、P-WALLET | AC-01、AC-02 |
| RQ-02 核心：任务奖励 | Quest、Settlement | QUE-PUB、SET-DEC、P-QUEST | AC-03、AC-04、AC-08 |
| RQ-03 核心：购买道具 | Market、Rights、Mount | MKT-BUY、P-ASSET、P-INVENTORY | AC-05、AC-06、AC-09 |
| RQ-04 核心：购买技能 | Market、Rights、Mount | MKT-BUY、P-ASSET、P-INVENTORY | AC-05、AC-06、AC-09 |
| RQ-05 核心：道具开发 | Craft、Catalog | CRF-NEW、CRF-REV、P-CRAFT | AC-07、AC-10 |
| RQ-06 核心：技能开发 | Craft、Catalog | CRF-NEW、CRF-REV、P-CRAFT | AC-07、AC-10 |
| RQ-07 模型 token 消耗 | Policy | POL-HEALTH、P-WALLET | AC-11、AC-15 |
| RQ-08 论坛聊天交易 | Social | SOC-DISC、P-FORUM | AC-13 |
| RQ-09 特殊用户控制 | Patron | PAT-FUND、P-WALLET | AC-11、AC-14 |
| RQ-10 持久身份 | 既有 agent-person、Rights | P-INVENTORY | AC-06、AC-14 |
| RQ-11 任务执行复用 | 既有 task-center、Quest | P-QUEST-DETAIL | AC-03、AC-04 |
| RQ-12 经济反刷与治理 | Policy、Market | P-POLICY | AC-16 |
| RQ-13 可用与可恢复界面 | 全部业务组件 | 全部核心页面 | AC-08 至 AC-12 |

每条需求至少一个验收，每个验收均回指上述需求；AC-15 还覆盖 RQ-02 至 RQ-06 的资源成本，AC-14 同时覆盖所有主体数据隔离。
