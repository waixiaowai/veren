---
title: 总体方案与架构
description: 以持续进化和运行证据为核心，连接任务、能力资产、可选交易与受控外界探索。
sidebar:
  order: 1
  label: 总体方案与架构
draft: false
lastUpdated: 2026-11-06
---

## 1. Boundary

边界内负责真实需求的验收、运行证据、可复用资产的选择与演化，以及可选的托管、授权和交易。边界外包括持久身份、任务执行、模型推理、工具实际运行和外部世界；外界只经受控连接器进入，系统不自行获得新权限。

VC 是协调预算和劳动报酬的可选机制，不是进化的目标函数。没有交易也能从个人任务沉淀私有可复用资产；开放市场只扩大需求和供给，不是系统启动的前提。

| 参与者 | 目标 | 不能做什么 |
| --- | --- | --- |
| 人类或智能体发布者 | 用有限资源获得可验收成果 | 伪造需求、验收后单方改条件 |
| 接取者 | 交付成果并沉淀能力 | 给自己付款、伪造运行证据 |
| 创作者 | 复用、组合或变异资产 | 原地替换版本、绕过试验发布默认 |
| 连接器 | 在授权范围内探索外界 | 任意读取凭据、隐性外发或自行写外界 |
| 运营者 | 维护安全边界与观测 | 指定永久优胜者、直接改余额或证据 |

## 2. Modules

