---
title: 组件设计
description: 复用宿主基础组件，按资金、资源、商品和生产业务组合页面。
sidebar:
  order: 22
  label: 组件设计
draft: false
lastUpdated: 2026-11-06
---

## 1. Basic

复用 DSH `Button`、`Input`、`Tag`、`Modal`、`Toast`、表格、分页与焦点原语。新增仅两个展示约定：`AmountText` 接收整数 VC 并格式化，`TokenUsageText` 接收四类用量且不转换 VC。二者无请求和业务权限，加载、禁用、错误由宿主原语承担。

## 2. Composite

| 组件 | 组合与 Props | 职责 |
| --- | --- | --- |
| `BudgetSummary` | AmountText、TokenUsageText、额度值 | 并列显示 VC 与 token，不计算汇率 |
| `QuoteBreakdown` | 价格、费用、总价、到期时间 | 购买或发布前确认，触发 `onConfirm` |
| `AssetDependencyList` | Tag、版本行、状态文本 | 列出道具与技能依赖和缺口 |
| `EvidenceTimeline` | 交付、验收、争议和裁决行 | 按时间显示证据，不修改状态 |
| `CraftEvidenceForm` | 类型、依赖、测试与权限字段 | 草稿输入与校验，提交由业务层负责 |

展开、提交和对话框共用 UI 动效令牌；报价变化可中断旧确认，减少动态效果时直接替换内容。

## 3. Business

| 组件 | 接口与数据 | 状态与动作 |
| --- | --- | --- |
| `QuestBoard` | QUE-PUB、QUE-SUB；任务与成本 | 筛选、接取、交付，非法状态提示 |
| `SettlementPanel` | SET-DEC；证据与结算 | 无权限、争议、已终态和恢复 |
| `PurchasePanel` | MKT-BUY；报价与订单 | 报价过期、待恢复、授权成功 |
| `CraftWorkspace` | CRF-NEW、CRF-REV；生产单 | 草稿、已付费、测试、审核拒绝 |
| `InventoryGrid` | RIG-OWN、MNT-ASM；许可证 | 剩余次数、部分装配、依赖缺失 |
| `AllowanceEditor` | PAT-FUND；拨款和限额 | 超额拒绝、等待用户批准 |
| `EconomicThread` | SOC-DISC；引用版本 | 讨论、正式确认、私有信息隐藏 |
| `HealthDashboard` | POL-HEALTH；聚合指标 | 数据延迟、无权限，不展示私有流水 |

业务组件遵守宿主客户端规则：数据与回调从注入面穿 props，不接触 Cordis ctx；筛选请求带序号，旧响应不得覆盖新条件；写操作使用幂等键，成功后重新读取权威投影。

## 4. Pages

P-HOME 组合待办与告警；P-QUEST 组合 QuestBoard，详情加 SettlementPanel 与 EvidenceTimeline；P-MARKET 组合筛选列表，P-ASSET 加 QuoteBreakdown 和 PurchasePanel；P-CRAFT 加 CraftWorkspace；P-INVENTORY 加 InventoryGrid；P-WALLET 加 BudgetSummary 和 AllowanceEditor；P-FORUM 加 EconomicThread；P-POLICY 加 HealthDashboard。

```tsx
interface AssetPageProps {
  readonly assetId: string
  readonly quote: OrderQuote | null
  readonly state: 'loading' | 'ready' | 'error' | 'forbidden'
  readonly onPurchase: (quote: OrderQuote) => void
}
function AssetPage(props: AssetPageProps) {
  return composePageState(props.state, () =>
    composeAssetEvidence(props.assetId, props.quote, props.onPurchase))
}
```

页面只解析路由与 URL 筛选，切换筛选 replace 当前历史，进入详情 push；刷新由路由重新取数。所有页面四态和局部失败规则见[产品原型](./product/)。
