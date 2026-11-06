# 开源 / 自托管绩效管理系统 — 取证笔记

> 取证时间：2026-11-06（GitHub REST API 实测 + 官网/原始文件抓取）
> 来源：子代理 INTERIM（失败）+ Lead 补验（禅道边界、许可证原文、release 元数据）
> 已并入：[docs/employee-performance-management-survey.cn.md](../docs/employee-performance-management-survey.cn.md) 第 7 章

## 1. 纠错的四条前提

| 误传 | 核实结果 |
|---|---|
| Perdoo 是开源可自托管 OKR | ❌ 商业 SaaS：免费 €0/5 人、Premium €6.40、Supreme €8 每人每月；**Performance Reviews 仅 Supreme**。GitHub `perdoo` 组织是无关的 Django/Shortcut-Linear 集成组（0★）。[定价](https://www.perdoo.com/pricing) |
| Candas 是开源 OKR | ❌ `boehs/candas` 是数据科学库 |
| Ambie 是 OKR 工具 | ❌ `jenius-apps/ambie` 是白噪音/专注 App |
| RuoYi 自带绩效模块 | ❌ 上游 RuoYi-Vue README 的 18 个内置模块不含绩效，只有后台 CRUD；市面「若依绩效」全是第三方分支 |

**自验补充（Lead）**：禅道也不该进候选——其「效能管理」是**研发效能度量**（291 度量项 / 25 基础度量库 / 66 图表 / 52 透视表 / 9 大屏），不是员工绩效考核。[官网](https://www.zentao.net/performance-management.html)

## 2. 实测元数据（GitHub API，2026-11-06）

| 仓库 | stars | 语言 | license.spdx_id | pushed_at | 备注 |
|---|---|---|---|---|---|
| operately/operately | 617 | Elixir | NOASSERTION | 2026-11-05 | 根 LICENSE 主体 Apache-2.0，首行声明 `ee/` 另受 EE License 约束；`main` 分支无 `ee/` 内容 |
| get-thriving/thrive | 173 | Python | MIT | 2026-11-01 | v1.3.3 (2026-05-28) |
| OCA/hr | 286 | HTML | AGPL-3.0 | 2026-11-06 | 含 `hr_appraisal_oca`（18.0 分支） |
| CybroOdoo/OpenHRMS | 169 | HTML | AGPL-3.0 | 2026-10-27 | OpenHRMS 事实标准仓库 |
| thijsdezoete/blik | 13 | Python | AGPL-3.0 | 2026-11-04 | 唯一专门的开源匿名 360；v0.1.0 |
| oslokommune/okr-tracker | 91 | Vue | MIT | 2026-11-04 | Vue+Firebase，纯客户端无服务端 |
| easysoft/zentaopms | 1717 | PHP | NOASSERTION | 2026-11-04 | 最新正式 release 22.6（2026-10-21），tag `zentaopms_22.6_20260917` |
| EmpCloud/emp-performance | 0 | TypeScript | AGPL-3.0 | 2026-11-02 | 0★ 个人作业 |

**Release 元数据直读**：
- Operately [`1.10.0`](https://github.com/operately/operately/releases/tag/1.10.0) 发布于 2026-10-20，唯一 asset 是 `operately-single-host.tar.gz`（3,810 字节，39 次下载）——即单机自托管包。
- ZenTao latest release 是 `22.6`（published 2026-10-21），**不是** INTERIM 里写的 22.7；22.7 应为源码推送/预发布口径。

## 3. 原始文件直读

- [Operately 根 LICENSE](https://raw.githubusercontent.com/operately/operately/main/LICENSE)：Apache-2.0 全文，但首行为
  `Files in the 'ee' directory are subject to the Operately Enterprise Edition License located in the 'ee/LICENSE' file.`
  → **有商业 EE 边界**，不能简单写成「纯 Apache-2.0」。
- [hr_appraisal_oca manifest](https://raw.githubusercontent.com/OCA/hr/18.0/hr_appraisal_oca/__manifest__.py)：
  `"license": "AGPL-3"`, `"version": "18.0.1.2.0"`, `"depends": ["base","hr","mail"]`, `"installable": True`,
  `"summary": "Module for managing employee appraisals"`，作者 Fundación Esment + OCA。
  → 只做 appraisal（表单/模板/标签/向导/邮件/权限），**无校准、无强制分布、无 360**。
- [Operately README](https://github.com/operately/operately/blob/main/README.md)：自称 "open source company operating system"；功能含 Goals/OKRs、Project Management、Team Spaces、Message Boards、Documents、Team Management、Execution Cadence（check-ins）、CLI & API、Agent Skills；1.10.0 changelog 含 KPI 相关 PR（KPI 值可编辑/删除、图表 Log update、KPIs 全量开放）。
  → **无 360、无校准、无薪酬联动**。

## 4. Frappe HR 绩效板块（六项）

Appraisal Template / Appraisal Cycle / Appraisal / Employee Performance Feedback / Goal / Appraisal Overview Report。
最终分 = avg(目标或 KRA 分、反馈分、自评分)。**无校准、无 1:1**。[官方文档](https://docs.frappe.io/hr/introduction)

## 5. 自建积木许可证（逐条核对原文）

| 组件 | 许可证 | 商用注意 |
|---|---|---|
| n8n | Sustainable Use License（源码可见，非 OSI） | 仅限内部业务用途，不能做对外 SaaS |
| Dify | 修改版 Apache-2.0 | 禁多租户、须保留 logo |
| Metabase | 企业版外 AGPL / 内部 Metabase Commercial | 嵌入式分发需商业许可 |
| Airbyte | ELv2 | 非 OSI |
| LimeSurvey | GPL-2.0-or-later | 问卷 / 360 可用 |
| Redmine | GPL-2.0 | 评审流程 / 工单可用 |
| DataEase | GPL-3.0 | 国内 BI 替代 |

## 6. Lead 补齐的自托管参考架构（已写入正文 7.7）

接入层 Nginx/Caddy + Keycloak/Authentik（OIDC）；应用层自写 Go/Node API + PostgreSQL；任务用 pg_cron 或 Temporal；
现成件只做四件事：LimeSurvey/SurveyJS（360 问卷）、Operately（OKR/check-in，注意 EE 边界）、Metabase/DataEase（分布看板）、Redmine（可选工单流）；
数据层 Airbyte/dbt（注意许可）；AI 层 Dify 或直连 LLM，**硬约束：只能引用 evidence_refs，不得凭空生成事实，输出须人审**。

**上线顺序**：① cycle+goal+review 三表 + 面谈卡点 → ② SSO/通知 → ③ calibration（含豁免/弹性/白名单/规则版本快照）→ ④ BI 与 AI。顺序反了会做出漂亮但没人用的系统。

## 7. 结论

开源路径唯一可行形态是「大 HR 套件 + 自己写绩效域」：
- **Odoo CE + OCA `hr_appraisal_oca`（AGPL-3.0）** 是唯一真正可自托管的绩效实现，但只做 appraisal 流程；
- **Operately（Apache-2.0 主体 + EE 边界）** 可补 OKR/check-in/KPI；
- 全部缺**校准、360、多层级集团口径、薪酬联动**——正是本品类最贵最难的部分（定制成本量级 3 万–300 万）；
- 独立 360 只有 `blik`（13★ / v0.1.0），原型级；
- 禅道（1,717★）能效管理 ≠ 员工绩效，已从候选排除。
