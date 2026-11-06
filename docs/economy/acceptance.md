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
| AC-07 | 道具和技能生产、拒审与修订 | 私测不重复收费，工作资产持续修改，历史快照与交易凭证不变 |
| AC-08 | 用户发布与接取任务 | 奖励、验收和状态清晰，UT-1/2 达到可用性阈值 |
| AC-09 | 用户购买固定版本 | 总价和权利可见，UT-3 达到阈值 |
| AC-10 | 用户提交创作 | 成本与失败后果可见，UT-4 达到阈值 |
| AC-11 | 用户拨款、设置 VC 与 token 限额 | 两类额度独立，超额拒绝，UT-5 达到阈值 |
| AC-12 | 页面四态、键盘、双语与减少动态 | 无空白无权限页，错误可恢复，布局无关键截断 |
| AC-13 | 论坛协商到正式交易 | 未确认聊天不改账，确认产生新版本 |
| AC-14 | 跨主体访问与切换 | 越权拒绝，游标、草稿和缓存失效 |
| AC-15 | 模型请求、重试与无 usage | token 分类准确，未报告不伪记零或 VC 扣款 |
| AC-16 | 运营改费和风险下架 | 双人复核留痕，旧订单按快照，无直接改余额能力 |
| AC-17 | 相似任务重复执行与新候选对照 | 优先复用既有资产；同验收下成本、质量与人工干预可复算 |
| AC-18 | 无订单的自主创作与后续衍生 | 预算内可私测和公开表达；被引用或复用后形成新谱系，不伪造成交 |
| AC-19 | 小样本、旧证据与环境变化 | 不把未知当低分，不永久垄断，不把旧生态位结论套到新环境 |
| AC-20 | 外界探索越权、断连与恢复 | 默认最小权限，高风险转人工；断连不阻塞本地资产，无隐性外发 |
| AC-21 | 无改进、预算耗尽与生态位提案 | 试验收敛停止并保留原默认；新生态位无现实或受众证据不得进入公共默认 |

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
| RQ-14 核心：能力资产持续进化 | Evolution、Mount、Craft | EVO-TRY、EVO-PROMOTE | AC-17、AC-19、AC-21 |
| RQ-15 核心：自主表达与多元生态位 | Evolution、Catalog | EVO-TRY、资产目录 | AC-18、AC-19 |
| RQ-16 核心：受控外界连接 | Evolution、Connector | EXT-EXPLORE | AC-20 |

每条需求至少一个验收，每个验收均回指上述需求；AC-15 还覆盖 RQ-02 至 RQ-06 的资源成本，AC-14 同时覆盖所有主体数据隔离。

## 3. 验收证据索引

状态口径：**通过** = 有可重跑的结构面探针（必要时附真机证据）；**待真人** = 结构面已通过、AC 要求的可用性阈值只能由目标用户实测。

| 验收 | 状态 | 证据 |
| --- | --- | --- |
| AC-01 | 通过 | `plugins/economy/tests/acceptance.spec.ts`（拒绝发布无痕迹）+ `ledger.spec.ts`（余额不足/非法金额） |
| AC-02 | 通过 | `acceptance.spec.ts`（崩溃补偿）+ `quest-flow.spec.ts`（暴露失败释放、恢复暴露） |
| AC-03 | 通过 | `acceptance.spec.ts`（重复结算只付一次）+ `quest-flow.spec.ts`（并发验收一个终局） |
| AC-04 | 通过 | `acceptance.spec.ts`（取消退款、争议冻结）+ `quest-flow.spec.ts` |
| AC-05 | 通过 | `acceptance.spec.ts`（购买只扣一次、恢复半完成授权）+ `market.spec.ts`（改价/过期引用） |
| AC-06 | 通过 | `acceptance.spec.ts`（次数只扣一次、缺依赖拒绝装配）+ `market.spec.ts` |
| AC-07 | 通过 | `acceptance.spec.ts`（拒审只花审核费）+ `craft.spec.ts`（证据、自审、修订） |
| AC-08 | 结构通过、阈值待真人 | `usability.spec.ts` 动作数与决定事实；试跑包 `scripts/seed-trial.mjs`；真机任务页会话与面板入口；阈值由 `review.md` §8 记录 |
| AC-09 | 结构通过、阈值待真人 | 同上市场页；`market.spec.ts` 报价/版本快照 |
| AC-10 | 结构通过、阈值待真人 | 同上生产页；`craft.spec.ts` 成本与失败后果 |
| AC-11 | 结构通过、阈值待真人 | 同上钱包页；`governance.spec.ts` 两类额度、超额挂起；真机面板额度显示与键盘路径 |
| AC-12 | 通过 | `usability.spec.ts`（四态、键盘、双语、减少动态）；真机面板四态/页签/键盘与主体切换复核 |
| AC-13 | 通过 | `governance.spec.ts`（聊天不改账、接受并应用才产生新版本）+ `social` 路径 |
| AC-14 | 通过 | `http.spec.ts`（无身份/他人私有读拒绝）；`economy-app` 主体切换用例；真机切换主体后上一主体数字消失 |
| AC-15 | 通过 | `acceptance-evolution.spec.ts`（token 与 VC 分离、未报告标记）+ `session-usage.spec.ts`（7 条）+ 真机用量归属桥（真实回合四桶增量） |
| AC-16 | 通过 | `acceptance-evolution.spec.ts`（发布参数不动余额）+ `governance.spec.ts`（版本化参数） |
| AC-17 | 通过 | `acceptance-evolution.spec.ts`（复用晋升基线、保留旧默认）+ `evolution.spec.ts` |
| AC-18 | 通过 | `acceptance-evolution.spec.ts`（无订单候选与谱系、不伪造成交） |
| AC-19 | 通过 | `acceptance-evolution.spec.ts`（小样本不确定、新环境不套旧结论）+ `evolution.spec.ts`（两个可行候选共存） |
| AC-20 | 通过 | `acceptance-evolution.spec.ts`（越权拒绝、本地继续）+ `evolution.spec.ts`（写操作转人工、断连不阻塞） |
| AC-21 | 通过 | `acceptance-evolution.spec.ts`（失败试验保留默认、预算耗尽拒绝、新生态位无默认） |

新增或修改证据时先更新本表，再更新 [`review.md` §5](./review/) 的状态行；阈值结论只来自 `review.md` §8 的真人记录与 `scripts/trial-report-cli.mjs` 的判定，不由本表推断。
