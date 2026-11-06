---
title: 状态模型
description: 任务资金、订单和生产单的状态转移与非法操作。
sidebar:
  order: 17
  label: 状态模型
draft: false
lastUpdated: 2026-11-06
---

## 1. Quest States

![任务资金从草稿、托管到支付或退款的状态机](./assets/diagrams/states.svg)

<details>
<summary>图源码</summary>

```mermaid
stateDiagram-v2
  [*] --> Draft: 编辑任务
  Draft --> Funded: 冻结成功
  Funded --> Open: 公开任务
  Open --> Claimed: 接取成功
  Claimed --> Submitted: 提交交付物
  Submitted --> Settled: 验收通过并结算
  Submitted --> Disputed: 验收争议
  Disputed --> Settled: 裁决付款
  Disputed --> Refunded: 裁决退款
  Open --> Refunded: 取消且无人接取
  Claimed --> Refunded: 双方取消或超时退款
  Funded --> Refunded: 发布失败解冻
  Settled --> [*]
  Refunded --> [*]
```

</details>

`Settled` 与 `Refunded` 为互斥终态，任何继续付款、退款或改价都返回 `ECON_STATE_CONFLICT`。执行任务的 `open/taken/done` 等状态仍在任务中心，映射由 Quest 记录维护，不能靠页面文案反推。

## 2. Order States

`quoted → paid → granted` 是正常路径；`paid → recovery → granted` 是授权恢复路径；`granted → refunded` 只允许合规退款。`quoted` 可直接过期，不扣款。任何状态不得跳回 `quoted` 复用旧价格。

## 3. Craft States

`draft → funded → testing → review → published`；testing 或 review 可进入 `rejected`，已付费审核资源不退。published 可下架但状态历史保留；修订必须新建版本，不回退旧版本到 draft。

## 4. License States

`active → exhausted` 仅次数耗尽触发；`active → revoked` 仅风险或裁决触发。终态不得重新激活同一授权，需要修复时发放新授权并关联原订单。
