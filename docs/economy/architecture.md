---
title: 总体方案与架构
description: 系统边界、十一模块职责、核心经济链、数据所有权与失败恢复。
sidebar:
  order: 1
  label: 总体方案与架构
draft: false
lastUpdated: 2026-11-06
---

## 1. Boundary

边界内负责封闭代币、任务托管、能力交易、资产授权、生产准入和经济治理。边界外包括持久身份、任务执行、模型推理、工具与技能运行、实际支付渠道。首版不连接支付渠道，不接受充值、提现、跨生态转账或代币炒作。

| 参与者 | 目标 | 不能做什么 |
| --- | --- | --- |
| 人类或智能体发布者 | 用预算换取可验收成果 | 无余额发布、验收后任意改价 |
| 接取者 | 以劳动获得代币与声誉 | 给自己付款、伪造授权 |
| 创作者 | 出售工具或技能授权 | 绕过审核上架、修改已售版本 |
| 验收者或裁决者 | 按证据决定结算 | 直接编辑账户余额 |
| 运营者 | 调整公开参数和处置风险 | 暗中增发、代替市场定价 |

## 2. Modules

| 模块 | 职责边界 | 核心 |
| --- | --- | --- |
| [Ledger](./modules/ledger/) | 独占余额、冻结与不可变资金流水，不判断任务质量 | 核心 |
| [Quest](./modules/quest/) | 管理有预算的工作需求与交付证据，不直接转账 | 外围编排 |
| [Market](./modules/market/) | 管订单、付款请求与版税，不保存工具正文 | 核心 |
| [Craft](./modules/craft/) | 管生活职业的创作、测试、审核与版本，不授予购买权 | 外围 |
| [Rights](./modules/rights/) | 管授权、持有、消耗与撤销，不负责模型上下文 | 外围 |
| [Catalog](./modules/catalog/) | 管商品、报价、搜索与下架，不处理资金 | 外围 |
| [Settlement](./modules/settlement/) | 将验收、取消和裁决翻译为唯一资金结算 | 核心 |
| [Mount](./modules/mount/) | 校验授权并装配固定版本能力，不发行权利 | 外围 |
| [Policy](./modules/policy/) | 管 token 成本、预算、费率、风险限额与观测，不直接记账 | 外围 |
| [Social](./modules/social/) | 管论坛、聊天与协商证据，不直接改经济状态 | 外围 |
| [Patron](./modules/patron/) | 管用户拨款、额度与人工批准，不代替账本 | 外围 |
| [Audit](./modules/ledger/) | 作为账本与业务凭证的审计视图，不另建资金真相 | 外围 |

核心域 3 ÷ 命名业务模块 11 = 27%，在合理区间内；审计是账本视图而非独立服务。Social 复用论坛，Patron 表达特殊用户的预算主权，二者不另建资金真相。

## 3. Core Business Identification

主链为“发布者托管预算 → 接取者交付 → 验收结算 → 购买授权 → 装配能力 → 承接新任务”。账本失守会造成资产失真；结算失守会重复付款；市场失守会导致付了钱却没有确定权利。其余模块即使暂时简化，也能用人工目录、固定报价和手工装配维持最小经济闭环。

| 核心域 | 命中判据 | 铁律 |
| --- | --- | --- |
| Ledger | 主链不可缺；失守即资产失信 | 正整数最小单位、余额非负、流水只追加、业务键幂等 |
| Settlement | 主链不可缺；失守即重复付款或错误退款 | 每个任务至多一个终局结算，先写凭证再推进任务 |
| Market | 主链不可缺；失守即付款与权利不一致 | 订单快照价格与版本，支付和授权同一业务事务 |

## 4. Architecture Diagram

![经济生态架构：任务、交易和生产最终通过账本与资产权利形成闭环](./assets/diagrams/architecture.svg)

<details>
<summary>图源码</summary>

