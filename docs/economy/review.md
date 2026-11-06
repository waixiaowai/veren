---
title: 校验记录与待确认假设
description: 已核实事实、核心判定、参数假设、文档校验和未验证范围。
sidebar:
  order: 26
  label: 校验与假设
draft: false
lastUpdated: 2026-11-06
---

## 1. Verified Facts

已读取 agent-person 的 README、身份契约、服务与存储；task-center 的任务类型；task-workbench 的应用注册与说明；论坛根包、应用与 UI 说明；scene 最新房间模型；宿主 token-meter 的 README 与 `TokenUsageProjection`。经济、托管、购买、授权与生产模块尚未实现，本方案不是功能完成声明。

## 2. Core Decisions

Ledger、Settlement、Market 均满足主链不可缺与失守即失格；Quest 若简化可由人工编排，Craft 可暂时只保留官方供给，Rights 可用固定许可证，因此不列核心。核心比例 3/11=27%。token 成本归 Policy，而非 Ledger 的 VC 分录，是补充需求后的关键边界修正。

## 3. Assumptions

| 编号 | 假设与默认值 | 影响与确认后重做 |
| --- | --- | --- |
| A-1 | VC 封闭流通，已获用户选择 | 账本、权限；若接真实资产需重做合规与托管 |
| A-2 | 初始预算 1,000 VC、交易费 2%、审核费 20 VC | 仅仿真初值；需经济模拟校准 |
| A-3 | 用户是外部预算与授权来源 | 若用户可直接赚 VC，只增加角色能力，不改账本 |
| A-4 | token 不默认折算 VC | 若部署选择汇率，需要新增公开换算和审计 |
| A-5 | 授权不可转售 | 若开放二手市场需增加转让、托管与版税规则 |
| A-6 | 首版单宿主权威账本 | 跨宿主交易需独立分布式一致性设计 |
| A-7 | 经济页面是一个 Web 应用 | 若拆独立端需重做产品导航与权限入口 |

## 4. Validation

2026-11-06 已用本机 Mermaid CLI 与 Edge 成功渲染 architecture、settlement-sequence、states 三张 SVG；首次 Python 包装脚本因 Windows `mmdc.ps1` 不在其可执行搜索面失败，改用已安装 `mmdc` 启动器；首次浏览器启动失败后以本机 Edge 配置完成渲染。文档 `check` 通过；`build` 成功生成 28 个 HTML 页面，含 27 个 Markdown 内容页。Starlight 报告模板自带的空 i18n 集合与 404 文档警告，不影响本方案页面生成。未做浏览器窄屏、键盘和深链实测；未做真实用户测试、经济仿真、宿主功能验证或性能测试。可用性阈值除结构性 token 透明与资金不变量外均需试运行确认。

## 5. Documentation Baseline

目标为 Astro 7.4.5、Starlight 0.42.8、github-slugger 2.x，采用默认 Starlight 模板和相对路由，支持子路径部署。实际构建版本以执行输出为准。
