# Postiz 界面评审：各屏现状与改了什么

> 对照目标：DSH 面板里的内容排期应用（`plugins/postiz-ui`，`@veren/postiz-ui`）。
> 证据：`docs/evidence/ui-review/` 下九张截图，取自稳定测试节点（`deepseek/.dsh`）上的
> `@veren/postiz-bundle` 0.12.0。
> 验收表：[`postiz-acceptance.cn.md`](postiz-acceptance.cn.md)（`UI-*` 各行）。
> 轮次记录：[`research/postiz/plan.md`](../research/postiz/plan.md) 第 22–28 轮。

## 怎么读这份文档

每一节先给这一屏现在的样子，再说评审发现了什么、改成了什么。截图就是验收证据：这里每一条
结论都同时由 `plugins/postiz-bundle/scripts/` 下的脚本在真实浏览器里断言过。

## 列表（`01-calendar-list.png`）

![日历列表](evidence/ui-review/01-calendar-list.png)

- **正文优先**（14px/600），时间、渠道、状态降到第二行；
- 时间用**本地时间 + 相对说法**（`昨天 18:42`），UTC 放次行；
- 行为按时间**分组**：今天 / 本周 / 更早。

## 详情（`02-calendar-detail.png`）

![日历详情](evidence/ui-review/02-calendar-detail.png)

- 发布时刻本地优先，次行给 `UTC hh:mm · Asia/Shanghai`；
- 动作分区：**改期**独占一行；**删除**在分隔线下方、危险色、二次确认（并说明已发布帖子不会撤回）；
- 发布链接读作值（「打开原帖 ↗」），完整 URL 在 tooltip 里。

## 周视图（`03-week-view.png`）

![周视图](evidence/ui-review/03-week-view.png)

- 七个本地日；详情是**浮层**，列不会再被压成逐字换行（实测 ≥ 148px）；
- 空列给「**空闲 + ＋在这天新建**」，点击打开新建弹窗并预填该天本地 09:00；
- 棋盘上常驻提示：指针拖拽与键盘（⋯ →「移动到此日」）两条路都写明。

## 新建（`04-compose-dialog.png`）

![新建弹窗](evidence/ui-review/04-compose-dialog.png)

- 正文高度够写一条真实内容（178px）；
- 发布时刻是**日期时间选择器** + 快捷项（一小时后 / 明天 9:00 / 下周一 9:00），备注说明本地时区与网关收到的 UTC；
- 任何地方都不再要求手打 ISO 字符串。

## 指标（`05-analytics.png`）

![指标页](evidence/ui-review/05-analytics.png)

- 每个 KPI 一条**真 SVG 折线**，环比带方向符号（`↑10.9% 对比上 7 天`），并显示**读取时间**；
- 删掉了与 KPI 复读的表格；空序列渲染成有解释的空态。

## 媒体（`06-media.png`）

![媒体页](evidence/ui-review/06-media.png)

- 删除是**角落图标**；大小用人类可读单位（`1.0 KB`）；
- 入库表单明说"只登记素材信息"；
- 读取中显示骨架卡，空态是标题 + 一句话 + 步骤。

## 设置（`07-settings.png`）

![设置页](evidence/ui-review/07-settings.png)

- 每个分区一张卡，带一句用途，滚动时四块不会糊在一起；
- 密钥行显示完整 hint 并有**复制 / 已复制**反馈；Webhook 占位符是短 URL 示例。

## 深色主题（`08-calendar-dark.png`）

![深色日历](evidence/ui-review/08-calendar-dark.png)

- 卡片比页面高一层（`rgb(44,44,46)` vs `rgb(21,21,23)`，Δ23），细线加强、三级文本提亮——深色下框线是存在的。

## 窄屏（`09-calendar-narrow.png`）

![窄屏日历](evidence/ui-review/09-calendar-narrow.png)

- 900px 下结构不塌、不溢出；周视图仍是七列并可横向滚动；三步上手收起，且刷新后仍记得。

## 断言在哪里

| 屏幕 | 走查脚本 |
| --- | --- |
| 列表、详情、引导、指标 | `plugins/postiz-bundle/scripts/verify-ui-polish.mjs` |
| 周视图、拖拽与键盘 | `verify-week-drag.mjs`、`verify-week-keyboard.mjs` |
| 新建 | `verify-compose.mjs` |
| 媒体 | `verify-media.mjs` |
| 设置与深色 | `verify-settings.mjs` |
| 删除 | `verify-delete.mjs` |