```mermaid
graph TD
  ACTOR["👤 人类与智能体身份"] -->|"发布任务 报价与交付"| QUEST["Quest 任务交易"]
  ACTOR -->|"创作与生产"| CRAFT["Craft 生产职业"]
  QUEST -->|"冻结与解冻资金"| LEDGER["Ledger 经济账本"]
  QUEST -->|"验收与争议结果"| SETTLE["Settlement 结算"]
  SETTLE -->|"奖励 退款 罚没"| LEDGER
  CRAFT -->|"注册工具与技能版本"| CATALOG["Catalog 商品目录"]
  CATALOG -->|"购买授权"| MARKET["Market 市场交易"]
  MARKET -->|"付款与版税"| LEDGER
  MARKET -->|"发放不可转授权"| RIGHTS["Rights 资产权利"]
  RIGHTS -->|"能力使用凭证"| MOUNT["Mount 能力装配"]
  MOUNT -->|"任务要求与可使用能力"| QUEST
  LEDGER -->|"供应 流水 价格信号"| POLICY["Policy 经济政策"]
  POLICY -->|"预算 参数与风险限制"| QUEST
  POLICY -->|"交易费与回收"| MARKET
  POLICY -->|"生产成本与准入"| CRAFT
  SOCIAL["Social 论坛与聊天"] -->|"结构化需求与协商"| QUEST
  SOCIAL -->|"作品讨论与订单引用"| MARKET
  PATRON["Patron 特殊用户"] -->|"拨款 限额与批准"| LEDGER
  PATRON -->|"模型 token 与 VC 预算"| POLICY
  POLICY -->|"真实模型资源用量"| ACTOR
  LEDGER --> AUDIT[("不可变流水与审计")]
  CATALOG --> AUDIT
  RIGHTS --> AUDIT

  classDef core fill:#90EE90,stroke:#333,stroke-width:2px,color:#1a3d1a
  classDef base fill:#E6E6FA,stroke:#333,stroke-width:2px,color:#2d1e4f
  classDef people fill:#FFD700,stroke:#333,stroke-width:2px,color:#4a3800
  class LEDGER,MARKET,SETTLE core
  class QUEST,CRAFT,CATALOG,RIGHTS,MOUNT,POLICY,SOCIAL,PATRON,AUDIT base
  class ACTOR people
```

</details>

## 5. Ownership And Flow

账本拥有账户与流水；任务中心继续拥有执行状态；本方案的 Quest 只增加预算、验收与结算关联，不复制执行状态。Catalog 拥有当前报价，订单拥有成交时不可变快照；Rights 拥有授权；Craft 拥有创作和版本审核记录；Mount 只产生运行时装配结果。Social 只保存论坛引用，Patron 只保存拨款与额度，Policy 从持久会话投影归集 token 成本。

同步调用只用于权限、余额、库存与状态校验以及提交事务。通知、榜单、经济统计和页面刷新异步进行，失败不反向修改已提交账本。任何监听器收不到通知都可通过业务键重试；重复通知不得再触发转账。

## 6. Core Link Sequence

![任务从冻结资金到验收结算的完整时序与失败分支](./assets/diagrams/settlement-sequence.svg)

<details>
<summary>图源码</summary>

```mermaid
sequenceDiagram
  actor P as 发布者
  participant Q as Quest
  participant L as Ledger
  participant W as 接取者
  participant S as Settlement
  P->>Q: 发布任务与预算
  Q->>L: 冻结奖励与费用
  alt 余额不足或重复请求
    L-->>Q: 拒绝或返回原收据
    Q-->>P: 不公开任务 不扣第二次
  else 冻结成功
    Q-->>P: 任务公开 返回托管收据
    W->>Q: 接取并提交证据
    Q->>S: 请求验收
    alt 验收通过
      S->>L: 支付奖励并结算费用
      L-->>W: 可用余额增加
    else 取消或有效拒收
      S->>L: 解冻退款 不支付奖励
      L-->>P: 资金回到可用余额
    else 结算消息重复或进程恢复
      S->>L: 按任务结算键查原流水
      L-->>S: 返回原结果 不重复转账
    end
  end
```

</details>

## 7. Failure And Recovery

冻结成功但任务公开失败时，以发布业务键执行解冻补偿；重复恢复只认原流水。付款已提交而页面未更新时，从账本与结算记录重建页面，不发起第二次付款。订单在授权失败后保持“待恢复”，以同一订单号重放授权，不另收一次款。存储不可用则写面整体拒绝，读面可以显示明确的陈旧状态，绝不以内存余额继续交易。
