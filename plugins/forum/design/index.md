---
title: 社区站点总体设计方案
description: 面向自托管社区站点的总体设计，覆盖模块划分、核心链路、接口、权限、页面与验收。
sidebar:
  order: 0
  label: 总览与目录
lastUpdated: 2026-11-05
---

## 1. Overview

本方案描述一个可自托管的社区站点：成员注册登录后发表话题、讨论、问答与文章，通过评论、点赞、收藏、关注与签到互动，并由任务、经验、等级与徽章构成成长反馈；站长与管理员在运营台中完成内容治理、成员处置与站点配置。方案以 bbs-go 的现有实现为事实基线，区分已实现能力与拟议改进。

### 1.1 Target Users And Problems

站点面向三类人群：以内容消费与交流为目的的普通成员、需要治理社区秩序与配置站点的站长和管理员、负责部署与首次初始化的运维人员。它要解决的问题是：在一个可自行部署的站点里，把「发布—讨论—治理—激励」形成闭环，让内容有归属、行为有边界、贡献有回报，同时把配置、审核与账号处置交给可审计的运营界面，而不是散落在配置文件里。方案同时约束一个常被忽略的失败面：当站点刚部署、尚未初始化时，任何匿名访问者都不应抢先取得站长权限。

### 1.2 Core Architecture

系统由三个接入端与一条统一接入层进入：社区前台、运营台与安装引导都只通过同一个接口入口访问能力，接口层先判定站点是否已完成初始化，再解析请求携带的会话凭证，把「当前主体」放入本次调用的上下文；此后所有写操作都从该主体取身份，不接受请求体自报的归属。

能力按职责分为核心域与支撑域。核心域由账号与会话、发布、讨论与问答、治理四部分组成：账号与会话确立身份与写入资格；发布负责内容事实的建立与归属；讨论与问答负责回复、采纳与悬赏结算；治理在写入前后执行频控、违禁词与审核判定，并承载举报处置。支撑域提供权限、成长、互动、通知、检索、配置、媒体、运营台与安装初始化，它们可以被核心域调用，但不反向决定核心域的业务规则。

控制流分为两段：一段是同步的「校验—落库—返回」，写入在单个事务内完成，失败则整体回滚；另一段是提交之后的异步推进，领域事件被投递给成长、互动与通知，用于累加任务进度、生成关注者信息流、投递站内信与邮件。异步段的失败不回滚已成立的内容事实，派生数据（检索索引、信息流、通知）允许重放或重建；因此系统的权威数据始终是业务表，事件与索引只是投影。

### 1.3 Document Map

- [总体方案与架构](./architecture/)
- 模块设计
  - [账号与会话](./modules/account/)
  - [发布](./modules/publish/)
  - [讨论与问答](./modules/discuss/)
  - [治理](./modules/trust/)
  - [权限](./modules/access/)
  - [成长](./modules/growth/)
  - [互动](./modules/engage/)
  - [通知](./modules/notify/)
  - [检索与发现](./modules/discover/)
  - [配置](./modules/config/)
  - [媒体与附件](./modules/media/)
  - [运营台](./modules/console/)
  - [安装与初始化](./modules/bootstrap/)
- 契约与数据
  - [服务端接口](./api/)
  - [权限与多主体](./permissions/)
  - [错误码与状态模型](./errors/)
  - [状态转移](./states/)
  - [数据字典](./data/)
- 体验设计
  - [产品端与页面](./product/)
  - [界面规范](./ui/)
  - [基础组件](./components/basic/)
  - [复合组件](./components/composite/)
  - [业务组件](./components/business/)
  - [页面组件](./components/pages/)
  - 界面体验再设计（总览见侧栏分组）
    - [任务与拆解](./experience/analysis/)
    - [视觉系统](./experience/visual-system/)
    - [页面设计](./experience/pages/)
    - [微交互与动效](./experience/motion/)
    - [可用性与验收](./experience/validation/)
- 验收与附录
  - [系统验收](./acceptance/)
  - [专用名词与技术术语](./glossary/)
  - [校验记录](./review/)

### 1.4 Delivery Tree

```text
design/
  index.md
  architecture.md
  modules/{account,publish,discuss,trust,access,growth,engage,notify,discover,config,media,console,bootstrap}.md
  api.md
  permissions.md
  errors.md
  states.md
  data.md
  product.md
  ui.md
  components/{basic,composite,business,pages}.md
  experience/{index,analysis,visual-system,pages,motion,validation}.md
  acceptance.md
  glossary.md
  review.md
  assets/diagrams/*.svg
```
