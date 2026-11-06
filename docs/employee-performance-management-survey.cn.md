# 员工绩效管理系统调研

> 调研日期：2026-11-06 ｜ 数据口径：厂商官网/官方文档/官方白皮书原文、公开定价页、G2/Capterra 与 36 氪企服点评聚合数据、GitHub API 实测元数据
> 配套英文版：[employee-performance-management-survey.md](./employee-performance-management-survey.md)
> 原始取证笔记：[国际定价笔记](../.dsh-research/perf-mgmt-notes.md) ｜ [国际厂商全报告](../.dsh-research/performance-management-comparison.md) ｜ [开源取证笔记](../.dsh-research/open-source-performance-notes.md)

## 1. 调研说明

**范围**：员工绩效管理（绩效管理 / 绩效考核）相关的可用系统，分三类取证——① 商业 SaaS（国际 + 国内）② 低代码/零代码自建路径 ③ 开源与可自托管方案。同时给出「如果要自己造」的参考架构（对本仓库技术栈）。

**方法**：
- 商业产品：官网产品页与定价页原文（不引用记忆）→ 公开评分聚合 → 厂商博客/白皮书案例（标注为厂商口径）。
- 开源方案：GitHub REST API 实测 `stargazers_count` / `license.spdx_id` / `pushed_at` / `topics`（2026-11-06 读取），不看二手榜单。
- 国内信创/私有化：以厂商官网原文为准，不采信媒体转述。

**证据分级**（全文标注）：

| 标记 | 含义 |
|---|---|
| ✅ | 多源验证（两个及以上独立来源一致） |
| ⚠️ | 单源未验证（只有一个来源，日期已标） |
| 🏷️ | 厂商自述口径（厂商博客/白皮书，无第三方审计，不可直接当结论） |
| ❓ | 未取证（≠ 产品没有，需另行确认） |

**口径声明**：本报告不做「厂商排名」。评分是**用户评分**，与产品是否适配你的场景是两件事；厂商自有榜单只取其中的**原始数据**（G2/Capterra 分数与样本量），不采信其**排序结论**。

**已知取证限制**（必须先知道）：
- **g2.com / capterra.com / trustradius.com / gartner.com/reviews / bamboohr.com 官网均被 Cloudflare/WAF 拦截** → 这些站点的内容只经明确引用它们的聚合站转述，**绝不当作直读原文**；BambooHR 定价是从其 aem.live 镜像页读的。
- 知乎/小红书/百度百科正文 403 反爬 → 国内口碑改用 36 氪企服点评（真实用户点评，可量化）+ 厂商自曝 + 服务商复盘（服务商有选型服务动机，全部标注）。
- 飞书、钉钉、Moka、Zoho 的产品页/价格表正文为 JS 动态渲染 → 这几家的功能细节另找官方帮助文档、官方 API 文档、官方白皮书交叉验证，价格表需人工核对。

## 2. 一句话结论

绩效管理这个品类**没有「最好的产品」，只有三种形态**：① 绩效专业工具（便宜、轻、专精，50–2000 人最合适）② 大 HR 套件里的一个模块（贵、重，但数据天然打通）③ 低代码/开源自建（最便宜，但要自己扛流程复杂度）。**不存在成熟的独立开源绩效系统**——GitHub 实测只有大 HR 套件自带模块这一条路。

**中国市场真正的分水岭不是功能多不多，而是"校准会能不能在系统里开"。**

## 3. 全景地图

```
绩效管理系统
├─ 商业 SaaS
│  ├─ 国际·绩效专业工具（轻量，按人头/席位计价）
│  │   Lattice ｜ 15Five ｜ Culture Amp ｜ Leapsome ｜ PerformYard ｜ Peoplebox
│  │   Betterworks ｜ Confirm ｜ Small Improvements ｜ Workleap
│  ├─ 国际·HR 套件自带绩效模块（重，全功能 per-employee）
│  │   HiBob ｜ BambooHR ｜ Workday ｜ SAP SuccessFactors ｜ Cornerstone ｜ Zoho People
│  ├─ 国际·招聘+绩效捆绑（ATS 为主，绩效是加购）
│  │   Workable
│  ├─ 国内·白领一体化 HCM（几乎全部需询价，央国企走信创）
│  │   北森 iTalentX ｜ Moka People ｜ 用友 YonBIP ｜ 金蝶 s-HR ｜ 薪人薪事 ｜ i人事 ｜ 飞书 ｜ 钉钉
│  └─ 国内·蓝领/一线劳动力管理（WFM —— 与上面不是同一品类，勿混用）
│      盖雅工场 GaiaWorks ｜ i人事（排班计件）
├─ 低代码/零代码自建（<100 人最现实）
│   简道云 ｜ 钉钉宜搭 ｜ 氚云 ｜ 明道云 ｜ 飞书多维表格
├─ 已退市/已易主（不要进候选）
│   Microsoft Viva Goals（2025-12-31 停服）｜ WorkBoard（2025-05-28 被 Quantive 收购）
└─ 开源（★实测 2026-11-06）
    Operately ★617 Apache-2.0（OKR+check-in，可自托管，但无评审/校准）
    Odoo CE + OCA hr_appraisal_oca（AGPL-3.0，真正可自托管的绩效模块）
    frappe/hrms ★9023 GPL-3.0（绩效板块仅 6 项，最终分=avg(目标,反馈,自评)）
    zentaopms ★1717（禅道：**效能管理是研发效能度量，不是员工绩效考核**，已排除）
    orangehrm/orangehrm ★1160 GPL-3.0（绩效在高级版）
    OpenHRMS ★169 AGPL-3.0 ｜ 独立 360 只有 blik（★13，v0.1.0 原型）
    独立绩效/OKR 玩具仓库 → 基本全是 0★
```

## 4. 国际厂商

### 4.1 公开定价（2026-10 逐家读取）

