---
title: 组件设计
description: 复用宿主插槽与面板组件，按商品、授权、作者与运行事实组合七个页签。
sidebar:
  order: 22
  label: 组件设计
draft: false
lastUpdated: 2026-11-08
---

## 1. Basic

面板本身是宿主 main-slot 的子插槽组件（`GamePanel` 声明并渲染 `game.panel` 子插槽；`GamePanelOccurrence` 绑定 `sessionId` 与 locale）。面板内复用两个自带的轻量原语文件，不新造一套组件库：

| 原语（真实文件） | 职责 |
| --- | --- |
| `controls.tsx` 的 `Section` / `Field` / `Th` / `EmptyLine` | 分区标题、表单字段、表头、空态一行文案；`PanelCopy` 与 `RunAction` 类型也在此 |
| `body.tsx` 的 `PanelTabs` / `TabBody` | 页签条（`role="tablist"`、`aria-selected`）与页签分发 |
| `body.tsx` 的 `GamePanelBody` | 持有页签、已载入事实、插件网关与动作提示行；无会话时只显示"先选择会话"提示 |

展示约定：VC 一律带单位（`10 VC`），token 写成 `1,250 tokens`，两者不互相换算；未报告显示"未报告"。金额变化与状态同时给文字，不只靠颜色。

## 2. Composite

| 组件（真实文件） | 组合与数据 | 职责 |
| --- | --- | --- |
| `StoreTab`（`tab-store.tsx`） | `PluginGateway.listOffers` + `licenses` | 公开商品表 + 我的授权表；选中行打开详情 |
| `StoreDetail`（`store-detail.tsx`） | 详情、版本、权限、反馈摘要、授权 | 试用/购买/升级/反馈动作与更新回调 |
| `AuthorTab`（`tab-author.tsx`） | `authorWorkbench` + 发布/版本/反馈/测试动作 | 草稿与声明、版本表单、反馈处理、测试案例、收入 |
| `CharacterTab` / `PlanTab` / `MetricsTab` | 角色读取 + 计划读取 + 指标读取 | 属性、授权技能来源、运行面与已测指标 |
| `useLoad`（`use-load.ts`） | key + 取数函数 | 加载/失败/空态与重试，旧响应不覆盖新 key |

展开、提交与对话框复用宿主动效令牌；报价/版本变化时以重新读取为准，不用旧响应覆盖新状态。

## 3. Business

| 组件 | 数据与接口 | 状态与动作 |
| --- | --- | --- |
| 商品表/详情 | `GET /plugins`、`GET /plugins/:name`、`GET /licenses` | 只 `public` 出现在目录；草稿不出现；已下架商品的授权仍列出 |
| 试用 | `POST /plugins/:name/trials` | 显示 token/分钟/工作区/工具上限；未接运行端口给稳定原因 |
| 购买与升级 | `POST /orders`、`POST /plugins/:name/upgrade` | 已拥有版本返回原授权不扣费；同主版本免费、跨主版本付费 |
| 作者工作台 | `GET /author/workbench` | 只含自己的行；待处理反馈、通过测试数、收入与真实 runId |
| 反馈与测试 | `POST /feedback`、`POST /testcases`、`/run` | 默认私有；resolve 需该版本存在 `pass` 案例；测试由真实运行判定 |
| 计划/角色 | `GET /characters/:id/plan`、`/characters/:id` | 工具=基础+授权；技能来自授权版本并去重取最高版本 |

业务组件遵守宿主客户端规则：数据与回调全部由注入面穿 props，组件不接触 Cordis `ctx`、不 import Service 类、不读 React context；写操作带 `requestId`，成功后重新读取权威投影。

## 4. Pages

七个页签由 `body.tsx` 的 `TABS` 决定：角色、委托、插件商店、作者、指标、工作室、计划。插件商店内部再分目录/详情/授权三段；作者页签内部再分草稿与发布、反馈、测试、收入四段；计划与指标只读。

```tsx
interface StoreTabProps {
  readonly t: PanelCopy
  readonly gateway: PluginGateway
  readonly personId: string
  readonly persons: readonly PersonRow[]
}
function StoreTab(props: StoreTabProps) {
  const offers = useLoad(async () => await props.gateway.listOffers(), `offers:${props.personId}`, props.t)
  const licenses = useLoad(async () => await props.gateway.licenses(), `licenses:${props.personId}`, props.t)
  if (offers.failure !== '') return <p className="game-status-failed" role="alert">{offers.failure}</p>
  return <OfferTable t={props.t} offers={offers.data ?? []} persons={props.persons} open={setSelected} />
}
```

页签只解析会话与选中项；列表每次由服务端读回，刷新即重新取数。四态与局部失败规则见[产品原型](./product/)。

## 5. Anti Patterns

不新增：装备/库存/耐久/配方组件、独立购物车、伪造的"参考价"、退款按钮、"全生态"面板、模型页面作用域工具。旧 `plugins/economy-ui` 已删除，其组件不可作为参考或复用来源。