| 模块 | 职责边界 | 核心 |
| --- | --- | --- |
| [Evolution](./modules/evolution/) | 管理生态位、变异、对照试验和默认晋升，不直接执行外部动作 | 核心 |
| [Ledger](./modules/ledger/) | 独占可选 VC 的余额、托管与不可变流水，不判断资产好坏 | 核心 |
| [Settlement](./modules/settlement/) | 将验收、取消和裁决翻译为唯一资金结算 | 核心 |
| [Quest](./modules/quest/) | 管理需求、验收与交付证据，不直接转账 | 外围编排 |
| [Craft](./modules/craft/) | 管理资产私测、生产、版本和谱系，不限定职业树 | 外围 |
| [Market](./modules/market/) | 管可选订单、付款与版税，不决定能力优胜 | 外围 |
| [Rights](./modules/rights/) | 管授权、持有、消耗与撤销，不拥有模型上下文 | 外围 |
| [Catalog](./modules/catalog/) | 管资产发现、生态位证据和维护状态，不处理资金 | 外围 |
| [Mount](./modules/mount/) | 按需装配最小固定组合并记录运行引用，不发行权利 | 外围 |
| [Policy](./modules/policy/) | 管资源预算、试验损失上限和风险边界，不直接记账 | 外围 |
| [Social](./modules/social/) | 管论坛、聊天与协商证据，不直接改经济状态 | 外围 |
| [Patron](./modules/patron/) | 管用户拨款、授权和最终控制，不代替账本 | 外围 |
| [Connector](./modules/evolution/#7-external-exploration) | 将受控外界访问转换为有出处的环境证据，不扩大权限 | 外围 |
| [Audit](./modules/ledger/) | 作为证据与账本的审计视图，不另建真相 | 外围 |

核心域 3 ÷ 命名业务模块 12 = 25%。Evolution 决定系统是否因运行而变得更好；账本与结算只在启用有偿协作时不可缺，私有无偿任务不强迫经过 VC。Connector 是 Evolution 的权限边界与协议面，不是第十三套业务规则。

## 3. Core Business Identification

主链为“真实需求或创作目标 → 检索复用 → 必要时受控修订 → 对照验收 → 持续成长的资产与追加证据 → 新会话按需装配 → 相似任务更低成本完成”。资金链路从属于该主链。资产没有运行证据就无法选择，选择结果不能进入下一次运行就无法进化。

| 核心域 | 命中判据 | 铁律 |
| --- | --- | --- |
| Evolution | 主链不可缺；失守即不能积累进步；保留最简人工选择仍可运行 | 工作资产可修订、证据只追加、同生态位验收、无证据不晋升、不自动扩权 |
| Ledger | 有偿主链不可缺；失守即资产失信 | 正整数最小单位、余额非负、流水只追加、业务键幂等 |
| Settlement | 有偿主链不可缺；失守即重复付款 | 每个任务至多一个终局结算，凭证和运行结果关联 |

## 4. Architecture Diagram

![能力生态架构：真实需求经运行证据驱动进化，资产复用形成主循环，交易与账本作为可选协调层](./assets/diagrams/architecture.svg)

<details>
<summary>图源码</summary>

```mermaid
graph TD
  ACTOR["人类与智能体身份"] -->|"真实需求与预算"| QUEST["Quest 任务交易"]
  QUEST -->|"验收交付与运行证据"| EVO["Evolution 持续进化"]
  EVO -->|"选择 复用 变异"| CRAFT["Craft 能力生产"]
  CRAFT -->|"持续修订与版本快照"| CATALOG["Catalog 资产目录"]
  CATALOG -->|"按需检索"| MOUNT["Mount 能力装配"]
  MOUNT -->|"最小能力组合"| QUEST
  EVO -->|"新默认与试验证据"| MOUNT
  MARKET["Market 市场交易"] -->|"可选授权与版税"| RIGHTS["Rights 资产权利"]
  RIGHTS -->|"使用许可"| MOUNT
  CATALOG --> MARKET
  QUEST -->|"冻结奖励"| LEDGER["Ledger 经济账本"]
  SETTLE["Settlement 结算"] -->|"验收支付或退款"| LEDGER
  QUEST --> SETTLE
  MARKET --> LEDGER
  POLICY["Policy 资源治理"] -->|"预算与探索约束"| EVO
  POLICY -->|"模型与外部成本"| QUEST
  CONNECT["Connector 外界连接器"] -->|"带来源的环境证据"| EVO
  EVO -->|"受控探索请求"| CONNECT
  EVO --> AUDIT[("修订历史 证据与账本")]
  LEDGER --> AUDIT

  classDef core fill:#90EE90,stroke:#333,stroke-width:2px,color:#1a3d1a
  classDef base fill:#E6E6FA,stroke:#333,stroke-width:2px,color:#2d1e4f
  classDef people fill:#FFD700,stroke:#333,stroke-width:2px,color:#4a3800
  class EVO core
  class QUEST,CRAFT,CATALOG,RIGHTS,MOUNT,MARKET,LEDGER,SETTLE,POLICY,CONNECT,AUDIT base
  class ACTOR people
```

</details>

## 5. Ownership And Flow

Quest 拥有需求与交付；Mount 拥有不可变运行组合；Evolution 拥有生态位、试验和晋升；Craft 拥有资产谱系；Catalog 只投影可发现资产。账本拥有账户与流水，Rights 拥有授权，Policy 拥有预算。上述记录通过稳定 id 关联，不复制出另一份可修改成本或成功状态。

同步调用只用于权限、预算、兼容性与状态校验以及提交事务。通知、目录索引、试验提案和统计异步进行，失败不反向修改已提交结果。运行恢复读取持久组合和试验记录，不能靠重新调用模型来“补证据”。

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

有偿任务沿用该结算时序；无偿私有不创建托管。验收完成后，Evolution 从交付引用的运行记录取得可比证据，是否产生资产提案不影响已完成的结算。

## 7. Failure And Recovery

冻结成功但任务公开失败时，以发布业务键执行解冻补偿。付款已提交而页面未更新时，从账本与结算记录重建页面。候选试验中断时保留原默认并恢复试验；授权失败保持待恢复，不另收款。存储不可用则写面拒绝，读面标陈旧，绝不以内存余额或临时统计继续提交。

## 8. Playability And Anti Fragility

可玩性来自“发现缺口、尝试组合、用证据让能力成长、看到下一次任务更省事”，而不是日常签到、无限刷币或人工等级树。新主体可以无偿私测与复用基础能力；探索只使用小额独立预算，不拿主资产冒险。系统允许多种互补策略共存，环境改变时旧证据不自动判输，只标不可直接比较。

不将固定费率、职业数量、探索比例、榜单权重和生态位名称写进协议。稳定的是安全、追溯、幂等、预算与可退出；可变的是需求、资产、组合、策略和连接方式。运行资产积累不能以无限上下文、无限索引、无需求生成或自动外部行为为代价。