| 产品 | 计价模型 | 公开价 | 计费 | 依据 |
|---|---|---|---|---|
| **Lattice** | 模块化 PMPM | Foundations **$13**（绩效+目标/OKR）、Performance $10、Goals & OKRs $8、Engagement $4；加购 Compensation +$6、Grow +$4；Enterprise 询价；**年付最低 $4,000** | 年付 | [noon.ai 核查 2026-10-19](https://www.noon.ai/blog/articles/408-lattice-pricing-2026) ⚠️（转述官网原页） |
| **15Five** | 分档 PMPM | Engage **$4**、Perform **$11**、Total Platform **$16**；加购 Compensation $9（含薪酬对标 $11）、Kona Notetaker $2/人、Kona Coach $19/经理、内容 $49/经理、Coaching $399/credit | 年付（页面标注 "Updated February 2026"） | [noon.ai 核查 2026-10-21](https://www.noon.ai/blog/articles/426-15five-pricing-2026) ⚠️ |
| **Culture Amp** | 询价 | **全产品「Request a quote」**；FAQ：价格取决于员工数、所选产品与服务层级，全部年付 | 年付 | [官网](https://www.cultureamp.com/platform/plans-and-pricing) ✅ |
| **Betterworks** | 模块化 PMPM | Performance **$8**、Performance + Talent Intelligence **$9**、Enterprise 定制；**实施费未公开**；无免费试用 | 年付 | [PeopleOpsClub 2026-09-25](https://peopleopsclub.com/software/betterworks/pricing) ⚠️ ｜ [官网导航](https://www.betterworks.com/plans) |
| **HiBob** | 询价、模块化 | **无公开价**；报价表按人头分档 1-49 / 50-199 / 200-999 / 1000+，"generally calculated on a per-employee basis" | 询价 | [官网](https://www.hibob.com/pricing-plans/) ✅ ｜ [noon.ai 2026-09-22](https://www.noon.ai/blog/articles/311-hibob-pricing-2026) ⚠️ |
| **BambooHR** | 按人 PMPM | Core **$10.25**、Pro **$17.50**、Elite **$25**（卡片显示 $10/$17/$25）；≤25 人按flat $250/$425/$650 每月；自动量价折扣；非营利 15% off | 月付/年付 | [官网镜像页](https://main--bamboohr-website--bamboohr.aem.live/pricing/) ⚠️（官网被 WAF 拦截） |
| **Workday** | 询价 PEPM | **无公开价目表**；AI Flex Credits 单独计量 | 询价 | [shouldiuse.io 2026-10-03](https://shouldiuse.io/r/workday) ⚠️ |
| **SAP SuccessFactors** | 模块化 PMPM | **Performance & Goals $3.72**/人/月、Compensation $1.96、Employee Central $6.30、SmartRecruiters $4.66、Winston AI agent $500/月/每 100 招；Learning + EC Payroll 需询价 | 1–3 年，自动续约 | [pin.com 2026-10-05](https://www.pin.com/blog/sap-successfactors-pricing/) ⚠️ ｜ [SAP 官方](https://www.sap.com/mena/products/hcm/performance-goals/pricing.html) |
| **Cornerstone** | 询价、打包 | **全部「Talk to Sales」**：Learn+ / Elevate+（含绩效管理）/ Intelligence+ / HCM+ | 询价 | [官网](https://www.cornerstoneondemand.com/platform/portfolio-packages/) ✅ |
| **Zoho People（国际）** | 分档 PMPM | Essential HR $3、Workforce $5、Talent $5、Enterprise $8（年付）；月付 $4/$6/$6/$10；免费版；500+ 用户询价 | 月付/年付 | [noon.ai 2026-10-26](https://www.noon.ai/blog/articles/437-zoho-people-pricing-2026) ⚠️ ｜ [官网](https://www.zoho.com/people/zohopeople-pricing.html) |
| **Workable** | 按公司规模分档 | Standard $299/月（$3,588/年）、Premier $599/月、Enterprise $719/月（1–20 人档，按人数重新分档）；**Performance & Engagement 在 Standard 上 +$39/月**，Premier/Enterprise 已含；AI credits 3,000 免费后 $0.095–0.12/credit | 月付/年付（-20%） | [官网](https://www.workable.com/pricing) ✅ |
| **Peoplebox** | 模块化 PMPM | Performance Management **$8**/人/月；Nova AI Teammate $8；IDP $3、Comp $5、Engagement $2、360 $2；无免费版 | 年付 | [Toolradar 2026-10-31](https://toolradar.com/tools/peoplebox/pricing) ⚠️ |
| **Leapsome** | **平台费强制 + 模块** | Agentic HRIS Foundation **$7**/人/月（**若在 2026-12-31 前购买任一 Talent Suite 模块则 $0**）、Pro $10；Performance Reviews $7、ATS $5、OKRs $4、Engagement $4、Learning $4、Comp $3 | 年付 | [noon.ai 2026-10-21](https://www.noon.ai/blog/articles/427-leapsome-pricing-2026) ⚠️ |
| **PerformYard** | 模块化 PMPM | **$5–15**/人/月（Performance 或 Talent Development）；**AI 层含在每一档**；每位客户免费配专属支持专员 | 年付 | [noon.ai](https://www.noon.ai/blog/articles/288-top-10-performance-management-software) ⚠️ ｜ [官网](https://www.performyard.com/pricing) |
| **Confirm** | 平价 PMPM | **起价 $8**/人/月，全 AI Agents 平台 | — | [Business Wire 2026-03-23](https://www.01net.it/confirm-launches-ai-agents-platform-for-performance-management-at-transform-2026/) ⚠️（新闻稿） |
| **Small Improvements** | PMPM | $3 / $6 / $9（最低 20 人；Elevate 最低 30 人）；30 天试用；无薪酬模块 | 年付 | [Rework 2026-08-21](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) ⚠️ |
| **Workleap**（原 Officevibe） | 平价年费 | Standard $4,999/年起、Pro $11,999/年起、Enterprise >250 人定制；**无免费版/试用** | 年付 | [PeopleOpsClub](https://peopleopsclub.com/software/officevibe/pricing) ⚠️ |

**买家实际支出（Vendr 成交数据，不是厂商标价）⚠️**：

| 产品 | 买家中位数/年 | 成交数 |
|---|---|---|
| Betterworks | $56,400 | — |
| HiBob | $46,532 | 94 |
| Lattice | $30,240 | 641 |
| 15Five | $25,650 | — |
| Culture Amp | $23,400 | 517 |
| Leapsome | $21,517 | — |
| Workleap | $11,900 | — |

**加购项与套餐细节（已核对，2026-10）**：

- **Zoho People**（国际）：加购项全公开——Zoho Recruit Enterprise $60/招聘官/月 或 $600/年；**Premium 支持 $114/月 或 $1,128/年，或按许可费的 20% 取高**；Enterprise 支持（最少 500 用户）为许可费的 25%；Jumpstart 入门实施 $1,000（25 小时）至 $4,000（80 小时）；API 包 $375/月；数据备份 $5/月；存储 250MB → 每 100 用户 5GB；API 调用 5,000 → 25,000 次/天。**许可只按活跃用户计**；**没有任何套餐包含薪资模块**；50 人 Enterprise = $4,800/年。
- **SAP SuccessFactors**：按包估算 Professional ≈$18、Performance & Goals ≈$28、Full HCM ≈$38 PEPM；共 9 档量价带（1–2,000 到 100,000+ 人）。隐藏成本还包括中间件占实施费 10–20%、培训 $15K–$75K、按人头追溯补差。
- **Leapsome**：官网 FAQ 明确「**必须买平台才能用单个模块**」；14 天试用；无设置费；实施通常 1–4 周；**同一套组合（绩效+目标+敬业度）促销期 $15/人/月、按标价含平台费则 $22**——2026-12-31 促销结束后它就是本品类最贵的组合。
- **HiBob**：第三方估算 **$5–25 PEPM**（取决于计哪些模块）；实施费小型 $3K–$10K、中型 $8K–$20K；厂商称 5,000+ 公司、1,230,200 人。
- **Betterworks**：Vendr 数据显示年涨 3–5%、自动续约需提前 30–90 天通知、2–3 年期比 1 年期低 15–30%；PeopleOpsClub 建议**先用 100–300 人跑一个 OKR 周期试点**再全员推广。
- **Peoplebox**：厂商称 600+ 企业（含 KPMG、Lightspeed、Razorpay）；OKR 可**从 Jira / Salesforce / HRIS 自动更新**；360° 支持匿名或实名两种模式。
- **PerformYard**：$5–15 跨度达 3 倍，**TCO 在拿到报价前无法确定**；免费实施 + 免费专属支持专员是本品类少见配置。

### 4.2 三个容易踩的定价陷阱（国际版）

1. **最低合同额掩盖小团队成本**：Lattice 年付最低 $4,000 —— 折算到 30 人就是 $11.1/席位/月，比标价看着贵一截；Rework 建议**低于约 35–40 席位不要选 Lattice**。Workleap 的 $4,999 起价折到 30 人 ≈ $13.89/人/月。
2. **模块叠加才是真实单价**：G2 上有针对 Lattice 的投诉称全模块组合实际常跑到 **$18–25/人/月**（入口价 $10）；Leapsome 的 CFO 评测者说"按模块计费在 40 人以上迅速变贵"；Peoplebox 被指出"加购项多易推高成本"。**问价时永远问"我要的这套组合一年多少钱"，不要问"单模块多少钱"。**
3. **实施费常常不在报价里**：Betterworks 单独收实施费（Vendr：企业级五位数起）；SAP 实施 $100K–500K+、迁移 $25K–200K、Preferred Care 约等于许可费的 22%；Workday 高度依赖伙伴实施。**SAP 1000 人全套首年约 $400K–$1M+。**
4. **真正的实施成本大多在你自己这边**：Rework 的判断是「实施成本主要是内部的——流程设计与经理培训的开销远超订阅费」。也就是说，**换系统解决不了制度没梳理的问题**，先把考核规则写成文档再谈选型。⚠️

### 4.3 公开评分与独立评测

> G2 / Capterra / TrustRadius / Gartner 均被 WAF 拦截，以下分数**仅经明确引用它们的聚合站转述** ⚠️。

| 产品 | 评分 | 样本 | 其他维度（shouldiuse.io 2026-09/10） |
|---|---|---|---|
| **PerformYard** | G2 4.8 / Capterra 4.8 / TrustRadius 4.5 | 1000+ / 150+ / 50+ | 厂商页展示，⚠️ |
| **HiBob** | G2 4.5/5 | **2,636** | 易用 5/5、深度 4/5、安全 4/5；Trustpilot 4.2/5（153），明显低于 G2 |
| **BambooHR** | 4.5/5 | ~4,900 G2 | 被赞 UI 上手快；被批规模下能力有限、**定制弱（尤其绩效评审）**、高级报表薄 |
| **15Five** | 4.6/5 | 1,927 G2 | 价值 3/5、易用 4/5、深度 4/5、安全 4/5；被批 SMB 偏贵、无免费档、不是完整 HR 套件、仅年付、六个加购单独计费、实施另收费 |
| **Lattice** | 4.7/5 | 大样本 | 价值 2/5、易用 4/5、深度 4/5、安全 4/5；被批"贵"、有**计费投诉**；1:1 与评审匿名性在 Reddit 被质疑；不支持自托管 |
| **Culture Amp** | ≈4.5/5 | 1,300+ | 价值 2/5、易用 4/5、**深度 5/5**、支持 3/5、安全 5/5；被批无公开价、小团队陡贵、"用户反馈绩效评审周期痛苦"、调研匿名性被质疑 |
| **Workday** | — | 3,366 G2 | 价值 2/5、易用 3/5、**深度 5/5**、支持 2/5、安全 3/5；被批纯询价、顾问依赖重、实施慢、**200 人以下是过度配置**；*Business Insider* 2024-05《Everyone hates Workday》；**2025-08 经第三方 Salesforce 社会工程被入侵** |
| **Leapsome** | 4.9/5 | — | 官网入门价自相矛盾；**Customer Success 最低年合同 $6,000** |

**⚠️ 过时价格警示**：BambooHR 有 2026 年旧快照仍显示 Core $5.25 / Pro $8.75 且 ATS 单独收费，与现官网（$10.25/$17.50/$25，ATS 已含在 Core）矛盾——**以厂商现页为准**。Betterworks 的 $1/$2 促销 **已于 2026-08-31 结束**。Zoho 免费版人数**其自家页面自相矛盾**（正文说"最多 53 人"，对照表写 5 人/3 人）——需向厂商确认。

### 4.4 逐家速查

| 产品 | 定位 | 强项 | 弱项 |
|---|---|---|---|
| **Lattice** | 绩效专业工具 | 结构化周期、Talent Review、**PIP**、继任、1:1、Feedback、Engagement、目标/OKR、薪酬联动；**AI Agent 自 2026-07 起对所有客户免费**，已上线 MCP | 价值分低（2/5）、有计费投诉、模块叠加后单价高、$4,000 起价 ⚠️ |
| **15Five** | 绩效专业工具 | 周会 check-in、AMAYA 洞察看板、AI 辅助评审、360、人才矩阵、职业路径；ADP + UKG 集成；3,000+ 客户 / 25 万员工 | Perform $11 **比 Lattice Performance $10 更贵**；SMB 偏贵、仅年付、加购多 ⚠️ |
| **Culture Amp** | 敬业度 + 绩效 | 敬业度调研品类标杆；People Science 咨询；**AI Coach 含在每一档**；Slack + Teams 集成；服务分层（<200 / 200–999 / 1000+） | 绩效深度不如专职评审工具；小团队陡贵；评审周期体验被批评 ⚠️ |
| **Leapsome** | OKR 导向 | 目标级联强、**有公开的模块价目表**、G2 支持分高 | **强制平台费**（$7/人/月，且 2026-12-31 后促销失效）、模块叠加后最贵、CS 最低 $6,000/年 ⚠️ |
| **PerformYard** | 绩效 + 人才发展 | **AI 层含在每档**、ADP/BambooHR/Workday/Slack 等原生集成、**免费专属支持专员**、评分高（G2 4.8/1000+） | 体量小、国际知名度低 ⚠️ |
| **Peoplebox** | OKR 优先 | 绩效+OKR+360+敬业度一体化、Slack 原生、Nova AI、厂商称 600+ 企业 | 加购项易推高成本；360 价格来源互相矛盾（$2 vs $8）⚠️ |
| **Betterworks** | 中大型 | 目标级联、**Calibration**、Conversational Intelligence、继任、技能画像、MCP；Workday/ADP/BambooHR/UKG/SAP SF 集成广 | 只为 500+ 设计、单独收实施费、企业 UI、促销已结束 ⚠️ |
| **Confirm** | AI 原生 | AI HRBP、AI 入职、AI 经理辅导、AI 服务台（Slack/Teams 内）；SOC 2 Type II、**不用员工数据训练模型** | 2026 年新发布，**尚无独立评测** ⚠️ |
| **Small Improvements / Workleap** | 轻量 | 便宜（$3–9）、上线快 | 20 人起；Workleap 无免费版 |
| **HiBob** | HR 套件自带绩效 | 绩效含在 HRIS、数据一套、易用性 5/5、2,636 条 G2 评价 | 无公开价；**分析师报告其涨价**；绩效深度不及专职工具 ⚠️ |
| **BambooHR** | HR 套件 | **Core**（员工档案、eNPS + AI 归类、Compliance Intelligence、On-Demand Pay）→ **Pro 增加绩效管理**（360º 评审周期、1:1 排期/纪要/议程、目标追踪、即时绩效报表）→ **Elite 增加薪酬管理**（带预算的薪酬规划、Mercer 薪酬对标、Levels & Bands）；150+ 集成伙伴（绩效页主推 15Five、Culture Amp、Gifted） | **绩效在 Pro 档，Core 没有**；薪资/福利/考勤是付费加购；规模下能力与定制弱 ⚠️ |
| **Workday** | 企业级 HCM | 深度 5/5、原生套件、Deloitte/PwC 生态 | 询价、顾问依赖、200 人以下过度配置、**2025-08 供应链安全事件**、AI Flex Credits 另计 ⚠️ |
| **SAP SuccessFactors** | 企业级 HCM | **单席位价最低的企业级选项（绩效与目标 $3.72）**；AI 生成级联目标、Skills 推断、360 + AI 情感分析、**Calibration**、Joule/Teams 内 AI 辅导 | 实施 $100K–500K+、迁移 $25K–200K、Preferred Care ≈22%、1–3 年自动续约；1000 人全套首年 $400K–$1M+ ⚠️ |
| **Cornerstone** | 企业级 HCM | Elevate+ 含绩效、HCM+ 含薪酬/继任/流动、Workforce AI 就绪度代理 | 全线询价 ⚠️ |
| **Zoho People** | 中小套件 | 绩效块完整（目标/KR/技能/胜任力/360/自评/多评人/OKR 级联/check-in/**九宫格**/报告）**但仅 PREMIUM 及以上**；Zia AI 全档可用；16 语言 | **绩效不在低档**；免费版人数官网自相矛盾 ⚠️ |
| **Workable** | ATS 为主 | **把绩效面谈做成评审周期里的"会"**（必选/可选、阻断签署、截止时间、Calendar/Teams/Zoom 同步、经理与员工分别记录且 HR 可见）；MCP server | 本质是招聘产品，绩效是 +$39/月 加购 ⚠️ |

**其他已核实、篇幅较小的产品**（避免重复出现时的快速排除用）：

| 产品 | 状态 / 要点 |
|---|---|
| **Engagedly** | 询价制；被称「中端市场每美元的功能广度」——评审/目标/反馈/认可/学习一体，但单模块深度不如 Lattice/Culture Amp ⚠️ |
| **Trakstar Perform**（Mitratech，2023-04 收购原 Circa） | 仅询价；UI「落后一代」；**买它是为了套件整合，不是为了好用** ⚠️ |
| **Primalogik** | **已停止公布按人费率**；Performance 套餐 25 人起；月付年付减两个月；强在 360 反馈与意见调研，不强在 OKR ⚠️ |
| **Workleap**（原 Officevibe） | 免费版与按人计价**均已取消**，改为 $4,999/年起 ⚠️ |
| **WorkBoard** | 2025-05-28 被 Quantive 收购；仅询价；战略执行工具，**不会替你跑评审周期** ⚠️ |

### 4.5 品类级洞察

- **AI 的三个层次**：① 写作辅助（评语草稿、纪要）② 顾问（AI Coach / AI Agent 主动给建议与追问）③ 结构化替代（AI Onboarding、AI Service Desk）。**没有任何一家公开声称能替代校准会中的人际判断。**
- **MCP 正在成为新的集成层**：15Five MCP、Lattice MCP、Betterworks MCP、Workable MCP server 均已上线——方向是让 AI 助手直接读绩效数据并跑流程。
- **一个值得抄的产品设计**：Workable 把「绩效面谈」做成评审周期里的一个**受控事件**（可阻断签署、可截止、经理与员工分别留痕、HR 可见）——比"让管理者记得聊"可靠得多，与 Moka 的"面谈卡点"同一思路。
- **行业在往 HCM 里收拢**：Sapient Insights 2024–2025 HR 系统调查显示绩效管理是被替换最频繁的 HR 应用之一。⚠️
- **⚠️ 已退市/已易主，不要进候选**：Microsoft **Viva Goals 已于 2025-12-31 停服**；**WorkBoard 于 2025-05-28 被 Quantive 收购**（纯询价，且不会替你跑评估周期）。
- **⚠️ 名字查无此产品**：**Performa** 在本品类无法核实（能查到的 Performa Recruit 是招聘软件）；**Englyst** 未找到任何 HR 产品（只有同名丹麦网页设计公司）。可用替代：PerformYard、Small Improvements、Leapsome、Peoplebox、Confirm。**Sapling AI 全部资料都指向招聘/外呼，不属绩效品类。**

## 5. 国内厂商

### 5.1 形态与代表

36 氪企服点评「人力资源一体化」榜单（品类板）：薪人薪事 4.1（403 点评）> i人事 4.0（210）> 北森 iTalent 4.0（630）> Moka 4.0（348）> 聘聘云 HCM 3.9（27）> SAP SuccessFactors 3.8（79）> Workio 3.8（29）> Workday 3.7（108）> 慧人力 3.6（15）。[榜单](https://www.36dianping.com/rank/3-144) ⚠️

> ⚠️ **读这张榜要注意口径**：榜上 Moka 的 348 条点评属于 **Moka 招聘系统**（榜单条目描述即「Moka 招聘系统」），而 **Moka People（HCM 侧）在其产品页只有 1 条点评、暂无综合评分**。[Moka People 页](https://www.36dianping.com/vs/nn2o.html) 也就是说「Moka 口碑好」目前**缺乏可量化的第三方证据**，选型必须要求 POC + 参考客户通话。

| 厂商 | 定位 | 关键差异点 |
|---|---|---|
| **北森 iTalentX** | 一体化 HCM，央国企主力 | 20 项发明专利 + 鲁班 PaaS；信创增强包（见 5.3）；绩效方法论最全（KPI/OKR/PBC/BSC/双轨制/项目制/360/邀请反馈/按指标评价 + 组织绩效强制分布联动 + PIP 自动发起）；API 完整 |
| **Moka People** | 中大型 HCM（招聘强，绩效跟上） | 多模式并行（KPI/OKR/360/积分制同平台）、动态强制分布（按层级与部门规模差异化）、自动催办、**官方绩效 API 最完整**（结果回写 + 活动状态 Webhook）；实施 2–3 个月 |
| **飞书绩效** | 协同平台自带 | 方法论最完整的一份公开材料：58 页官方白皮书《飞书 OKR 绩效一体化解决方案手册》——**把目标管理与绩效评估解耦**（OKR 创造价值，360+校准识别产出，**不用目标达成率打分**） |
| **钉钉智能绩效** | 协同平台自带 | 官方页面即「融合 OKR、KPI、积分制等多种管理工具」；**绩效属专业版付费能力**，免费版不覆盖 |
| **薪人薪事** | 中型企业一体化 | **国内最接近公开价的一家**：单模块 5180 元/用户/年；KPI/PBC/OKR/360/项目制/积分制六种模式；36 氪点评 4.1 分/403 条（同类均分 2.3） |
| **i人事（利唐）** | 钉钉人事加强版 | 强项是复杂排班/计件（连锁 600+ 班次、物业代打卡、教育课时费折算），**不是白领精细化绩效**；支持公有云+本地化部署+专有云 |
| **用友 YonBIP / 金蝶 s-HR** | 国产 HCM 大厂 | 用友已把「替代 SAP/Oracle 人力系统」做成成体系的销售叙事；组织能力强、私有化与信创路径成熟 |
| **红海云 eHR** | OA 出身、唯一给出深度绩效方法论 | RedPaaS 低代码 + RedAPI；产品线含**干部管理、职称评审**；国企央企客户群（航天科工、沪东中华、中国黄金等） |
| **泛微 e-cology / e-office / eteams** | OA 流程模块形态 | 绩效做成 OA 流程模块；与已有 OA/ERP 同库；e-office 明示「提供非常丰富的 API」 |
| **盖雅工场 GaiaWorks** | ⚠️ **劳动力管理 WFM，不是白领绩效 SaaS** | 见 5.1.1 |

#### 5.1.1 ⚠️ 最容易踩的坑：盖雅 ≠ Moka，蓝领 ≠ 白领

- **盖雅（苏州盖雅，GaiaWorks）= 劳动力管理（WFM）厂商**：蓝领/一线/连锁场景——蓝领阳光绩效（产量与工时关联激励、计件分配可追溯）、AI 奖金管理 AI ICM、计件薪资、销售佣金、即时激励；KPI 口径是「人效」（工时→成本→产出）。**它不做 OKR/BSC/360/校准会那一套**。规模自述：服务员工 700W+、中大型客户 1800+、34 国、**15 个多语言版本**、SOC2 Type II / ISO 9001/27001/20000 / **等保三级**、劳动力管理信创版；投资方含 GGV、Matrix、**腾讯**、EDBI；持有 **SAP SuccessFactors 分销+服务+构建三合一金牌**，2026-03 首获 SAP SmartRecruiters 交付认证，2026-04 与 SAP 打通吉利出海 HR 全链路。🏷️ [盖雅官网](https://www.gaiaworks.cn/) ｜ [信创版](https://www.gaiaworks.cn/solutions/xc) ｜ [SAP 资质](https://www.gaiaworks.cn/SAP.html)
- **Moka People（北京希瑞亚斯/才望）= 中大型 HCM**，与盖雅无关。
- ❗**「百度 Moka」的说法未获证实**：innoHere 披露的 Moka 完整股东列表中**没有百度**，已知投资方为 GGV、高瓴、GSR Ventures、Blue Lake、Xiang He Fund、上海峰瑞等，现股东为摩卡科技(香港) 100% 持股。[innoHere](https://www.innohere.com/ir/111446/frame.html) ✅

> **选型错误警告**：拿盖雅/i人事 的「KPI」去对标北森/Moka 的 OKR+360+校准，是本品类最常见的误配——它们的 KPI 是工时/产量口径。

### 5.2 定价现状（这是国内选型最大的信息缺口）

国内主流 HR SaaS **几乎都没有官网公开标价**：北森、Moka、薪人薪事、i人事、用友、金蝶、泛微等官网入口均为「预约演示 / 获取报价」。

少数有公开锚点的：

| 产品 | 公开价 | 来源 | 级别 |
|---|---|---|---|
| **飞书**（全平台按席位） | 商业标准版 **50 元/人/月**（≤500 用户）、专业版 80、旗舰版 120；按年付费 | 36 氪企服点评 + QUASA 转述飞书官方 service 页 | ✅ 双源一致。**这是飞书全平台订阅价，不是绩效模块单价**——飞书绩效作为 People 模块随平台订阅 |
| **钉钉**（按年企业方案） | 标准版免费；**专业版 9,800 元/年起**（100–500 人） | 同上 | ✅ 双源一致。**绩效管理属专业版付费能力** |
| **薪人薪事** | **单模块 5,180 元/用户/年**（0–50 人 / 1 年 / 1 模块档，最短有效期 1 年） | [36 氪企服点评产品页](https://www.36dianping.com/space/4876500124) | ⚠️ 单源，页面明示「定价信息由产品提供商提供…最终成本须与卖方沟通协定」 |
| **Zoho People 中国版** | 免费版 5 名员工永久免费；基础/专业/**高级（绩效管理在此档）**/企业版；500+ 用户须邮件询价 | [zoho.com.cn/people/zohopeople-pricing.html](https://www.zoho.com.cn/people/zohopeople-pricing.html) | ✅ 官网存在，但**金额由 JS 加载，本次抓取为空**，需人工打开切换「按月/按年」与币种 |

**其他产品的参考区间**（第三方/厂商口径，仅供预算锚点，**不是报价**）：
- 北森 5 年 TCO（300 人制造企业）：**25→22→30→35→40 万，累计 152 万**；首年实施 5 万；第 3 年 420→500 人跨档，基础订阅 12 万→18 万（**+50%**，服务商称之为「第一个成本悬崖」）；第 4 年起定制开发 7 万→11 万（「第二个成本悬崖」）；接口开发 **2–5 万实施 + 3–8 万/年 API 年包**；隐性人力（专职 HR 数字化运营 + 各模块 owner）**15–25 万/年，未进 SaaS 账单**。⚠️ [开沿科技 2026-07-05](https://www.kaiyan.net/blog/hr-saas-3-way-beisen-xinrenxinshi-2haorenshibu-5y-tco/)（**该作者是钉钉认证服务商，有选型服务动机，文末引导留资**）
- 北森官方自己的估算（🏷 明确标注「具体价格未公开，以下为基于行业经验的估算」）：全场景 50–200 人 10–25 万/年、200–500 人 25–60 万/年。[北森 Mavens 深度评测 2026-07-15](https://www.beisen.com/res/2842.html)
- Moka 博客给出的市场区间（🏷）：主流绩效系统按人头数年费，**200–500 人约 8–15 万/年**（含绩效+人事+假勤），500–1000 人约 15–30 万/年。[Moka 2026-10-15](https://mokahr.com/blog/48418.html)

**报价单的五个坑**（绩效宝 2026-09-14 ⚠️ 单源营销稿；与开沿的服务商复盘高度重合 → 坑点本身可视为 ✅ 多源印证）：
1. 按人头计费的**基数口径**（在职人数 / 活跃账号 / 用到该模块的人数）——年底涨人费用跟着涨
2. **实施费另算**，首次配置费几千到几万
3. **模块拆分加购**，demo 时全开、签约后按需加购，总价翻倍
4. **续费涨幅没约定**，第二年涨 15%–30% 并不少见
5. **数据导出限制**，历史考核数据导不出来等于被绑架

开沿的服务商复盘补充了三个 HR SaaS 特有的（✅ 与上条并源）：**模块激活费按开关计费**、**员工数跨档按新档全价补齐当年剩余月份**、**接口开发费单独议价**（销售会先说「先按基础签，接口上线时再谈」）。其给出的极端案例：合同价 9.8 万、实付 23.3 万（多花 13.5 万）——绩效要用高级版才有 KPI 自定义权重（+3.6 万/年）、招聘要专业版才能接 BOSS/智联（+2.4 万/年）、人数跨档补差（+4.5 万）、接金蝶工资表 API（+3 万/年）。

### 5.3 私有化与信创（央国企硬门槛）

北森官网 2026-06-15 明确其「自主可控信创增强包」：兼容国产 CPU（**鲲鹏、飞腾**）、国产 OS（**麒麟、统信**）、国产数据库（**达梦、人大金仓**）；持有**等保三级 + ISO 27001 + SOC2 Type II**；20 项发明专利；累计服务 6000+ 企业（含 70%《财富》中国 500 强，🏷 厂商口径）；给出 24 个月四阶段实施路径。🏷️ [北森原文](https://www.beisen.com/res/2683.html)

用友的国产化替代叙事是最有信息量的一手材料（🏷 厂商自述，2025-11-17）：HR 系统因涉及**数据主权、本地化存储与跨境合规**成为替代重点领域；标杆客户含招商局集团、中国电信、中国五矿、中国海油、中国中化、中粮集团；替换路径三维建议——领域维度【先易后难】（人力管理复杂度低于业务管理，中国中化/中国海油均先替人力）、组织维度【先试点后推广】（招商局据此替换 Oracle）、模块维度【一次性全面替代 / 先核心再外围 / 先外围再核心】；七条避坑指南里最关键的一条是**「信创适配成立专项小组」（业务+IT+安全+供应商）**；标杆数字：招商局借 BIP 数据迁移工具完成**约 45 万在职/离职员工**数据迁移。规模自述：连续 3 年入选 Gartner 千人以上规模企业 HCM 云魔力象限，服务 54 家一级中央企业、50 家世界 500 强、逾 9000 家行业领军企业、38 万家下属成员企业、7000 万+ 用户。[用友原文](https://yonyou.com/subject/yy-rl-dhr/news/4286)

> ⚠️ **北森自述的市场地位口径不一致**：同一页既写「连续四年蝉联第一（IDC 数据）」，FAQ 又写「连续三年」——引用时只写「IDC 口径的绩效管理 HRSaaS 市占率领先」。

从这些材料里能读出央国企选型的**真正筛选条件**，与「功能好不好用」无关：
1. **信创兼容性认证**（不满足直接出局）
2. **数据安全等级**（等保三级）
3. **干部管理能力**（选拔/任免/考核/职称评审，国资体系特有）
4. **多层级集团架构**（集团–二级–三级）+ 国资委穿透式监管
5. **复杂薪酬体系**（基本工资 + 绩效工资 + 津贴 + 补贴）

### 5.4 AI 落地的真实边界（2026）

**没有任何一家公开声称能替代校准会中的人际判断与利益协调。** 全市场可查的 AI 绩效能力集中在五类：目标润色 / 评价草稿 / 面谈录音转写与纪要生成 / 评估偏差量化 / 排班试算。

**北森 AI 绩效助手**（🏷）：多源数据整合（目标达成率、ERP/CRM 业务数据、客户评价、协作记录）→ 自动生成带数据的评语 → 识别「趋中效应/部门偏高/评分异常/对比效应/相似偏见/晕轮效应」并提示校准 → 按部门/职级/序列/司龄四维校准；SMART 目标润色、AI 自动生成绩效评价、结构化面谈建议；明确声明「AI 不替代管理者决策」。[北森原文 2026-05-07](https://www.beisen.com/res/2550.html)
该文中的「公平性提升 40%、评语质量提升 300%、申诉率下降 60%」**是厂商营销数字，无第三方验证**，不可作为选型依据。

**Moka 的落地形态最具体**（🏷 厂商博客转述客户案例，客户名公开：吉因加，基因科技，>500 人）[Moka 案例 2026-10-16](https://mokahr.com/blog/48554.html)：

| 维度 | 上线前 | 上线后 |
|---|---|---|
| 季度考核全流程周期 | 2–3 周 | 约 1 周 |
| 绩效面谈覆盖率 | <30% | 100%（系统卡点强制） |
| 绩效结果应用 | 导出 Excel 手工匹配 | 自动同步薪酬模块 |
| 申诉率 | 15% | 5% |

其中**最有产品借鉴价值的三个机制**：
1. **小团队强制分布豁免**——8 人以下团队允许突破比例限制，由上级主管自主评定。吉因加的规则是 S≤10%、A 20–30%、B 50–60%、C+D≤20%。
2. **面谈确认作为流程卡点**——主管不完成面谈并记录要点，员工就看不到绩效结果。
3. **组织绩效与个人绩效双轨**——客户原本是 120 分制（组织）+ 五等级制（个人）并存无法映射；在系统内做成可配置联动。Moka 的规则引擎还支持「项目经理评估 60% + 职能经理 40% + HRBP 校准 + 部门负责人终审」这类角色化审批。

Moka AI 产品线：**Eva（招聘）/ 人事 Eva / BP Eva（人才管理）**，BP Eva 覆盖 AI 面谈实时转写、自动生成纪要与改进建议（厂商称「记录负担降低 80% 以上」，🏷 未获第三方验证）。其官方 Open API 有独立「绩效接口 API」章节：绩效结果方案/等级规则/活动查询、员工绩效结果查询与**回写**、目标增改、Webhooks 含绩效活动状态变更 ✅。

**飞书的方法论最值得读**（✅ 官方 58 页白皮书经两份独立摘要互证）：核心主张「**把目标管理与绩效评估解耦——OKR 负责创造价值，360 度评估与校准负责识别产出，不用目标达成率打分**」；链路为 目标管理（制定/对齐/跟进/复盘 + AI 助手诊断与对齐视图）→ 多源评估（自评+360+上级，360 反馈降噪、**量化展示评估偏差**）→ 校准与反馈（**逐级校准、自下而上**、**校准矩阵**、整体分布/司龄分类/异常关注）→ 1on1（4A 原则：帮助目的、可行、感激赞赏、接受或拒绝）→ **绩效申诉** → 与激励/培训/晋升衔接；并给出**四象限差异化落地**（互联网=经典 OKR；高科技制造=承诺型+愿景型 OKR；制造业/零售=核心指标 OKR/北极星；转型企业=敏捷 OKR）。实践案例：理想汽车自 2021 Q2 起使用（承诺型 OKR + 360 度评估 + 上级综合给出档位）。飞书开放平台有正式 `performance-v1` API ✅。

**独立 AI 绩效创业公司**：方云智能（随行付孵化，AI 研发绩效，36 氪首发 2022-04-13）是最纯粹的中国 AI 绩效创业公司——静默式采集代码贡献/任务按期完成率/工作饱和度等形成员工画像；付费客户近百家、50% 员工规模 50–200 人。⚠️ **但公开信息止于 2022-04，此后无进展报道 → 存续与现状必须先核实，不要直接纳入选型**。[报道](https://www.sohu.com/a/537478456_114778)

### 5.5 实施周期与上线根因

- 北森：基础三件套 3–4 周；加薪酬 4–8 周；**加绩效 8–16 周**（⚠️ 服务商口径）
- Moka：标准 2–3 个月（需求调研与规则配置 2–3 周 / 数据迁移与流程测试 3–4 周 / 全员培训与试运行 2–3 周）
- 根因不在软件：**「80% 的 HR SaaS 项目失败原因不是系统选错，是 HR 制度本来就没梳理清楚」**（开沿同口径）；北森官网也承认「绩效体系本身没定型的公司会边配边改」🏷️
- 服务商对北森的核心批评（⚠️ 有动机）：**「北森贵的核心原因不是定价高，是产品设计瞄准 300 人以上 + 有独立 HR 团队 + 追求绩效体系精细化的企业」**；「100 人以下的公司买北森，最贵的不是 licence 费，是**配不出来、用不起来**——一个 5–10 万的招聘模块，中小 HR 团队用 3 个月还搭不起漏斗，最后回到 Excel」

## 6. 低代码/零代码自建路径（<100 人的现实解）

| 工具 | 能力 | 适合度 |
|---|---|---|
| **简道云** | 官方帮助中心有完整「绩效管理」场景方案与搭建教学；提供**独享版**（私有部署） | ⭐ 最高：表单/流程/权限/仪表盘齐全，HR 自己就能搭 |
| **钉钉宜搭** | 阿里系低代码，模板市场丰富，天然带钉钉审批/消息 | ⭐ 高：考勤数据免同步 |
| **飞书多维表格** | 表格即数据库，自动化+机器人+仪表盘 | ⭐ 高：OKR/360/收集类流程 1 天能搭出来 |
| **氚云 / 明道云** | 同类零代码，明道云在流程与权限粒度上更细 | 中高 |

**能自建到哪一步**：目标（OKR/KPI）+ 360 评价 + 评分汇总 + 分布比例 + 面谈记录 + 申诉，**可以自建**；**做不好的**——跨系统取业务数据做证据链、复杂校准矩阵（联合体口径、二次分布、白名单占名额）、薪酬联动计算、多层级集团口径统一、数据仓库与 People Analytics。

**成本量级参考**（服务商口径，⚠️ 非审计数据）：强制分布定制——纯配置 **3 万–20 万** / 低代码或规则引擎扩展 **15 万–80 万** / 深度定制开发 **60 万–300 万+**。[红海云 2026-03-09《如何在绩效系统中实现"强制分布"》](https://www.hr-soft.cn/info/2026030939120.html)。这个数字说明：**「厂商说支持强制分布」和「你要的那个强制分布」之间，隔着 3 万到 300 万。**

## 7. 开源实况（GitHub API 实测，2026-11-06）

### 7.1 有真实社区的项目（其中一项经核实已排除）

| 项目 | Stars | 语言 | 许可证 | 最近推送 / 发布 | 绩效覆盖 | 明确缺什么 |
|---|---|---|---|---|---|---|
| [operately/operately](https://github.com/operately/operately) | 617 | Elixir | **主体 Apache-2.0**；根目录 LICENSE 首行注明 `ee/` 目录另受 Enterprise Edition License 约束（本次 `main` 分支无 `ee/` 内容，⚠️ 需向厂商确认） | 2026-11-05 推送，v1.10.0 发布于 2026-10-20（[release](https://github.com/operately/operately/releases/tag/1.10.0) 附 `operately-single-host.tar.gz`） | Goals/OKR、check-in、项目、消息板、CLI + API、KPI；**可自托管**（单机 tarball + docker compose）；自称「open source company operating system」 | 无 360、无校准、无薪酬联动；**有商业 EE 边界** |
| [OCA/hr 的 hr_appraisal_oca](https://github.com/OCA/hr/tree/18.0/hr_appraisal_oca) | OCA/hr 仓库 286 | Python | **AGPL-3.0**（[manifest 原文](https://raw.githubusercontent.com/OCA/hr/18.0/hr_appraisal_oca/__manifest__.py)：v18.0.1.2.0、`depends: base/hr/mail`、`installable: True`） | Odoo 18.0 分支，OCA/hr 仓库 2026-11-06 仍在推送 | Odoo 的**开源**绩效考核模块（appraisal 表单、模板、标签、向导、邮件模板、权限） | 只做 appraisal 流程，无校准、无强制分布、无 360；能力随 Odoo HR 基础模块 |
| [get-thriving/thrive](https://github.com/get-thriving/thrive) | 173 | Python | MIT | v1.3.3（2026-05-28）；2026-11-01 仍在推送 | "goals management system" | 仅目标管理 |
| [easysoft/zentaopms](https://github.com/easysoft/zentaopms) | 1,717 | PHP | GitHub API 返回 NOASSERTION（官方称 AGPL 或 ZPL 双授权） | 最新正式 release 为 **22.6**（2026-10-21 发布，源码 tag `zentaopms_22.6_20260917`）；仓库 2026-11-04 仍在推送 | ❌ **纠正：禅道没有「员工绩效考核」模块**。官网「效能管理」是**研发效能度量**（内置 291 个度量项、25 个基础度量库、66 图表、52 透视表、9 大屏），面向交付过程而非员工绩效打分。[官网效能管理页](https://www.zentao.net/performance-management.html) ｜ [各版本功能差异](https://www.zentao.net/book/zentaopms/961.html?fullScreen=zentao) | **不应作为绩效管理系统候选**；仅可作为「研发效能数据来源」 |

### 7.2 值得知道但要清醒的小项目

| 项目 | Stars | 许可证 | 说明 |
|---|---|---|---|
| [thijsdezoete/blik](https://github.com/thijsdezoete/blik) | 13 | AGPL-3.0 | **唯一一个专门做匿名 360 的开源项目**（"self hosted & open source anonymous 360 review software"，v0.1.0 / 2026-11-04，Python）——但 13★、v0.1.0，是原型不是产品 |
| [oslokommune/okr-tracker](https://github.com/oslokommune/okr-tracker) | 91 | MIT | Vue + Firebase，**纯客户端、没有服务端**，不能做企业级多租户 |
| [CybroOdoo/OpenHRMS](https://github.com/CybroOdoo/OpenHRMS) | 169 | AGPL-3.0 | 2026-10-27 仍在推送，OpenHRMS 的事实标准仓库（其余为 A. Hamouda / namnguyenphuong355 的分支） |

### 7.3 大套件里的绩效模块（实测）

| 套件 | 事实 |
|---|---|
| [frappe/hrms](https://github.com/frappe/hrms) ★9,023 GPL-3.0 | 绩效板块**恰好是六项**：Appraisal Template、Appraisal Cycle、Appraisal、Employee Performance Feedback、Goal、Appraisal Overview Report。**最终分 = avg(目标/KRA 分、反馈分、自评分)**——公式简单粗暴，**无校准、无 1:1**。[官方文档](https://docs.frappe.io/hr/introduction) |
| [orangehrm/orangehrm](https://github.com/orangehrm/orangehrm) ★1,160 GPL-3.0 | 绩效是高级版功能，开源版不含 |
| [odoo/odoo](https://github.com/odoo/odoo) ★55,580 | ⚠️ **修正**：Odoo 的绩效评审**不只在闭源的 Enterprise**——社区 OCA 已有 **AGPL-3.0 的 `hr_appraisal_oca`**，是真正可自托管的开源实现 |

### 7.4 ❌ 四条被广泛误传的项目（本调研纠正）

| 误传 | 事实 |
|---|---|
| **Perdoo 是开源 OKR / 可自托管** | ❌ **Perdoo 是商业 SaaS**（web.perdoo.com）：免费版 €0 限 5 人，Premium €6.40/人/月，Supreme €8/人/月，**Performance Reviews 是 Supreme 专属付费功能**。GitHub 上的 `perdoo` 组织是无关的 Django/Shortcut-Linear 集成组织（其仓库 0★）。第三方 `perdoo-mcp` 只是针对其 GraphQL API 的封装，产品本身闭源 |
| **Candas 是开源 OKR** | ❌ `boehs/candas` 是**数据科学库**，与 OKR 无关 |
| **Ambie 是 OKR 工具** | ❌ `jenius-apps/ambie` 是**白噪音/专注 App** |
| **RuoYi 系自带绩效模块** | ❌ 上游 RuoYi-Vue README 列出的 18 个内置模块**不含绩效**，只有后台 CRUD；市面"若依绩效"全是第三方分支 |

### 7.5 结论

想要开源，**唯一可行路径是「大 HR 套件 + 自己写绩效域」**，不是找一个现成的绩效系统：
- 最接近"能上生产的开源绩效"的组合是 **Odoo CE + OCA `hr_appraisal_oca`**（AGPL-3.0，只做 appraisal 流程）或 **Operately**（主体 Apache-2.0，但只有 OKR/check-in/KPI，无评审/校准，且有 EE 商业边界）；
- 两者都缺**校准、360、多层级集团口径、薪酬联动**——而这正是本品类真正的成本所在；
- 独立的 360 只有 `blik`（13★、v0.1.0），是原型不是产品；
- **禅道虽是 1,717★ 的成熟开源项目，但它的「效能管理」是研发效能度量，不是员工绩效考核，已从候选排除**；
- 任何声称"RuoYi 自带绩效"的说法都需要追问模块来源。

### 7.6 自建可用的积木（许可证已逐个核对）

| 组件 | 许可证 | 商用与多租户注意 |
|---|---|---|
| [n8n](https://github.com/n8n-io/n8n) | **Sustainable Use License（源码可见，非 OSI）** | **仅限内部业务用途**，不能做对外 SaaS |
| [Dify](https://github.com/langgenius/dify) | **修改版 Apache-2.0** | 禁止多租户、要求保留 logo |
| [Metabase](https://github.com/metabase/metabase) | 企业版外 AGPL / 内部 Metabase Commercial | 嵌入式分发要算商业许可 |
| [Airbyte](https://github.com/airbytehq/airbyte) | **ELv2** | 非 OSI，规模化 SaaS 有条件限制 |
| [LimeSurvey](https://github.com/LimeSurvey/LimeSurvey) | GPL-2.0-or-later | 问卷/360 可用 |
| [Redmine](https://github.com/redmine/redmine) | GPL-2.0 | 评审流程/工单可用 |
| [DataEase](https://github.com/dataease/dataease) | GPL-3.0 | 国内 BI 替代，接数仓出看板 |

> ⚠️ **许可证是自建的第一个坑**：n8n 与 Airbyte 都不是 OSI 许可证，Dify 又禁多租户——**把"开源"默认当"可商用 SaaS 底座"是错的**。

### 7.7 小团队自托管参考架构

面向 20–200 人、能自己运维一套服务的技术团队。核心原则：**业务数据活在对象层，开源件只承担「存储 / 流程 / 看板 / 身份」四件事，绩效规则全部自己写**——因为第 8 节那些痛点（校准、豁免、留痕、卡点）没有任何开源件替你解决。

```
┌─ 接入层
│  Nginx / Caddy（TLS 终止、反向代理）
│  Keycloak 或 Authentik（OIDC/SSO，统一身份；不要把账号散在各组件里）
├─ 应用层（自己写，唯一承载业务规则的地方）
│  API：Go + chi 或 Node + Fastify/ NestJS（单职责、结构化错误码）
│  领域：cycle / goal / review / calibration / one-on-one / comp / analytics
│  数据库：PostgreSQL（JSONB 存证据引用 evidence_refs，关系表存评分与状态机）
│  任务/催办：pg_cron 或 Temporal（周期开始、截止前 2 天、面谈卡点、结果公示）
├─ 现成开源件（只做下面四件事，别指望它们懂绩效）
│  LimeSurvey（GPL-2.0）或 SurveyJS → 360 问卷与匿名反馈收集
│  Operately（Apache-2.0，注意 EE 边界）→ OKR / check-in / 目标对齐，或直接自建目标域
│  Metabase（AGPL）/ DataEase（GPL-3.0）→ 分布看板、趋中检测、四维校准分析
│  Redmine（GPL-2.0）→ 评审流程工单化（可选；也可直接用自己写的状态机）
│  n8n（Sustainable Use，仅限内部业务用途）→ 通知编排；若做对外 SaaS 必须换掉
├─ 数据层
│  Airbyte（ELv2，注意许可）或直接 ETL 脚本 → 从 GitLab/Jira/CRM 抽业务数据进证据库
│  dbt + Postgres/ClickHouse → 绩效宽表与历史快照（规则版本回放依赖它）
└─ AI 层（可选，最后再上）
   Dify（修改版 Apache-2.0，禁多租户）或直连 LLM API
   硬约束：AI 只能引用 evidence_refs，不得凭空生成事实；输出需人审后入库
```

**部署顺序（按 ROI 排）**：
1. 先上 `cycle + goal + review` 三张表 + 一个「面谈记录是结果可见前置条件」的卡点——这一步就能把面谈覆盖率从 <30% 拉到 100%；
2. 再接 SSO 与通知，让全员真的用起来；
3. 然后做 `calibration`（含 `exempt_when`、弹性区间、白名单、规则版本快照）——这是唯一必须自己写、也最值钱的部分；
4. 最后才接 BI 与 AI。**顺序反了会做出一个漂亮但没人用的系统**。

**许可证红线**（复用 7.6）：这套架构若只服务自己公司，n8n / Dify / Metabase 都能用；**一旦要作为产品对外多租户交付，n8n 的 Sustainable Use、Dify 的禁多租户条款必须先替换或取得商业授权**。

## 8. 共性痛点（无论国内外）

1. **「印象分」**：管理者凭印象打分，缺少数据支撑与客观标准 → 优秀员工不服、差绩效无改进动力。🏷️
2. **趋中效应**：管理者倾向给中间分 → 分布形不成区分度，强制分布又被当成「一次填表」。照搬 GE 的 271 强制分布，小团队会出现「为了凑比例硬给好员工打 C」的荒诞场景。🏷️ [Moka 官方博客](https://mokahr.com/blog/48418.html)
3. **校准难，且在多数标准 SaaS 里只是「提交—审批」**：不支持会中多人并发调整、证据留痕、规则版本回放；「导出名单→线下开会调档→再导入」是普遍做法，导致**过程不可审计**，无法应对劳动争议与内部申诉。⚠️ [红海云 2026-03-09](https://www.hr-soft.cn/info/2026030939120.html)
4. **强制分布的三类必然冲突**：A 高绩效团队也要出低等级（心理契约冲击最大）｜B 部门之间「抢 A」导致内耗（激励结构问题，不是道德问题）｜C 劳动争议风险（程序正义：是否有明确的绩效改进过程、培训调岗记录、可证明的沟通反馈）。⚠️ 同上
5. **小团队无法用强制分布**：8 人按 10% 是 0.8 个 S，数学上不成立。可行解法：按团队规模动态启用（50 人以上启用、10 人以下自由分布）、弹性区间（A 允许 5%–10%）、豁免白名单（关键岗/新员工）、联合体口径（小部门合并）、二次分布（部门内分布后再公司级校准）。✅ 两源一致（红海云 + Moka）
6. **面谈流于形式且无留存**：行业口径「超过 60% 企业绩效面谈覆盖率不足 50%」🏷️；反模式是面谈记录 10 个必填字段导致管理者干脆不记——建议**最小化原则**：只要求 3 个核心字段（成绩亮点 1 句、待改进项 1–2 条、下季度目标 1–3 条）。🏷️ [Moka 官方博客](https://mokahr.com/blog/48418.html)
7. **数据割裂**：绩效结果与薪酬/晋升之间仍是手工搬运——这恰恰是 Moka、薪人薪事、北森、盖雅、Zoho **共同的核心卖点**，反证其普遍存在。典型口径「绩效结果公布到薪酬调整落地，中间要隔 1 个月」🏷️；**数据打通比单点功能更影响最终收益**。🏷️
8. **隐性根因是组织主数据缺失**：很多项目 **UAT 阶段才发现「分布口径算不出来」**，根因不是绩效模块，而是组织架构/序列职级/岗位族/成本中心四类口径没准备好。⚠️
9. **AI 只到「写得像人」**：不接业务数据的 AI 评语仍是无据可依的漂亮话。质量高度依赖底层数据完整度（「垃圾进垃圾出」）🏷️；且 AI 需要冷启动期（北森自曝 AI 招聘官需要 1–2 个月数据积累）。
10. **多层级集团口径不统一**：集团/二级/三级各一套标准，绩效无法横向比较；权限分层分级复杂度高（北森称需按地点、职务、合同法人等明细授权）。
11. **出海与合规**：多语言界面、GDPR/SOC2、各国薪酬合规是境外产品的门槛，也是选型时的高频投诉点。跨国绩效制度差异（欧美重 continuous feedback + Talent Review，中国重强制分布与职级薪酬挂钩）**几乎无法用一套模板覆盖**，出海方案必须问清「海外实体用哪套考核法」。
12. **私有化 ≠ 更容易**：私有化交付周期更长（3–6 月+）、变更成本更高、需长期运维。
13. **模块叠加导致真实单价失控**（国际）：Lattice 全模块组合常跑到 $18–25/人/月、Leapsome 按模块计费在 40 人以上迅速变贵、Peoplebox 加购项多易推高成本；**BambooHR/Zoho 的绩效都不在最低档**。

## 9. 选型决策矩阵

| 规模 | 无 HRIS | 已有 Workday/SAP | 私有化/信创刚需 | 出海多语言 | 推荐 |
|---|---|---|---|---|---|
| **<50 人** | 15Five Engage($4) / Small Improvements($3–9) / 钉钉+免费表单 / 飞书+多维表格 / 简道云 | — | 简道云独享版 / 自建 | 飞书 | **别买专业工具**；注意 Lattice 在 35–40 席位以下有 $4,000 地板价，Workleap $4,999 地板 ≈30 人时 $13.89/人/月 |
| **50–500 人** | Moka People / 薪人薪事 / 飞书绩效 / Lattice($13) / Peoplebox($8) / PerformYard($5–15) | 套件自带模块 | 北森 / 用友 YonBIP / 金蝶 | Lattice、15Five、HiBob | 有 HRIS 就用套件模块；没有就上专业工具 |
| **500–5000 人** | Culture Amp（engagement+绩效）、Betterworks($8–9)、北森、Moka | 套件 + 专业工具分层 | 北森信创包 / 用友 YonBIP / 红海云 | Culture Amp、HiBob | 先定 HRIS，再定绩效层 |
| **5000+ 人** | 不建议单点采购 | Workday / SAP SuccessFactors / 北森 | 同上 | Workday、SAP | 走 RFP + 实施商对比，不看公开评分；SAP 1000 人全套首年 $400K–$1M+ |
| **蓝领/一线/连锁** | — | — | 盖雅（含信创版） | 盖雅（34 国 15 语言） | 盖雅 / i人事；**别拿它们的白领绩效能力去对标北森/Moka** |
| **强制分布/复杂校准是核心诉求** | 任何通用工具都要**单独询价该项定制** | 集团级项目 | — | — | 必须在标书里写死规则边界条件，否则会被「支持」两个字骗 |

**四条硬规则**：
1. **先定 HRIS，再定绩效层**——绩效数据（历史评级、分布）必须和人事、薪酬同源。
2. **询价必须问第二年多少钱**——续约涨幅、实施费口径、最小合同额、模块激活费、跨档补差、接口年包，决定三年 TCO。
3. **把「强制分布规则」写成可验收条款**（比例、弹性区间、边界、小团队豁免、白名单是否占名额、联合体口径、二次分布、锁定后解锁是否强制审批与原因、规则变更后历史周期能否按当时规则回放）。
4. **面谈覆盖率要做成系统卡点**——这是所有落地案例里 ROI 最高的一项（Moka 卡点 + Workable 的"面谈作为受控事件"是两种可抄的实现）。

**RFP 提问清单（可直接复制）**：
- ① 支持哪些考核模式并行？KPI/OKR/PBC/BSC/双轨制/项目制/360/邀请反馈能否在同一租户不同部门并行？给现场 Demo。
- ② 校准会能否在系统内完成：会前分布预演、会中多人并发调整与锁定/解锁、会后决议留痕？**调整必须填原因并可上传证据吗？**
- ③ 强制分布支持哪些口径组合（序列/职级/区域/法人/项目组）？支持弹性区间吗？白名单是否占名额？支持联合体口径与二次分布吗？
- ④ 绩效结果与薪酬、调薪矩阵、晋升、PIP 的联动是「自动触发」还是「生成建议」？接口契约是什么？
- ⑤ 开放 API 的绩效相关接口有哪些（结果查询/回写/活动状态 Webhook）？有沙盒与接口文档吗？
- ⑥ 历史数据能否**全量导出**？导出格式与字段映射谁负责？
- ⑦ 与现有考勤/薪酬/ERP/钉钉企微飞书的接口开发怎么收费、周期多长？
- ⑧ 是否支持本地化/私有化？信创清单具体到哪些 CPU/OS/数据库型号？有无等保三级？
- ⑨ 是否有海外实体可用方案（语言/时区/币种/数据出境）？
- ⑩ 报价拆成「许可 / 实施 / 开发 / 运维」四段，列出假设（口径数、接口数、报表数）；员工数分档规则？跨档按剩余月份还是新档全年？离职员工多久不占人头？
- ⑪ 续费涨幅上限？第二年加模块的价格？
- ⑫ **验收标准请给 ≥10 个可测试场景**，而不是「实现强制分布功能」。
- ⑬ AI 的数据边界：哪些员工数据会进模型、是否用于训练、谁能看 AI 输出、能否关闭、需要谁审批？

## 10. 自建方案参考架构（针对本仓库）

本仓库已有可直接复用的底座：`plugins/` 50+ 个插件、`packages/` 领域包拆分、`@veren/orm` 数据源、`@veren/auth-core` 身份、DSH 的 `apps`/`pageRegistry`/`taskCenter` 服务、slots 客户端渲染、`mail-*` 通知通道、`cms-bridge` 云端通道。**当前 `plugins/` 下没有任何 HR 相关包，属全新方向。**

**最贴近的架构模板是 `plugins/forum`**——它正是「一个根插件组装 N 个领域包、每个能力只由一个包拥有」的样板：

```
packages/hr-domain/        # 实体、ID（brand）、状态机、结构化错误（assertNever 收尾）
packages/hr-cycle/         # 考核周期：模板、阶段状态机、审批与催办
packages/hr-goal/          # OKR/KPI/指标库、权重、达成度、组织↔个人映射
packages/hr-review/        # 自评/主管评/360 多评人、评语、证据挂载、申诉
packages/hr-calibration/   # 强制分布规则、分布计算、小团队豁免、校准矩阵
packages/hr-one-on-one/    # 1:1 记录、check-in、面谈卡点
packages/hr-comp/          # 绩效→调薪/奖金映射（只算不存钱）
packages/hr-analytics/     # 分布分析、tendency/偏见检测、看板
plugins/hr/                # 根插件：装配上述包，注册 services，engines.dsh
plugins/hr-ui/             # 客户端：React + tsx + css module + slots（页面走 pageRegistry）
```

**数据模型要点**（直接对应第 8 节的痛点）：
- `rating` 必须**挂证据引用**（`evidence_refs`：目标达成记录、业务系统数据、协作记录），AI 生成评语只能引用这些 ref——把「AI 写得像人」变成「AI 有据可依」。
- `distribution_rule` 必须把**小团队豁免、弹性区间、白名单、联合体口径、二次分布**建模为一等公民字段（`exempt_when: headcount < N`、`band: {lo, hi}`、`whitelist`、`pool: 'department' | 'company'`），别指望运行时特判。
- `calibration_session` 必须支持**会中多人并发调整 + 锁定/解锁 + 调整原因与证据 + 规则版本快照**——这是「校准会能不能在系统里开」的分水岭，也是国内品类最大的缺口。
- `interview_record` 是**流程前置条件**而非备注字段：员工可见结果的条件 = `interview_record.completed_at != null`；且只要求 3 个核心字段（亮点/待改进/下季度目标），避免必填过多导致管理者不填。
- `appeal` 独立实体并带 SLA，申诉率是落地健康度的核心指标；低绩效联动走 **PIP 流程而非自动淘汰**，并记录告知时间、改进目标、辅导记录、复评结果、审批链路。
- 校准分析要能按**部门 / 职级 / 序列 / 司龄**四个维度出分布（北森与吉因加都验证过的四维），并做趋中检测。

**复用现有基建**：身份与组织用 `@veren/auth-core`；数据用 `@veren/orm`（与 auth-core 同一 DataSource）；催办用 `taskCenter`；通知走 `mail_*` 工作流（绩效周期开始/截止前 2 天催办、面谈卡点提醒、结果公示）；页面用 `pageRegistry` + `apps`；云端同步用 `cms-bridge`。

**不推荐自建的部分**：薪酬金额计算（涉及个税/社保多地规则）、多国合规、多层级集团报表引擎——这些买或复用成熟件。

## 11. 结论与建议

- **如果目标是「用起来」**：50 人以下别买专业工具（用钉钉/飞书+多维表格或简道云）；50–500 看 Lattice $13 / Peoplebox $8 / PerformYard $5–15 / 国内 Moka、薪人薪事；500 以上再看 Culture Amp、Betterworks、北森。
- **如果目标是「对标自建」**：对标对象不是绩效工具，是四件可独立拆解的能力——**飞书多维表格的数据模型 + Moka 的卡点式面谈 / Workable 的面谈受控事件 + 北森的 AI 证据链 + 红海云的校准留痕方法论**。
- **如果目标是「在这个仓库里做」**：第 10 节的架构可直接开工——先做 `hr-domain` + `hr-goal` + `hr-review` 打通最小闭环，再上校准与分析。
- **如果目标是「用开源」**：**Odoo CE + OCA `hr_appraisal_oca`（AGPL-3.0）**是目前唯一真正可自托管的绩效实现；Operately（Apache-2.0）可补 OKR/check-in；Frappe HR 的绩效只有 6 项、最终分 = avg(目标, 反馈, 自评)。三者**都缺校准与 360**——而校准恰是这个品类最难、最贵的部分（定制成本量级 3 万–300 万）。
- **如果目标是「采购」**：记住一句话——**中国市场没有「最好用的绩效系统」，只有「你愿意为之做多少制度治理」的匹配问题**。AI 在绩效上的真实进度是「帮你写面谈纪要」，不是「帮你做校准判断」；任何声称后者已落地的产品，本次调研未找到可验证证据。

## 12. 来源清单

**国际厂商**： [Lattice 定价](https://lattice.com/pricing) ｜ [15Five 定价](https://www.15five.com/pricing) ｜ [Culture Amp 定价](https://www.cultureamp.com/pricing) ｜ [Betterworks 方案](https://www.betterworks.com/plans) ｜ [HiBob 定价](https://www.hibob.com/pricing-plans/) ｜ [BambooHR 定价镜像](https://main--bamboohr-website--bamboohr.aem.live/pricing/) ｜ [Workday 产品](https://www.workday.com/en-ae/products/talent-management/talent-optimization.html) ｜ [SAP SF 定价](https://www.sap.com/mena/products/hcm/performance-goals/pricing.html) ｜ [Cornerstone 套餐](https://www.cornerstoneondemand.com/platform/portfolio-packages/) ｜ [Zoho People 定价](https://www.zoho.com/people/zohopeople-pricing.html) ｜ [Workable 定价](https://www.workable.com/pricing) ｜ [Peoplebox 定价](https://toolradar.com/tools/peoplebox/pricing) ｜ [Leapsome 定价核查](https://www.noon.ai/blog/articles/427-leapsome-pricing-2026) ｜ [PerformYard 定价](https://www.performyard.com/pricing) ｜ [Small Improvements / Workleap 综述](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) ｜ [noon.ai Lattice 定价核查](https://www.noon.ai/blog/articles/408-lattice-pricing-2026) ｜ [noon.ai 15Five 定价核查](https://www.noon.ai/blog/articles/426-15five-pricing-2026) ｜ [noon.ai Culture Amp 定价核查](https://www.noon.ai/blog/articles/424-culture-amp-pricing-2026) ｜ [noon.ai HiBob 定价核查](https://www.noon.ai/blog/articles/311-hibob-pricing-2026) ｜ [noon.ai Zoho People 定价核查](https://www.noon.ai/blog/articles/437-zoho-people-pricing-2026) ｜ [pin.com SAP SF 定价](https://www.pin.com/blog/sap-successfactors-pricing/) ｜ [shouldiuse.io 独立评测](https://shouldiuse.io/r/lattice) ｜ [Rework 2026 绩效软件综述](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) ｜ [Peoplebox 2026 工具盘点](https://www.peoplebox.ai/blog/top-performance-management-tools/) ｜ [ISG 2026 绩效套件买家指南](https://research.isg-one.com/buyers-guide/business-technologies/employees-and-hcm/performance-management-suites/2026) ｜ [Worknice 2026 澳洲指南](https://www.worknice.com/blog/australias-favourite-performance-review-software-pros-cons-and-reviews-2026/)

**国内厂商**： [36 氪企服点评 HR 一体化榜](https://www.36dianping.com/rank/3-144) ｜ [Moka People 点评页](https://www.36dianping.com/vs/nn2o.html) ｜ [薪人薪事公开价](https://www.36dianping.com/space/4876500124) ｜ [北森 AI 绩效助手](https://www.beisen.com/res/2550.html) ｜ [北森信创方案 2026-06-15](https://www.beisen.com/res/2683.html) ｜ [北森 Mavens 深度评测 2026-07-15](https://www.beisen.com/res/2842.html) ｜ [Moka AI 绩效面谈案例 2026-10-16](https://mokahr.com/blog/48554.html) ｜ [Moka KPI 配置实操 2026-10-15](https://mokahr.com/blog/48418.html) ｜ [Moka Open API 文档](https://people.mokahr.com/docs/view/v1.html) ｜ [飞书绩效产品页](https://www.feishu.cn/product/performance) ｜ [飞书绩效白皮书摘要](https://www.sgpjbg.com/labelsyh/jixiaoguanlichanyelianbaokuonaxie/1/7714455.html) ｜ [飞书 performance-v1 API](https://open.larkenterprise.com/document/server-docs/performance-v1/query) ｜ [盖雅官网](https://www.gaiaworks.cn/) ｜ [盖雅信创版](https://www.gaiaworks.cn/solutions/xc) ｜ [盖雅 SAP 资质](https://www.gaiaworks.cn/SAP.html) ｜ [i人事](http://ihr.talentspotgroup.com/) ｜ [薪人薪事绩效页](https://www.xinrenxinshi.com/feature/performance) ｜ [用友国产化替代避坑指南 2025-11-17](https://yonyou.com/subject/yy-rl-dhr/news/4286) ｜ [金蝶 HR 云](https://www.kingdee.com/sem/hr) ｜ [红海云 eHR](https://www.hr-soft.cn/) ｜ [红海云强制分布方法论 2026-03-09](https://www.hr-soft.cn/info/2026030939120.html) ｜ [泛微产品矩阵](https://www.weaver.com.cn/en/subpage/products) ｜ [Zoho People 中国定价](https://www.zoho.com.cn/people/zohopeople-pricing.html) ｜ [开沿科技 HR SaaS 5 年 TCO 2026-07-05](https://www.kaiyan.net/blog/hr-saas-3-way-beisen-xinrenxinshi-2haorenshibu-5y-tco/) ｜ [绩效宝价格明细 2026-09-14](https://www.jixiaobao.com/knowledge/article/253.html) ｜ [方云智能 AI 研发绩效 36 氪 2022-04-13](https://www.sohu.com/a/537478456_114778) ｜ [Moka 股权 innoHere](https://www.innohere.com/ir/111446/frame.html)

**开源实测**： [operately/operately](https://github.com/operately/operately) ｜ [Operately LICENSE 原文](https://raw.githubusercontent.com/operately/operately/main/LICENSE) ｜ [Operately 1.10.0 release](https://github.com/operately/operately/releases/tag/1.10.0) ｜ [OCA hr_appraisal_oca](https://github.com/OCA/hr/tree/18.0/hr_appraisal_oca) ｜ [hr_appraisal_oca manifest 原文](https://raw.githubusercontent.com/OCA/hr/18.0/hr_appraisal_oca/__manifest__.py) ｜ [get-thriving/thrive](https://github.com/get-thriving/thrive) ｜ [easysoft/zentaopms](https://github.com/easysoft/zentaopms) ｜ [禅道效能管理页](https://www.zentao.net/performance-management.html) ｜ [禅道各版本功能差异](https://www.zentao.net/book/zentaopms/961.html?fullScreen=zentao) ｜ [thijsdezoete/blik](https://github.com/thijsdezoete/blik) ｜ [oslokommune/okr-tracker](https://github.com/oslokommune/okr-tracker) ｜ [CybroOdoo/OpenHRMS](https://github.com/CybroOdoo/OpenHRMS) ｜ [frappe/hrms](https://github.com/frappe/hrms) ｜ [frappe HR 绩效文档](https://docs.frappe.io/hr/introduction) ｜ [orangehrm/orangehrm](https://github.com/orangehrm/orangehrm) ｜ [odoo/odoo](https://github.com/odoo/odoo) ｜ [EmpCloud/emp-performance](https://github.com/EmpCloud/emp-performance) ｜ [Perdoo 定价（商业 SaaS）](https://www.perdoo.com/pricing)

**自建积木许可证核对**： [n8n LICENSE](https://raw.githubusercontent.com/n8n-io/n8n/HEAD/LICENSE.md) ｜ [Dify LICENSE](https://raw.githubusercontent.com/langgenius/dify/HEAD/LICENSE) ｜ [Metabase LICENSE](https://raw.githubusercontent.com/metabase/metabase/HEAD/LICENSE.txt) ｜ [Airbyte](https://github.com/airbytehq/airbyte) ｜ [LimeSurvey](https://github.com/LimeSurvey/LimeSurvey) ｜ [Redmine](https://github.com/redmine/redmine) ｜ [DataEase](https://github.com/dataease/dataease)
