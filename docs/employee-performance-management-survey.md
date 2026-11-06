# Employee Performance Management Systems — Survey

> Surveyed: 2026-11-06 ｜ Evidence base: vendor product and pricing pages read verbatim, official API docs and white papers, G2/Capterra and 36Kr review aggregates, GitHub API metadata fetched live.
> Chinese edition: [employee-performance-management-survey.cn.md](./employee-performance-management-survey.cn.md)
> Raw research notes: [international pricing notes](../.dsh-research/perf-mgmt-notes.md) | [full international vendor report](../.dsh-research/performance-management-comparison.md) | [open-source verification notes](../.dsh-research/open-source-performance-notes.md)

## 1. Scope and method

**Scope**: every usable employee performance management system, in three buckets — ① commercial SaaS (international + China) ② low-code / zero-code self-build paths ③ open-source and self-hostable options. It also covers a reference architecture for building one on this repository's stack.

**Method**:
- Commercial products: product and pricing pages read verbatim (never from memory) → public review aggregates → vendor case studies and white papers (labelled as vendor-stated).
- Open source: GitHub REST API for `stargazers_count`, `license.spdx_id`, `pushed_at`, `topics` (read 2026-11-06) — no second-hand lists.
- Chinese on-premise / "Xinchuang" (domestic-stack) support: vendor site text only; media write-ups are not treated as evidence.

**Evidence grades** used throughout:

| Mark | Meaning |
|---|---|
| ✅ | Multi-source verified (two or more independent sources agree) |
| ⚠️ | Single source, not independently verified (date given) |
| 🏷️ | Vendor-stated claim (marketing copy or white paper, no third-party audit) |
| ❓ | Not evidenced (≠ the product lacks it — verify separately) |

**Ground rule**: this survey does **not** rank vendors. Review scores are *user opinion* and say nothing about fit for your organisation. Vendor-authored "top-N" guides are used only for their **raw data** (G2/Capterra scores and sample sizes), never for their **ordering conclusions**.

**Known evidence limits** (know these first):
- **g2.com, capterra.com, trustradius.com, gartner.com/reviews and bamboohr.com all returned Cloudflare/WAF errors** → their content is only reported via aggregators that cite those pages explicitly, never as if read directly; BambooHR pricing was read from its aem.live mirror.
- Zhihu / Xiaohongshu / Baidu Baike bodies return 403 (anti-scraping) → Chinese sentiment uses 36Kr enterprise reviews (real user reviews, quantifiable) plus vendor self-disclosure plus service-provider retrospectives (all flagged, since those authors sell selection services).
- Feishu, DingTalk, Moka and Zoho product/price pages render via JavaScript → features for those are cross-checked against official help docs, official API docs and official white papers; price tables need a human to open them.

## 2. One-line conclusion

There is no "best product" in performance management — only three shapes: ① **specialist tools** (cheap, light, deep; best fit 50–2,000 people), ② **a module inside a full HR suite** (expensive, heavy, but data is natively unified), ③ **low-code / open source you assemble yourself** (cheapest, and you own the workflow complexity). A mature standalone open-source performance system **does not exist** — the only open path is a module inside an open-source HR suite.

**In the Chinese market the real dividing line is not how many features a product has, but whether the calibration meeting can actually be held inside the system.**

## 3. Landscape

```
Performance management systems
├─ Commercial SaaS
│  ├─ International · specialists (per seat)
│  │   Lattice | 15Five | Culture Amp | Leapsome | PerformYard | Peoplebox
│  │   Betterworks | Confirm | Small Improvements | Workleap
│  ├─ International · HR suites with a performance module (full suite, per employee)
│  │   HiBob | BambooHR | Workday | SAP SuccessFactors | Cornerstone | Zoho People
│  ├─ International · ATS-first bundles (performance is an add-on)
│  │   Workable
│  ├─ China · white-collar integrated HCM (almost all "contact sales"; SOE buyers need Xinchuang)
│  │   Beisen iTalentX | Moka People | Yonyou YonBIP | Kingdee s-HR | Xinxin Xinshi | i人事 | Feishu | DingTalk
│  └─ China · blue-collar / frontline workforce management (WFM — NOT the same category)
│      GaiaWorks (盖雅) | i人事 (scheduling / piece-rate)
├─ Low-code / zero-code self-build (the realistic path under 100 people)
│   Jiandaoyun | DingTalk Yida | Tiantian | Mingdao | Feishu Base
├─ Retired / acquired — do not shortlist
│   Microsoft Viva Goals (retired 2025-12-31) | WorkBoard (acquired by Quantive 2025-05-28)
└─ Open source (★ fetched 2026-11-06)
    Operately ★617 Apache-2.0 (OKR + check-ins, self-hostable, but no reviews/calibration)
    Odoo CE + OCA hr_appraisal_oca (AGPL-3.0 — a genuinely self-hostable appraisal module)
    frappe/hrms ★9023 GPL-3.0 (performance section is 6 items; final score = avg(goal, feedback, self))
    zentaopms ★1717 (ZenTao: "performance management" here means R&D efficiency metrics, NOT employee appraisal — excluded)
    orangehrm/orangehrm ★1160 GPL-3.0 (performance in the advanced tier)
    OpenHRMS ★169 AGPL-3.0 | the only dedicated open-source 360 is blik (★13, v0.1.0 prototype)
    standalone performance/OKR hobby repos → essentially 0★
```

## 4. International vendors

### 4.1 Published pricing (each read in October 2026)

| Product | Model | Published price | Billing | Source |
|---|---|---|---|---|
| **Lattice** | Modular PMPM | Foundations **$13** (performance + goals/OKRs), Performance $10, Goals & OKRs $8, Engagement $4; add-ons Compensation +$6, Grow +$4; Enterprise quote; **$4,000 minimum annual agreement** | Annual | [noon.ai check, 2026-10-19](https://www.noon.ai/blog/articles/408-lattice-pricing-2026) ⚠️ |
| **15Five** | Tiered PMPM | Engage **$4**, Perform **$11**, Total Platform **$16**; add-ons Compensation $9 (with salary benchmarking $11), Kona Notetaker $2/employee, Kona Coach $19/manager, content $49/manager, Coaching $399/credit | Annual (page says "Updated February 2026") | [noon.ai check, 2026-10-21](https://www.noon.ai/blog/articles/426-15five-pricing-2026) ⚠️ |
| **Culture Amp** | Quote | **"Request a quote"** for everything; FAQ: price depends on employee count, product and service tier; all annual | Annual | [Official](https://www.cultureamp.com/platform/plans-and-pricing) ✅ |
| **Betterworks** | Modular PMPM | Performance **$8**, Performance + Talent Intelligence **$9**, Enterprise custom; **implementation fee not published**; no free trial | Annual | [PeopleOpsClub, 2026-09-25](https://peopleopsclub.com/software/betterworks/pricing) ⚠️ ｜ [Official nav](https://www.betterworks.com/plans) |
| **HiBob** | Quote, modular | **No published price**; quote form bands headcount 1-49 / 50-199 / 200-999 / 1000+, "generally calculated on a per-employee basis" | Quote | [Official](https://www.hibob.com/pricing-plans/) ✅ ｜ [noon.ai 2026-09-22](https://www.noon.ai/blog/articles/311-hibob-pricing-2026) ⚠️ |
| **BambooHR** | Per-employee PMPM | Core **$10.25**, Pro **$17.50**, Elite **$25** (cards show $10/$17/$25); ≤25 employees flat $250/$425/$650 per month; automatic volume discounts; 15% nonprofit | Monthly/annual | [Official mirror](https://main--bamboohr-website--bamboohr.aem.live/pricing/) ⚠️ (vendor site WAF-blocked) |
| **Workday** | Quote PEPM | **No public price list**; AI Flex Credits metered separately | Quote | [shouldiuse.io 2026-10-03](https://shouldiuse.io/r/workday) ⚠️ |
| **SAP SuccessFactors** | Modular PMPM | **Performance & Goals $3.72**/user/mo, Compensation $1.96, Employee Central $6.30, SmartRecruiters $4.66, Winston AI agent $500/mo per 100 hires; Learning + EC Payroll quoted | 1–3 yr, auto-renew | [pin.com 2026-10-05](https://www.pin.com/blog/sap-successfactors-pricing/) ⚠️ ｜ [SAP official](https://www.sap.com/mena/products/hcm/performance-goals/pricing.html) |
| **Cornerstone** | Quote, packaged | **All "Talk to Sales"**: Learn+ / Elevate+ (adds performance management) / Intelligence+ / HCM+ | Quote | [Official](https://www.cornerstoneondemand.com/platform/portfolio-packages/) ✅ |
| **Zoho People (international)** | Tiered PMPM | Essential HR $3, Workforce $5, Talent $5, Enterprise $8 (annual); $4/$6/$6/$10 monthly; free edition; 500+ users quoted | Monthly/annual | [noon.ai 2026-10-26](https://www.noon.ai/blog/articles/437-zoho-people-pricing-2026) ⚠️ ｜ [Official](https://www.zoho.com/people/zohopeople-pricing.html) |
| **Workable** | Flat band by company size | Standard $299/mo ($3,588/yr), Premier $599/mo, Enterprise $719/mo (1–20 employee band; re-banded upward); **Performance & Engagement is +$39/mo on Standard**, included in Premier/Enterprise; AI credits 3,000 free then $0.095–0.12 each | Monthly/annual (-20%) | [Official](https://www.workable.com/pricing) ✅ |
| **Peoplebox** | Modular PMPM | Performance Management **$8**/emp/mo; Nova AI Teammate $8; IDP $3, Comp $5, Engagement $2, 360 $2; no free plan | Annual | [Toolradar 2026-10-31](https://toolradar.com/tools/peoplebox/pricing) ⚠️ |
| **Leapsome** | **Mandatory platform + modules** | Agentic HRIS Foundation **$7**/emp/mo (**$0 if any Talent Suite module is bought before 31 Dec 2026**), Pro $10; Performance Reviews $7, ATS $5, OKRs $4, Engagement $4, Learning $4, Comp $3 | Annual | [noon.ai 2026-10-21](https://www.noon.ai/blog/articles/427-leapsome-pricing-2026) ⚠️ |
| **PerformYard** | Modular PMPM | **$5–15**/person/mo (Performance or Talent Development); **AI layer included in every plan**; a dedicated support specialist free for every customer | Annual | [noon.ai](https://www.noon.ai/blog/articles/288-top-10-performance-management-software) ⚠️ ｜ [Official](https://www.performyard.com/pricing) |
| **Confirm** | Flat PMPM | **From $8**/person/month, full AI-agents platform | — | [Business Wire 2026-03-23](https://www.01net.it/confirm-launches-ai-agents-platform-for-performance-management-at-transform-2026/) ⚠️ (press release) |
| **Small Improvements** | PMPM | $3 / $6 / $9 (minimum 20 users; Elevate minimum 30); 30-day trial; no compensation module | Annual | [Rework 2026-08-21](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) ⚠️ |
| **Workleap** (ex-Officevibe) | Flat annual | Standard from $4,999/yr, Pro from $11,999/yr, Enterprise custom above 250 employees; **no free plan or trial** | Annual | [PeopleOpsClub](https://peopleopsclub.com/software/officevibe/pricing) ⚠️ |

**What buyers actually pay (Vendr transaction data — not vendor list prices)** ⚠️:

| Product | Buyer median / year | Deals |
|---|---|---|
| Betterworks | $56,400 | — |
| HiBob | $46,532 | 94 |
| Lattice | $30,240 | 641 |
| 15Five | $25,650 | — |
| Culture Amp | $23,400 | 517 |
| Leapsome | $21,517 | — |
| Workleap | $11,900 | — |

**Add-ons and packaging detail (verified, October 2026)**:

- **Zoho People** (international): add-ons are public — Zoho Recruit Enterprise $60/recruiter/mo or $600/yr; **Premium support $114/mo or $1,128/yr, or 20% of licence, whichever is higher**; Enterprise support (minimum 500 users) is 25% of licence; Jumpstart onboarding $1,000 (25 hours) up to $4,000 (80 hours); API pack $375/mo; data backup $5/mo; storage 250 MB → 5 GB per 100 users; API calls 5,000 → 25,000/day. **Licences count active users only**; **no plan card includes payroll**; 50 people on Enterprise = $4,800/yr.
- **SAP SuccessFactors**: bundle estimates Professional ≈$18, Performance & Goals ≈$28, Full HCM ≈$38 PEPM; nine volume bands (1–2,000 up to 100,000+). Hidden costs also include middleware at 10–20% of implementation, training $15K–$75K, and retroactive headcount true-ups.
- **Leapsome**: the FAQ states outright that **you must buy the platform to use a single module**; 14-day trial; no setup fee; implementation usually 1–4 weeks; **the same bundle (performance + goals + engagement) is $15/emp/mo during the offer and $22 with Foundation at list** — after 2026-12-31 it becomes the most expensive bundle in the category.
- **HiBob**: third-party estimates of **$5–25 PEPM** depending on which modules are counted; implementation $3K–$10K small, $8K–$20K mid-size; vendor claims 5,000+ companies and 1,230,200 people.
- **Betterworks**: Vendr data shows 3–5% annual escalators, auto-renewal with 30–90 days' notice, and 15–30% lower pricing on 2–3 year terms; PeopleOpsClub recommends **piloting with 100–300 users across one OKR cycle** before a full rollout.
- **Peoplebox**: vendor claims 600+ companies (including KPMG, Lightspeed, Razorpay); OKRs **update themselves from Jira / Salesforce / HRIS**; 360° supports anonymous or transparent modes.
- **PerformYard**: the $5–15 range is a 3× spread, so **TCO is unknown until you get a quote**; free implementation plus a free dedicated support specialist is unusual in this category.

### 4.2 Three pricing traps (international edition)

1. **Minimum contract values hide the small-team cost**: Lattice's $4,000 annual floor equals $11.10/seat/mo at 30 people — and Rework advises **not choosing Lattice below roughly 35–40 seats**. Workleap's $4,999 floor works out to about $13.89/person/mo at 30 people.
2. **Module stacking is the real unit price**: a G2-sourced complaint about Lattice says the full suite "often runs $18–25/person/month" against a $10 entry point; a Capterra CFO reviewer on Leapsome says per-module pricing "becomes expensive quickly at 40+ employees"; Peoplebox is flagged for "potential for many add-ons to increase cost". **Always ask what the exact bundle costs per year — never what one module costs.**
3. **Implementation often isn't in the quote**: Betterworks charges a separate implementation fee (Vendr: five figures at enterprise scale); SAP implementation $100K–500K+, migration $25K–200K, Preferred Care ≈22% of licence; Workday leans on partners for delivery. **SAP, 1,000 people, full suite, year one ≈ $400K–$1M+.**
4. **Most of the real implementation cost sits on your side**: Rework's judgement is that "implementation cost is mostly internal — process design and manager training dwarf the subscription". In other words, **changing systems cannot fix an undefined process**; write down the assessment rules before you shortlist anything. ⚠️

### 4.3 Public scores and independent reviews

> G2 / Capterra / TrustRadius / Gartner were all WAF-blocked; the scores below come only via aggregators that explicitly cite those pages ⚠️.

| Product | Score | Sample | Other dimensions (shouldiuse.io, 2026-09/10) |
|---|---|---|---|
| **PerformYard** | G2 4.8 / Capterra 4.8 / TrustRadius 4.5 | 1000+ / 150+ / 50+ | vendor-displayed ⚠️ |
| **HiBob** | G2 4.5/5 | **2,636** | ease 5/5, depth 4/5, security 4/5; Trustpilot 4.2/5 (153) — clearly below G2 |
| **BambooHR** | 4.5/5 | ~4,900 G2 | praised for minimal-training UI and time off; criticised for limited capability at scale, **weak customisation (especially in performance reviews)**, thin advanced reporting |
| **15Five** | 4.6/5 | 1,927 G2 | value 3/5, ease 4/5, depth 4/5, security 4/5; costly for SMBs, no free tier, not a full HR suite, annual-only, six add-ons billed separately, implementation charged separately |
| **Lattice** | 4.7/5 | large | value 2/5, ease 4/5, depth 4/5, security 4/5; "flagged as expensive", **documented billing complaints**; 1:1 and review anonymity questioned on Reddit; no self-hosting |
| **Culture Amp** | ≈4.5/5 | 1,300+ | value 2/5, ease 4/5, **depth 5/5**, support 3/5, security 5/5; no public pricing, steep for small teams, "users report painful performance-review cycles", survey anonymity questioned |
| **Workday** | — | 3,366 G2 | value 2/5, ease 3/5, **depth 5/5**, support 2/5, security 3/5; quote-only PEPM, consultant-heavy slow implementation, *Business Insider* "Everyone hates Workday" (2024-05), overkill below ~200 employees, **August 2025 breach via third-party Salesforce social engineering**, Flex Credits meter AI usage |
| **Leapsome** | 4.9/5 | — | vendor site publishes conflicting entry prices; **Customer Success needs a minimum US$6,000 annual contract** |

**⚠️ Stale-price warnings**: a 2026 tracker still shows BambooHR Core $5.25 / Pro $8.75 with ATS billed separately, contradicting the current official page ($10.25/$17.50/$25, ATS inside Core) — **trust the live vendor page**. Betterworks' $1/$2 promo **ended 2026-08-31**. Zoho's free-tier headcount **disagrees across Zoho's own pages** (body text says "up to 53 users", comparison tables say 5 and 3) — confirm with the vendor.

### 4.4 Vendor-by-vendor

| Product | Position | Strongest point | Weakest point |
|---|---|---|---|
| **Lattice** | Specialist | Structured cycles, Talent Review, **PIPs**, succession, 1:1s, feedback, engagement, goals/OKRs, compensation link; **AI Agent free to all customers since 2026-07**; MCP shipped | Low value score (2/5), billing complaints, module stacking pushes the real price up, $4,000 floor ⚠️ |
| **15Five** | Specialist | Weekly check-ins, AMAYA insights dashboard, AI-assisted reviews, 360, talent matrix, career paths; ADP + UKG integrations; 3,000+ customers / 250k employees | Perform at $11 is **more expensive per seat than Lattice Performance at $10**; costly for SMBs, annual-only, many paid add-ons ⚠️ |
| **Culture Amp** | Engagement + performance | Engagement surveys are the category benchmark; People Science consulting; **AI Coach in every plan**; Slack + Teams integrations; service tiers by size (<200 / 200–999 / 1000+) | Performance depth trails dedicated review tools; steep for small teams; review-cycle experience criticised ⚠️ |
| **Leapsome** | OKR-led | Strong goal cascading, **a published modular price list**, high G2 support scores | **Mandatory platform fee** ($7/emp/mo, and the promo expires 2026-12-31), most expensive once modules stack, $6,000/yr minimum for Customer Success ⚠️ |
| **PerformYard** | Performance + talent development | **AI layer in every plan**, native integrations (ADP/BambooHR/Workday/Slack…), **free dedicated support specialist**, high scores (G2 4.8 / 1000+) | Small, low international profile ⚠️ |
| **Peoplebox** | OKR-first | Reviews + goals + calibration + comp, 1:1s, org chart, check-ins, engagement + 360 in one place, Slack-native, Nova AI | Add-on stacking risk; 360 price sources conflict ($2 vs $8) ⚠️ |
| **Betterworks** | Mid-to-large | Goal cascade, **calibration**, conversational intelligence, succession, skills intelligence, talent profiles, MCP; broad integrations (Workday/ADP/BambooHR/UKG/SAP SF) | Built for 500+, separately quoted implementation fee, corporate UI, promo ended ⚠️ |
| **Confirm** | AI-native | AI HRBP, AI onboarding journeys, AI manager coaching, AI service desk inside Slack/Teams; SOC 2 Type II, **no model training on employee data** | Launched 2026, **no independent reviews yet** ⚠️ |
| **Small Improvements / Workleap** | Lightweight | Cheap ($3–9), fast to start | 20-user minimum; Workleap has no free plan |
| **HiBob** | HR suite with performance | Performance included in the HRIS on one data model, ease 5/5, 2,636 G2 reviews | No public price; **price increases reported by analysts**; performance depth trails specialists ⚠️ |
| **BambooHR** | HR suite | **Core** (employee records, eNPS with AI categorisation, Compliance Intelligence, On-Demand Pay) → **Pro adds Performance Management** (360º review cycles, 1:1 scheduling/notes/agendas, goal tracking, instant performance reporting) → **Elite adds Compensation Management** (comp planning with budgets, Mercer benchmarking, Levels & Bands); 150+ integration partners (the performance page highlights 15Five, Culture Amp, Gifted) | **Performance is in Pro, not Core**; payroll/benefits/time & attendance are paid add-ons; weak customisation at scale ⚠️ |
| **Workday** | Enterprise HCM | Depth 5/5, native suite, Deloitte/PwC ecosystem | Quote-only, consultant-dependent, overkill below 200 employees, **2025-08 supply-chain security incident**, AI Flex Credits billed separately ⚠️ |
| **SAP SuccessFactors** | Enterprise HCM | **The cheapest enterprise-grade per-seat option (Performance & Goals $3.72)**; AI-generated cascading goals, skills inference, 360 + AI sentiment analysis, **calibration**, AI coaching in Joule or Teams | Implementation $100K–500K+, migration $25K–200K, Preferred Care ≈22%, 1–3 year auto-renew; 1,000-person full suite ≈ $400K–$1M+ year one ⚠️ |
| **Cornerstone** | Enterprise HCM | Elevate+ adds performance, HCM+ adds comp/succession/mobility, Workforce AI readiness agents | Entirely quote-only ⚠️ |
| **Zoho People** | SMB suite | Complete performance block (goals, KRAs, skill sets, competencies, 360, appraisals, self-appraisals, multi-rater, OKR tracking + cascading, check-ins, reports) **but PREMIUM tier and above only**; Zia AI on every plan; 16 languages | **Performance is not in the lower tiers**; free-tier headcount contradicts itself on Zoho's own site ⚠️ |
| **Workable** | ATS-first | Turns the performance conversation into a **controlled event inside the review cycle** (mandatory/optional, blocks signing, deadline, Calendar/Teams/Zoom sync, separate manager and employee notes visible to HR); MCP server | Fundamentally a recruiting product; performance is a +$39/mo add-on ⚠️ |

**Other verified products, covered briefly** (for quick elimination rather than deep comparison):

| Product | Status / takeaway |
|---|---|
| **Engagedly** | Quote-based; described as "breadth per dollar for the mid-market" — reviews, goals, feedback, recognition and learning in one, but per-module depth trails Lattice/Culture Amp ⚠️ |
| **Trakstar Perform** (Mitratech, acquired ex-Circa 2023-04) | Quote-only; UI "a generation behind"; **buy it for suite consolidation, not delight** ⚠️ |
| **Primalogik** | **Stopped publishing per-user rates**; Performance bundle has a 25-user minimum; monthly billing with two months off annually; strong in 360 feedback and opinion surveys, not OKRs ⚠️ |
| **Workleap** (ex-Officevibe) | The free plan and per-user pricing are **both gone**, replaced by a $4,999/yr floor ⚠️ |
| **WorkBoard** | Acquired by Quantive 2025-05-28; quote-only; a strategy-execution tool that **will not run your review cycle** ⚠️ |

### 4.5 Category-level observations

- **Three levels of AI**: ① writing assistance (review drafts, minutes) ② advisor (AI Coach / AI Agent proactively suggests and challenges) ③ structural substitution (AI onboarding, AI service desk). **No vendor publicly claims it can replace human judgement in a calibration meeting.**
- **MCP is becoming the new integration layer**: 15Five MCP, Lattice MCP, Betterworks MCP and Workable's MCP server are all live — the direction is letting AI assistants read performance data and run workflows.
- **A product design worth copying**: Workable makes the review conversation a **controlled event** (can block signing, has a deadline, manager and employee leave separate records, HR can see them) — far more reliable than "remind managers to talk", and the same idea as Moka's interview gate.
- **The category is being absorbed into HCM**: the Sapient Insights 2024–2025 HR systems survey finds performance management among the most-replaced HR applications. ⚠️
- **⚠️ Retired or acquired — do not shortlist**: Microsoft **Viva Goals was retired 2025-12-31**; **WorkBoard was acquired by Quantive on 2025-05-28** (quote-only, and it will not run your review cycle for you).
- **⚠️ Names that do not check out in this category**: **Performa** cannot be verified here (the Performa Recruit product that turns up is recruiting software); **Englyst** yields no HR product at all (only an unrelated Danish web-design firm). Verified substitutes: PerformYard, Small Improvements, Leapsome, Peoplebox, Confirm. **Sapling AI appears only as recruiting/outbound software in every source read and is excluded.**

## 5. Chinese vendors

### 5.1 Landscape

36Kr enterprise-review board for "integrated HR" (category board): Xinxin Xinshi 4.1 (403 reviews) > i人事 4.0 (210) > Beisen iTalent 4.0 (630) > Moka 4.0 (348) > Pinpin Cloud HCM 3.9 (27) > SAP SuccessFactors 3.8 (79) > Workio 3.8 (29) > Workday 3.7 (108) > Huirenli 3.6 (15). [Board](https://www.36dianping.com/rank/3-144) ⚠️

> ⚠️ **Read this board carefully**: the 348 reviews under Moka belong to **Moka's recruiting product** (the board entry itself describes "Moka 招聘系统"), while **Moka People on the HCM side has exactly 1 review and no composite score**. [Moka People page](https://www.36dianping.com/vs/nn2o.html) In other words, "Moka has a good reputation" currently has **no quantifiable third-party evidence** — demand a POC and reference calls.

| Vendor | Position | Differentiator |
|---|---|---|
| **Beisen iTalentX** | Integrated HCM; the default for SOE / central government | 20 invention patents + LuBan PaaS; Xinchuang add-on pack (see 5.3); deepest performance method set (KPI/OKR/PBC/BSC/dual-track/project-based/360/invited feedback/by-indicator scoring + organisational-performance forced distribution + automatic PIP); complete APIs |
| **Moka People** | Mid-to-large HCM (recruitment first, performance catching up) | Multiple modes in parallel (KPI/OKR/360/points on one platform), dynamic forced distribution (differentiated by level and team size), automatic nudging, **the most complete official performance API** (result write-back + activity-state webhooks); 2–3 month implementation |
| **Feishu performance** | Built into the collaboration suite | The most complete published method: a 58-page official white paper, "Feishu OKR + performance integration solution manual" — **decoupling goal management from performance assessment** (OKR creates value, 360 + calibration identify output, **do not score on attainment rate**) |
| **DingTalk smart performance** | Built into the collaboration suite | The vendor page itself reads "fuses OKR, KPI, points systems and other management tools"; **performance is a paid professional-tier capability** — not in the free tier |
| **Xinxin Xinshi** | Mid-market integrated suite | **The closest thing to a public price in China**: 5,180 CNY per user per year per module; six modes (KPI/PBC/OKR/360/project/points); 4.1/5 across 403 reviews (category average 2.3) |
| **i人事 (Talentspot)** | DingTalk HR Plus | Strong in complex scheduling and piece-rate (600+ shift bands, property-management proxy clocking, education lesson-fee conversion) — **not white-collar fine-grained performance**; public cloud + on-premise + dedicated cloud |
| **Yonyou YonBIP / Kingdee s-HR** | Large domestic HCM vendors | Yonyou has turned "replacing SAP/Oracle HR systems" into a full sales narrative; strong org management, mature on-premise and Xinchuang paths |
| **Honghai Cloud eHR** | OA origin; the only one publishing deep performance methodology | RedPaaS low-code + RedAPI; product line includes **cadre management and title evaluation**; SOE customer base (CASIC, Hudong Zhonghua, China Gold…) |
| **Weaver e-cology / e-office / eteams** | OA-workflow module shape | Performance is an OA workflow module; shares the database with existing OA/ERP; e-office states "provides a very rich API" |
| **GaiaWorks (盖雅)** | ⚠️ **Workforce management (WFM), not a white-collar performance SaaS** | See 5.1.1 |

#### 5.1.1 ⚠️ The most common mismatch: GaiaWorks ≠ Moka, blue-collar ≠ white-collar

- **GaiaWorks (Suzhou GaiaWorks) is a workforce-management vendor**: blue-collar / frontline / chain-store scenarios — "sunshine" performance for blue-collar staff (output and hours-linked incentives, traceable piece-rate allocation), AI bonus management (AI ICM), piece-rate payroll, sales commission, instant incentive payment; its KPI unit is *people efficiency* (hours → cost → output). **It does not do OKR/BSC/360/calibration.** Self-reported scale: 7M+ employees served, 1,800+ mid-to-large customers, **34 countries, 15 language versions**, SOC 2 Type II / ISO 9001/27001/20000, **MLPS level 3**, a workforce-management Xinchuang edition; investors include GGV, Matrix, **Tencent**, EDBI; holds the **SAP SuccessFactors distribution + services + build "three-in-one" gold partner** status, won SAP SmartRecruiters delivery certification in 2026-03, and in 2026-04 partnered with SAP on Geely's going-global HR chain. 🏷️ [GaiaWorks](https://www.gaiaworks.cn/) ｜ [Xinchuang edition](https://www.gaiaworks.cn/solutions/xc) ｜ [SAP credentials](https://www.gaiaworks.cn/SAP.html)
- **Moka People (Beijing Xiruiyasi)** is a mid-to-large HCM vendor, entirely unrelated to GaiaWorks.
- ❗**The "Baidu Moka" claim is unverified**: the complete shareholder list disclosed by innoHere contains **no Baidu**; known investors are GGV, Hillhouse, GSR Ventures, Blue Lake, Xiang He Fund, Shanghai Fengrui, with Mocha Technology (HK) now holding 100%. [innoHere](https://www.innohere.com/ir/111446/frame.html) ✅

> **Selection warning**: comparing GaiaWorks/i人事 "KPIs" against Beisen/Moka OKR+360+calibration is the most common mis-fit in this category — their KPIs are hours and output.

### 5.2 Pricing reality (the biggest information gap in China)

Almost no major Chinese HR SaaS publishes a price: Beisen, Moka, Xinxin Xinshi, i人事, Yonyou, Kingdee and Weaver all route to "book a demo / get a quote".

The few public anchors:

| Product | Public price | Source | Grade |
|---|---|---|---|
| **Feishu** (whole platform, per seat) | Commercial standard **50 CNY/person/month** (≤500 users), professional 80, flagship 120; billed annually | 36Kr review board + QUASA citing Feishu's official service page | ✅ two sources agree. **This is the whole-platform price, not a performance module price** — Feishu performance ships as a People module with the platform |
| **DingTalk** (annual enterprise plan) | Standard free; **professional from 9,800 CNY/year** (100–500 people) | same | ✅ two sources agree. **Performance management is a professional-tier capability** |
| **Xinxin Xinshi** | **5,180 CNY per user per year per module** (0–50 people / 1 year / 1 module band, minimum one-year term) | [36Kr product page](https://www.36dianping.com/space/4876500124) | ⚠️ single source; the page states pricing is provided by the vendor and final cost must be agreed with the seller |
| **Zoho People China** | Free edition for 5 employees forever; Basic/Professional/**Premium (performance lives here)**/Enterprise; 500+ users quoted by email | [zoho.com.cn/people/zohopeople-pricing.html](https://www.zoho.com.cn/people/zohopeople-pricing.html) | ✅ page exists, but **amounts are JS-loaded and came back empty** — open it and switch month/year and currency |

**Reference ranges for the rest** (third-party / vendor estimates — budget anchors, **not quotes**):
- Beisen 5-year TCO (300-person manufacturer): **250k → 220k → 300k → 350k → 400k CNY, 1.52M total**; 50k implementation in year 1; in year 3 headcount crosses 420→500 and the base subscription jumps 120k→180k (**+50%**, which the service provider calls the "first cost cliff"); from year 4 custom development rises 70k→110k ("second cost cliff"); **API development 20–50k to implement + 30–80k per year for the API annual pack**; hidden people cost (a dedicated HR digital-operations lead plus a module owner per module) **150k–250k per year, not on the SaaS invoice**. ⚠️ [Kaiyan Technology, 2026-07-05](https://www.kaiyan.net/blog/hr-saas-3-way-beisen-xinrenxinshi-2haorenshibu-5y-tco/) (**the author is a DingTalk-certified service provider with a selection-service motive; the article ends with a lead-capture CTA**)
- Beisen's own estimate (🏷 explicitly labelled "specific prices are not public; the following is an estimate based on industry experience"): full-scope 50–200 people 100k–250k/yr, 200–500 people 250k–600k/yr. [Beisen Mavens review, 2026-07-15](https://www.beisen.com/res/2842.html)
- Moka's own blog range (🏷): mainstream performance systems priced per head per year — **200–500 people ≈ 80k–150k CNY/yr** (performance + people + attendance), 500–1,000 people ≈ 150k–300k CNY/yr. [Moka 2026-10-15](https://mokahr.com/blog/48418.html)

**Five traps in the quote** (Jixiaobao, 2026-09-14 ⚠️ single-source marketing post; but it overlaps heavily with Kaiyan's service-provider retrospective → the traps themselves are effectively ✅ corroborated):
1. The **headcount basis** for per-seat pricing (active employees / active accounts / people who actually use that module) — costs rise with headcount at year end.
2. **Implementation is billed separately**, first-time configuration from a few thousand to tens of thousands.
3. **Modules are unbundled and added on**: everything is on in the demo, then bought à la carte after signing, and the total doubles.
4. **Renewal escalation is left unagreed** — a 15%–30% second-year increase is common.
5. **Data export is restricted** — if you cannot export historical review data, you are effectively held hostage.

Kaiyan adds three HR-SaaS-specific traps (✅ same-source corroboration): **module activation fees billed per switch**, **headcount crossing a band is back-billed at the new band for the remainder of the year**, and **interface development priced separately** (sales will say "sign the basic deal first, we'll talk about interfaces at go-live"). Their extreme case: contract 98k CNY, actual 233k (135k more) because performance needs the Premium tier for custom KPI weighting (+36k/yr), recruiting needs Professional to integrate BOSS/Zhaopin (+24k/yr), a headcount band true-up (+45k), and a Kingdee payroll API (+30k/yr).

### 5.3 On-premise and Xinchuang (the hard gate for SOEs)

Beisen's site (2026-06-15) states its "independent, controllable Xinchuang enhancement pack" is compatible with domestic CPUs (**Kunpeng, Phytium**), domestic OS (**Kylin, UOS**) and domestic databases (**DM, Kingbase**); it holds **MLPS level 3, ISO 27001 and SOC 2 Type II**; 20 invention patents; 6,000+ enterprises served including 70% of the Fortune China 500 (🏷 vendor-stated); and it publishes a 24-month phased rollout. 🏷️ [Beisen, original text](https://www.beisen.com/res/2683.html)

Yonyou's localisation narrative is the most informative primary material (🏷 vendor-stated, 2025-11-17): because HR systems touch **data sovereignty, local storage and cross-border compliance**, they became a priority for replacement; reference customers include China Merchants Group, China Telecom, China Minmetals, CNOOC, Sinochem, COFCO; replacement path in three dimensions — domain dimension 【easy before hard】 (HR is less complex than business systems; both Sinochem and CNOOC replaced HR first), organisation dimension 【pilot before rollout】 (China Merchants replaced Oracle on this basis), module dimension 【full replacement at once / core first then peripherals / peripherals first then core】; the most important of its seven avoidance guidelines is **"stand up a dedicated Xinchuang task force (business + IT + security + vendor)"**; benchmark figure: China Merchants migrated roughly **450,000 active and departed employees** with BIP migration tooling. Self-reported scale: three consecutive years in Gartner's Magic Quadrant for HCM cloud above 1,000 employees, serving 54 central-government level-one enterprises, 50 Fortune 500 companies, more than 9,000 industry leaders, 380,000 member enterprises and 70M+ users. [Yonyou, original text](https://yonyou.com/subject/yy-rl-dhr/news/4286)

> ⚠️ **Beisen's self-reported market position is internally inconsistent**: one page says "leader for four consecutive years (IDC data)" while its FAQ says "three consecutive years" — quote only "leading share in performance-management HRSaaS on IDC data".

The **real** SOE screening criteria, read out of these documents, have little to do with feature quality:
1. **Xinchuang compatibility certification** (non-negotiable)
2. **Data security grading** (MLPS level 3)
3. **Cadre management** (selection, appointment, assessment, title evaluation — specific to the state-sector cadre system)
4. **Multi-tier group architecture** (group → tier-2 → tier-3) plus SASAC look-through supervision
5. **Complex compensation structures** (base + performance pay + allowances + subsidies)

### 5.4 What "AI performance" actually looks like in 2026

**No vendor publicly claims it can replace human judgement and interest negotiation in a calibration meeting.** The entire verifiable market lands in five buckets: goal polishing / evaluation drafts / interview transcription and minutes / bias quantification / scheduling simulation.

**Beisen AI performance assistant** (🏷): consolidates multi-source data (goal attainment, ERP/CRM results, customer ratings, collaboration records) → drafts data-backed review text → detects and flags bias (central tendency, department skew, outlier ratings, contrast effect, similarity bias, halo effect) and suggests calibration → calibrates across four dimensions (department, job level, job family, tenure); SMART goal polishing, AI-generated performance evaluations, structured interview suggestions; explicitly states AI does not replace manager judgement. [Original text, 2026-05-07](https://www.beisen.com/res/2550.html)
The same article's "40% more fairness, 300% better review quality, 60% fewer appeals" are **marketing numbers with no third-party validation** and must not drive a decision.

**Moka's landing pattern is the most concrete** (🏷 vendor blog relaying a named customer case: Jiyinjia, a genomics company, 500+ employees). 🏷️ [Moka case, 2026-10-16](https://mokahr.com/blog/48554.html)

| Dimension | Before | After |
|---|---|---|
| Full quarterly cycle | 2–3 weeks | ~1 week |
| Performance interview coverage | <30% | 100% (enforced by a system gate) |
| Applying results | export to Excel, match by hand | auto-synced to the payroll module |
| Appeal rate | 15% | 5% |

Three mechanisms are worth copying regardless of vendor:
1. **Small-team exemption from forced distribution** — with 8 people, 10% of S is 0.8 people, arithmetically impossible. Jiyinjia ran S≤10%, A 20–30%, B 50–60%, C+D≤20%, letting teams under 8 people break the ratio under supervisor discretion.
2. **Interview completion as a workflow gate** — a supervisor cannot finish the cycle without recording the interview, and an employee cannot see their result until it is recorded.
3. **Dual tracks: organisational and individual performance** — the client ran a 120-point organisational scale alongside a five-grade individual scale with no mapping; the vendor made the mapping configurable. Moka's rules engine also supports weighted, role-based approvers such as "project manager 60% + functional manager 40% + HRBP calibration + department head final sign-off".

Moka AI product line: **Eva (recruitment) / Personnel Eva / BP Eva (talent management)**; BP Eva transcribes performance interviews live and drafts minutes and improvement suggestions (vendor claims "record-keeping burden reduced by more than 80%", 🏷 not third-party verified). Its official Open API has a dedicated performance chapter: performance result schemes / rating rules / activity queries, employee performance result query and **write-back**, goal create/update, and webhooks for performance activity state changes ✅.

**Feishu's methodology is the most worth reading** (✅ official 58-page white paper, cross-verified by two independent summaries): the core claim is **"decouple goal management from performance assessment — OKR creates value, 360-degree assessment and calibration identify output; do not score on attainment rate"**; the chain is goal management (set / align / follow up / review + AI diagnostics and alignment views) → multi-source assessment (self + 360 + manager, with 360 noise reduction and **quantified display of assessment bias**) → calibration and feedback (**progressive calibration, bottom-up**, a **calibration matrix**, overall distribution, tenure segmentation, anomaly flags) → 1:1s (4A principle: help purpose, actionable, appreciation, accept-or-decline) → **performance appeals** → linking results to incentives, training and promotion; plus a **four-quadrant adoption model** (internet = classic OKR; high-tech manufacturing = committed + visionary OKR; manufacturing/retail = core-metric OKR / north star; companies in transition = agile OKR). Reference case: Li Auto has used it since Q2 2021 (committed OKR + 360 assessment + manager synthesis into a grade). Feishu's open platform has a formal `performance-v1` API ✅.

**Standalone AI performance startups**: Fangyun Intelligence (FANGYUN, incubated by Suixingfu; AI R&D performance; 36Kr launch 2022-04-13) is the purest Chinese AI-performance startup — silently collecting code contribution, on-time task completion and workload saturation into an employee profile; close to a hundred paying customers, half of them 50–200 employees. ⚠️ **But public information stops in April 2022 with no coverage since → verify the company's survival and current product before it enters any shortlist.** [Coverage](https://www.sohu.com/a/537478456_114778)

### 5.5 Implementation cycle and why go-lives slip

- Beisen: core three modules 3–4 weeks; add compensation 4–8 weeks; **add performance 8–16 weeks** (⚠️ service-provider figure)
- Moka: standard 2–3 months (discovery and rule configuration 2–3 weeks / data migration and process testing 3–4 weeks / company-wide training and trial run 2–3 weeks)
- The root cause is not the software: **"80% of HR SaaS projects fail not because the wrong system was chosen, but because the company's own HR processes were never worked out"** (Kaiyan, same source); Beisen's own site concedes "companies whose performance system is not yet defined will keep editing while they configure" 🏷️
- The service provider's core criticism of Beisen (⚠️ motivated): **"Beisen is called expensive not because the price is high, but because the product is designed for 300+ people with a dedicated HR team pursuing fine-grained performance management"**; "for a company under 100 people, the most expensive part of Beisen is not the licence fee, it is **not being able to configure or use it** — a 50k–100k CNY recruiting module that a small HR team cannot turn into a working funnel in three months, so they go back to Excel".

## 6. The low-code / zero-code self-build path (the realistic option under 100 people)

| Tool | Capability | Fit |
|---|---|---|
| **Jiandaoyun** | Official help centre ships a full performance-management scenario solution and build tutorial; offers a **dedicated on-prem edition** | ⭐ Highest — forms, workflow, permissions and dashboards are all there; HR can build it alone |
| **DingTalk Yida** | Alibaba low-code, large template marketplace, native approval and messaging | ⭐ High — attendance data needs no sync |
| **Feishu Base** | A table is the database; automations, bots, dashboards | ⭐ High — OKR / 360 / collection flows in a day |
| **Tiantian / Mingdao** | Similar zero-code; Mingdao is finer-grained on workflow and permissions | Medium-high |

**What you can build yourself**: goals (OKR/KPI) + 360 reviews + score roll-up + distribution ratios + interview records + appeals. **What you cannot**: pulling business-system data as evidence chains, complex calibration matrices (joint-entity scope, second-pass distribution, whether whitelist entries consume a quota), compensation calculations, multi-tier group consistency, and a people-analytics warehouse.

**Cost benchmark for one feature** (service-provider estimate, ⚠️ not audited): forced-distribution customisation — pure configuration **30k–200k CNY**, low-code / rules-engine extension **150k–800k**, deep custom development **600k–3M+**. [Honghai Cloud, 2026-03-09, "如何在绩效系统中实现'强制分布'](https://www.hr-soft.cn/info/2026030939120.html). The point: **between "the vendor says it supports forced distribution" and "the forced distribution I need" there is a gap of 30k to 3M CNY.**

## 7. Open source, measured (GitHub API, 2026-11-06)

### 7.1 Projects with a real community (one excluded after verification)

| Project | Stars | Language | Licence | Last push / release | Performance coverage | What is clearly missing |
|---|---|---|---|---|---|---|
| [operately/operately](https://github.com/operately/operately) | 617 | Elixir | **Main body Apache-2.0**; the root LICENSE opens by saying files in `ee/` are subject to a separate Enterprise Edition Licence (no `ee/` content on `main` at the time of reading — ⚠️ confirm with the vendor) | pushed 2026-11-05, v1.10.0 released 2026-10-20 ([release](https://github.com/operately/operately/releases/tag/1.10.0) ships `operately-single-host.tar.gz`) | Goals/OKRs, check-ins, projects, message boards, CLI + API, KPIs; **self-hostable** (single-host tarball + docker compose); describes itself as an "open source company operating system" | No 360, no calibration, no compensation link; **has a commercial EE boundary** |
| [OCA/hr → hr_appraisal_oca](https://github.com/OCA/hr/tree/18.0/hr_appraisal_oca) | 286 for OCA/hr | Python | **AGPL-3.0** ([manifest read verbatim](https://raw.githubusercontent.com/OCA/hr/18.0/hr_appraisal_oca/__manifest__.py): v18.0.1.2.0, `depends: base/hr/mail`, `installable: True`) | Odoo 18.0 branch; OCA/hr still pushed 2026-11-06 | Odoo's **open-source** appraisal module (appraisal form, template, tags, wizards, mail templates, ACLs) | Appraisal workflow only — no calibration, no forced distribution, no 360; capability follows the Odoo HR base module |
| [get-thriving/thrive](https://github.com/get-thriving/thrive) | 173 | Python | MIT | v1.3.3 (2026-05-28); still pushed 2026-11-01 | "goals management system" | Goals only |
| [easysoft/zentaopms](https://github.com/easysoft/zentaopms) | 1,717 | PHP | GitHub API returns NOASSERTION (vendor states AGPL or ZPL dual licensing) | latest formal release is **22.6** (published 2026-10-21, source tag `zentaopms_22.6_20260917`); repo still pushed 2026-11-04 | ❌ **Correction: ZenTao has no employee performance-appraisal module.** Its "效能管理 / performance management" is **R&D efficiency measurement** — 291 built-in metrics, 25 base metric libraries, 66 charts, 52 pivot tables, 9 dashboards — about the delivery process, not rating employees. [Vendor efficiency page](https://www.zentao.net/performance-management.html) ｜ [Version differences](https://www.zentao.net/book/zentaopms/961.html?fullScreen=zentao) | **Exclude from performance-system shortlists**; usable only as a source of engineering-efficiency data |

### 7.2 Small projects worth knowing about, with clear eyes

| Project | Stars | Licence | Note |
|---|---|---|---|
| [thijsdezoete/blik](https://github.com/thijsdezoete/blik) | 13 | AGPL-3.0 | **The only dedicated open-source anonymous 360 tool found** ("self hosted & open source anonymous 360 review software", v0.1.0 / 2026-11-04, Python) — but at 13★ and v0.1.0 it is a prototype, not a product |
| [oslokommune/okr-tracker](https://github.com/oslokommune/okr-tracker) | 91 | MIT | Vue + Firebase, **client-only with no server**, so it cannot support enterprise multi-tenancy |
| [CybroOdoo/OpenHRMS](https://github.com/CybroOdoo/OpenHRMS) | 169 | AGPL-3.0 | pushed 2026-10-27; the canonical OpenHRMS repository (others are forks by A. Hamouda / namnguyenphuong355) |

### 7.3 Performance modules inside the big suites (measured)

| Suite | Facts |
|---|---|
| [frappe/hrms](https://github.com/frappe/hrms) ★9,023 GPL-3.0 | Its performance section is **exactly six things**: Appraisal Template, Appraisal Cycle, Appraisal, Employee Performance Feedback, Goal, Appraisal Overview Report. **Final score = avg(goal/KRA score, feedback score, self score)** — a deliberately simple formula with **no calibration and no 1:1s**. [Official docs](https://docs.frappe.io/hr/introduction) |
| [orangehrm/orangehrm](https://github.com/orangehrm/orangehrm) ★1,160 GPL-3.0 | Performance is an advanced-tier feature; not in the open-source edition |
| [odoo/odoo](https://github.com/odoo/odoo) ★55,580 | ⚠️ **Correction**: Odoo's performance appraisal is **not only in the closed-source Enterprise edition** — community OCA now ships **AGPL-3.0 `hr_appraisal_oca`**, a genuinely self-hostable open-source implementation |

### 7.4 ❌ Four widely-misreported "open-source" projects (corrected here)

| Claim | Reality |
|---|---|
| **Perdoo is an open-source, self-hostable OKR tool** | ❌ **Perdoo is a commercial SaaS** (web.perdoo.com): free tier €0 for up to 5 users, Premium €6.40/user/mo, Supreme €8/user/mo, and **Performance Reviews is a Supreme-only paid feature**. The GitHub `perdoo` organisation is an unrelated Django/Shortcut-Linear integration group (0★ repos). A third-party `perdoo-mcp` repo only wraps its GraphQL API; the product itself is closed-source |
| **Candas is an open-source OKR tool** | ❌ `boehs/candas` is a **data-science library**, unrelated to OKRs |
| **Ambie is an OKR tool** | ❌ `jenius-apps/ambie` is a **white-noise / focus app** |
| **The RuoYi family ships a performance module** | ❌ The upstream RuoYi-Vue README lists 18 built-in modules with **no performance module** — only admin CRUD. Every "RuoYi performance" product in the market is a third-party fork |

### 7.5 Conclusion

With open source, the **only workable route is "a large HR suite plus a performance domain you write yourself"** — not finding a ready-made performance system:
- The closest thing to a production-usable open-source performance system is **Odoo CE + OCA `hr_appraisal_oca`** (AGPL-3.0, appraisal workflow only) or **Operately** (main body Apache-2.0, but OKR/check-ins/KPIs only, no reviews or calibration, and a commercial EE boundary).
- Both lack **calibration, 360, multi-tier group scope and compensation linking** — which is precisely where this category's real cost lives.
- The only dedicated open-source 360 is `blik` (13★, v0.1.0) — a prototype.
- **ZenTao is a mature 1,717★ open-source project, but its "performance management" means R&D efficiency metrics, not employee appraisal — it has been excluded from the shortlist.**
- Any claim that "RuoYi ships performance management" deserves a question about where the module came from.

### 7.6 Building blocks for a self-build (licences checked individually)

| Component | Licence | Commercial / multi-tenant caveat |
|---|---|---|
| [n8n](https://github.com/n8n-io/n8n) | **Sustainable Use Licence (source-available, not OSI)** | **Internal business use only** — cannot be the core of a customer-facing SaaS |
| [Dify](https://github.com/langgenius/dify) | **Modified Apache-2.0** | No multi-tenancy; logo must be retained |
| [Metabase](https://github.com/metabase/metabase) | AGPL outside enterprise / Metabase Commercial inside | Embedded distribution needs a commercial licence |
| [Airbyte](https://github.com/airbytehq/airbyte) | **ELv2** | Not OSI; conditions on scaled SaaS use |
| [LimeSurvey](https://github.com/LimeSurvey/LimeSurvey) | GPL-2.0-or-later | Usable for questionnaires / 360 |
| [Redmine](https://github.com/redmine/redmine) | GPL-2.0 | Usable for review workflow / tickets |
| [DataEase](https://github.com/dataease/dataease) | GPL-3.0 | The domestic BI alternative for dashboards over a warehouse |

> ⚠️ **Licences are the first trap in any self-build**: n8n and Airbyte are not OSI licences, and Dify forbids multi-tenancy — treating "open source" as automatically meaning "commercially safe SaaS foundation" is wrong.

### 7.7 Reference architecture for a small self-hosted team

For a 20–200 person technical team able to operate its own services. The core principle: **business data lives in the object layer; open-source components do only four jobs — storage, workflow, dashboards, identity — and every performance rule is written by you**, because none of the pain points in section 8 (calibration, exemptions, audit trail, gates) are solved by any off-the-shelf open-source component.

```
┌─ Edge
│  Nginx / Caddy (TLS termination, reverse proxy)
│  Keycloak or Authentik (OIDC/SSO — never let each component own its own accounts)
├─ Application (written by you — the only place business rules live)
│  API: Go + chi, or Node + Fastify/NestJS (single responsibility, structured error codes)
│  Domains: cycle / goal / review / calibration / one-on-one / comp / analytics
│  DB: PostgreSQL (JSONB for evidence_refs, relational tables for ratings and state machines)
│  Jobs: pg_cron or Temporal (cycle start, T-2 nudges, interview gate, result publication)
├─ Off-the-shelf open source (four jobs only — do not expect them to understand performance)
│  LimeSurvey (GPL-2.0) or SurveyJS → 360 questionnaires and anonymous feedback
│  Operately (Apache-2.0, watch the EE boundary) → OKRs / check-ins / alignment, or build your own goal domain
│  Metabase (AGPL) / DataEase (GPL-3.0) → distribution dashboards, central-tendency detection, four-dimension calibration analysis
│  Redmine (GPL-2.0) → optional ticket-based review workflow (or just use your own state machine)
│  n8n (Sustainable Use, internal business use only) → notification orchestration; replace it if this becomes a customer-facing SaaS
├─ Data
│  Airbyte (ELv2 — mind the licence) or plain ETL scripts → pull business data from GitLab/Jira/CRM into the evidence store
│  dbt + Postgres/ClickHouse → performance wide tables and historical snapshots (rule-version replay depends on this)
└─ AI (optional, last)
   Dify (modified Apache-2.0, no multi-tenancy) or a direct LLM API
   Hard constraint: AI may only cite evidence_refs, never invent facts; output is human-reviewed before it is stored
```

**Rollout order, by ROI**:
1. Start with three tables — `cycle + goal + review` — plus the single gate "interview record is a precondition for result visibility". This one step moves interview coverage from <30% to 100%.
2. Then wire SSO and notifications so people actually use it.
3. Then build `calibration` (with `exempt_when`, elastic bands, whitelists and rule-version snapshots) — the only part you must write yourself, and the most valuable.
4. Only then add BI and AI. **Doing this in reverse produces a beautiful system nobody uses.**

**Licence red line** (reusing 7.6): if this stack serves only your own company, n8n / Dify / Metabase are all fine; **the moment it becomes a multi-tenant product sold to customers, n8n's Sustainable Use Licence and Dify's no-multi-tenancy clause must be replaced or commercially licensed first.**

## 8. Pain points common to every vendor, everywhere

1. **"Impression scoring"**: managers rate from impression, with no data behind it — top performers feel cheated, weak performers feel no pressure to improve. 🏷️
2. **Central tendency**: managers cluster ratings in the middle, so the distribution carries no signal, and forced distribution degrades into a one-off form-filling exercise. Copying GE's 271 forced distribution produces the absurd "give a good employee a C to hit the quota" scenario in small teams. 🏷️ [Moka official blog](https://mokahr.com/blog/48418.html)
3. **Calibration is hard, and in most standard SaaS it is only "submit — approve"**: no in-meeting concurrent edits, no evidence trail, no rule-version replay. "Export the list → meet offline → re-import" is common, which makes the process **unauditable** and unusable in labour disputes or internal appeals. ⚠️ [Honghai Cloud 2026-03-09](https://www.hr-soft.cn/info/2026030939120.html)
4. **Three unavoidable conflicts in forced distribution**: A a strong team must still produce a low grade (biggest psychological-contract hit)｜B departments "fighting over A" (an incentive-structure problem, not a morality problem)｜C labour-dispute risk (procedural justice: was there a documented improvement process, training or transfer record, provable feedback). ⚠️ same source
5. **Forced distribution breaks on small teams**: 8 people at 10% is 0.8 S. Workable solutions: enable by team size (on above 50, free below 10), elastic bands (A allowed 5%–10%), exemption whitelists (key roles, new hires), joint-entity scope (merge small departments), second-pass distribution (department-level first, then company-level calibration). ✅ two sources agree (Honghai Cloud + Moka)
6. **Interviews become ceremonial and leave no record**: industry figure — "more than 60% of companies have interview coverage below 50%" 🏷️; the anti-pattern is a 10-field interview form that managers simply skip — the recommended **minimalist principle** is three core fields (one-line highlight, one or two improvement areas, one to three next-quarter goals). 🏷️ [Moka official blog](https://mokahr.com/blog/48418.html)
7. **Data silos**: getting performance results into compensation and promotion is still manual — which is precisely the shared core pitch of Moka, Xinxin Xinshi, Beisen, GaiaWorks and Zoho, and therefore proof that the problem is universal. The typical figure is "one month between publishing results and the compensation adjustment landing" 🏷️; **unified data beats stronger single features.** 🏷️
8. **The hidden root cause is missing organisation master data**: many projects only discover in UAT that "the distribution scope cannot be computed" — the cause is not the performance module but the absence of organisation structure / job family / job level / cost-centre definitions. ⚠️
9. **AI stops at "sounding human"**: AI text with no business data behind it is still beautiful nonsense. Quality depends heavily on underlying data completeness ("garbage in, garbage out") 🏷️; and AI needs a cold-start period (Beisen discloses AI recruiter needs 1–2 months of data accumulation and calibration).
10. **Multi-tier group inconsistency**: group, tier-2 and tier-3 each run their own standards, so performance cannot be compared horizontally; permission granularity is demanding (Beisen says it must authorise by location, job, contracting entity and other details).
11. **Going global**: multilingual UI, GDPR/SOC2 and per-country payroll compliance are the real barrier for foreign products, and the most common complaint in reviews. The gap between Western (continuous feedback + Talent Review) and Chinese (forced distribution linked to level and pay) performance regimes **cannot be covered by one template** — ask which method overseas entities use.
12. **On-premise ≠ easier**: longer delivery (3–6 months+), higher change cost, long-term ops burden.
13. **Module stacking runs away with the real unit price** (international): Lattice's full suite often lands at $18–25/person/month, Leapsome's per-module pricing gets expensive above 40 employees, Peoplebox is flagged for add-on stacking; and **neither BambooHR nor Zoho include performance in their entry tier**.

## 9. Selection matrix

| Size | No HRIS | Already on Workday/SAP | On-premise / Xinchuang required | Multi-language rollout | Recommendation |
|---|---|---|---|---|---|
| **<50** | 15Five Engage ($4) / Small Improvements ($3–9) / DingTalk + free forms / Feishu Base / Jiandaoyun | — | Jiandaoyun dedicated edition, or self-build | Feishu | **Don't buy a specialist**; note Lattice's $4,000 floor below ~35–40 seats and Workleap's $4,999 floor ≈ $13.89/emp/mo at 30 people |
| **50–500** | Moka People / Xinxin Xinshi / Feishu performance / Lattice ($13) / Peoplebox ($8) / PerformYard ($5–15) | use the suite's module | Beisen / Yonyou YonBIP / Kingdee | Lattice, 15Five, HiBob | With an HRIS, use its module; without one, buy a specialist |
| **500–5,000** | Culture Amp (engagement + performance), Betterworks ($8–9), Beisen, Moka | suite plus a specialist layer | Beisen Xinchuang pack / Yonyou YonBIP / Honghai Cloud | Culture Amp, HiBob | Decide the HRIS first, then the performance layer |
| **5,000+** | do not buy point solutions | Workday / SAP SuccessFactors / Beisen | same | Workday, SAP | Run an RFP; ignore public scores; SAP at 1,000 people is $400K–$1M+ in year one |
| **Blue-collar / frontline / retail** | — | — | GaiaWorks (Xinchuang edition) | GaiaWorks (34 countries, 15 languages) | GaiaWorks / i人事; **never benchmark their white-collar performance claims against Beisen/Moka** |
| **Forced distribution / complex calibration is the core requirement** | any generic tool needs a **separate quote for that customisation** | group programme | — | — | Write the rule's edge cases into the acceptance criteria, or "supports it" will fool you |

**Four hard rules**:
1. **Choose the HRIS first, then the performance layer** — performance history and distribution must share a data model with HR and payroll.
2. **Always ask what year two costs** — renewal escalator, implementation-fee scope, minimum contract, module activation fees, band true-ups and API annual packs decide the three-year TCO.
3. **Write forced-distribution rules as testable clauses** (ratios, elastic bands, boundaries, small-team exemptions, whether whitelisted people consume a quota, joint-entity scope, second-pass distribution, whether unlocking after lock requires approval and a reason, whether historical cycles can be replayed under the rules in force at the time).
4. **Make interview coverage a system gate** — the highest-ROI item in every landing case (Moka's gate and Workable's "interview as a controlled event" are two copyable implementations).

**RFP question list (copy directly)**:
- ① Which assessment modes can run in parallel? Can KPI/OKR/PBC/BSC/dual-track/project-based/360/invited feedback coexist in one tenant across departments? Give a live demo.
- ② Can the calibration meeting happen inside the system: pre-meeting distribution rehearsal, concurrent edits and lock/unlock during the meeting, post-meeting decision trail? **Does every adjustment require a reason and support evidence?**
- ③ Which distribution scope combinations are supported (family / level / region / legal entity / project team)? Elastic bands? Does the whitelist consume a quota? Joint-entity scope and second-pass distribution?
- ④ Is the link to compensation, raise matrices, promotion and PIPs automatic or advisory? What is the interface contract?
- ⑤ Which performance APIs exist (result query / write-back / activity-state webhooks)? Is there a sandbox and interface documentation?
- ⑥ Can historical data be **fully exported**? Who owns the export format and field mapping?
- ⑦ How are interfaces to existing attendance/payroll/ERP/DingTalk-WeCom-Feishu charged and how long do they take?
- ⑧ On-premise / private deployment supported? Which CPU/OS/database models exactly? MLPS level 3?
- ⑨ Is there a solution for overseas entities (language / time zone / currency / data export controls)?
- ⑩ Split the quote into licence / implementation / development / operations with stated assumptions (number of scopes, interfaces, reports); how are headcount bands applied — remainder of the year or the full new band? How long after departure does someone still count?
- ⑪ Cap on renewal escalation? Price of adding a module in year two?
- ⑫ **Give at least 10 testable acceptance scenarios**, not "implements forced distribution".
- ⑬ AI data boundaries: which employee data enters the model, is it used for training, who can see AI output, can it be switched off, who must approve?

## 10. Reference architecture for building it here

This repository already has the base: 50+ plugins under `plugins/`, domain-package splits under `packages/`, the `@veren/orm` data source, `@veren/auth-core` identity, DSH's `apps` / `pageRegistry` / `taskCenter` services, slots-based client rendering, the `mail-*` notification channels and the `cms-bridge` cloud channel. **There is currently no HR package under `plugins/` — this is greenfield.**

The closest architectural template is `plugins/forum`: one root plugin assembling N domain packages, with each capability owned by exactly one package.

```
packages/hr-domain/        # entities, branded IDs, state machines, structured errors (assertNever)
packages/hr-cycle/         # review cycles: templates, stage machine, approvals, nudges
packages/hr-goal/          # OKR/KPI/metric library, weights, attainment, org↔individual mapping
packages/hr-review/        # self/manager/360 multi-rater, comments, evidence links, appeals
packages/hr-calibration/   # distribution rules, distribution maths, small-team exemption, matrix
packages/hr-one-on-one/    # 1:1 records, check-ins, interview gate
packages/hr-comp/          # performance→raise/bonus mapping (computes, never holds payroll money)
packages/hr-analytics/     # distribution analytics, tendency/bias detection, dashboards
plugins/hr/                # root plugin: assembles the above, registers services, engines.dsh
plugins/hr-ui/             # client: React + tsx + css modules + slots (pages via pageRegistry)
```

**Data-model requirements** (each maps to a pain point in section 8):
- `rating` must carry **evidence references** (`evidence_refs`: goal attainment, business-system records, collaboration records). AI-drafted comments may only cite those refs — this turns "AI that sounds human" into "AI that is grounded".
- `distribution_rule` must model **small-team exemption, elastic bands, whitelist, joint-entity scope and second-pass distribution** as first-class fields (`exempt_when: headcount < N`, `band: {lo, hi}`, `whitelist`, `pool: 'department' | 'company'`) rather than a runtime special case.
- `calibration_session` must support **concurrent edits during the meeting + lock/unlock + a reason and evidence on every change + rule-version snapshots** — this is the dividing line for "can the calibration meeting happen in the system", and the biggest gap in the Chinese category.
- `interview_record` is a **precondition**, not a note field: the condition for an employee to see their result is `interview_record.completed_at != null`; and require only three core fields (highlight / improvement / next-quarter goal) so managers actually fill them in.
- `appeal` is its own entity with an SLA; appeal rate is the core health metric; low performance links to a **PIP process rather than automatic termination**, recording notification time, improvement goals, coaching records, re-assessment outcome and the approval chain.
- Calibration analytics must produce distributions along **department / job level / job family / tenure** — the four dimensions both Beisen and Jiyinjia converged on — plus central-tendency detection.

**Reuse what exists**: identity and org from `@veren/auth-core`; data through `@veren/orm` on the same DataSource; nudging through `taskCenter`; notifications through the `mail_*` workflows (cycle start, two-days-before-deadline nudges, interview-gate reminders, result publication); pages via `pageRegistry` and `apps`; cloud sync via `cms-bridge`.

**Do not self-build**: payroll amount calculation (multi-region tax and social-insurance rules), multi-country compliance, multi-tier group reporting engines. Buy or reuse those.

## 11. Conclusions

- **If the goal is to use it**: under 50 people, don't buy a specialist — use DingTalk/Feishu Base or Jiandaoyun; 50–500 look at Lattice $13, Peoplebox $8, PerformYard $5–15, or Moka / Xinxin Xinshi domestically; above 500, consider Culture Amp, Betterworks, Beisen.
- **If the goal is to benchmark a build**: the reference points are not performance tools — they are four capabilities you can lift independently: **Feishu Base's data model, Moka's interview gate (or Workable's interview-as-controlled-event), Beisen's AI evidence chain, and Honghai Cloud's calibration-trail methodology.**
- **If the goal is to build it in this repository**: the architecture in section 10 is a direct starting point — land the minimum loop with `hr-domain` + `hr-goal` + `hr-review`, then add calibration and analytics.
- **If the goal is to go open source**: **Odoo CE + OCA `hr_appraisal_oca` (AGPL-3.0)** is currently the only genuinely self-hostable performance implementation; Operately (Apache-2.0) can add OKR/check-ins; Frappe HR's performance section is six items with a final score of avg(goal, feedback, self). All three **lack calibration and 360** — and calibration is precisely the hardest, most expensive part of this category (customisation running 30k–3M CNY).
- **If the goal is to procure**: remember the one line that matters — **there is no "best performance system" in the Chinese market, only a fit question about how much governance you are willing to do.** The real state of AI in performance is "it writes your interview minutes", not "it makes the calibration judgement"; no vendor claiming the latter could be verified in this survey.

## 12. Sources

**International**: [Lattice pricing](https://lattice.com/pricing) | [15Five pricing](https://www.15five.com/pricing) | [Culture Amp pricing](https://www.cultureamp.com/pricing) | [Betterworks plans](https://www.betterworks.com/plans) | [HiBob pricing](https://www.hibob.com/pricing-plans/) | [BambooHR pricing mirror](https://main--bamboohr-website--bamboohr.aem.live/pricing/) | [Workday product](https://www.workday.com/en-ae/products/talent-management/talent-optimization.html) | [SAP SF pricing](https://www.sap.com/mena/products/hcm/performance-goals/pricing.html) | [Cornerstone packages](https://www.cornerstoneondemand.com/platform/portfolio-packages/) | [Zoho People pricing](https://www.zoho.com/people/zohopeople-pricing.html) | [Workable pricing](https://www.workable.com/pricing) | [Peoplebox pricing](https://toolradar.com/tools/peoplebox/pricing) | [Leapsome pricing check](https://www.noon.ai/blog/articles/427-leapsome-pricing-2026) | [PerformYard pricing](https://www.performyard.com/pricing) | [Small Improvements / Workleap roundup](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) | [noon.ai Lattice check](https://www.noon.ai/blog/articles/408-lattice-pricing-2026) | [noon.ai 15Five check](https://www.noon.ai/blog/articles/426-15five-pricing-2026) | [noon.ai Culture Amp check](https://www.noon.ai/blog/articles/424-culture-amp-pricing-2026) | [noon.ai HiBob check](https://www.noon.ai/blog/articles/311-hibob-pricing-2026) | [noon.ai Zoho People check](https://www.noon.ai/blog/articles/437-zoho-people-pricing-2026) | [pin.com SAP SF pricing](https://www.pin.com/blog/sap-successfactors-pricing/) | [shouldiuse.io independent reviews](https://shouldiuse.io/r/lattice) | [Rework 2026 roundup](https://resources.rework.com/id/tools/performance-management/best-performance-management-software-2026) | [Peoplebox 2026 roundup](https://www.peoplebox.ai/blog/top-performance-management-tools/) | [ISG 2026 buyers guide](https://research.isg-one.com/buyers-guide/business-technologies/employees-and-hcm/performance-management-suites/2026) | [Worknice 2026 ANZ guide](https://www.worknice.com/blog/australias-favourite-performance-review-software-pros-cons-and-reviews-2026/)

**China**: [36Kr integrated HR board](https://www.36dianping.com/rank/3-144) | [Moka People review page](https://www.36dianping.com/vs/nn2o.html) | [Xinxin Xinshi public price](https://www.36dianping.com/space/4876500124) | [Beisen AI performance assistant](https://www.beisen.com/res/2550.html) | [Beisen Xinchuang solution 2026-06-15](https://www.beisen.com/res/2683.html) | [Beisen Mavens review 2026-07-15](https://www.beisen.com/res/2842.html) | [Moka AI interview case 2026-10-16](https://mokahr.com/blog/48554.html) | [Moka KPI configuration 2026-10-15](https://mokahr.com/blog/48418.html) | [Moka Open API docs](https://people.mokahr.com/docs/view/v1.html) | [Feishu performance page](https://www.feishu.cn/product/performance) | [Feishu white paper summary](https://www.sgpjbg.com/labelsyh/jixiaoguanlichanyelianbaokuonaxie/1/7714455.html) | [Feishu performance-v1 API](https://open.larkenterprise.com/document/server-docs/performance-v1/query) | [GaiaWorks](https://www.gaiaworks.cn/) | [GaiaWorks Xinchuang edition](https://www.gaiaworks.cn/solutions/xc) | [GaiaWorks SAP credentials](https://www.gaiaworks.cn/SAP.html) | [i人事](http://ihr.talentspotgroup.com/) | [Xinxin Xinshi performance page](https://www.xinrenxinshi.com/feature/performance) | [Yonyou localisation guide 2025-11-17](https://yonyou.com/subject/yy-rl-dhr/news/4286) | [Kingdee HR cloud](https://www.kingdee.com/sem/hr) | [Honghai Cloud eHR](https://www.hr-soft.cn/) | [Honghai Cloud forced distribution 2026-03-09](https://www.hr-soft.cn/info/2026030939120.html) | [Weaver product matrix](https://www.weaver.com.cn/en/subpage/products) | [Zoho People China pricing](https://www.zoho.com.cn/people/zohopeople-pricing.html) | [Kaiyan 5-year TCO 2026-07-05](https://www.kaiyan.net/blog/hr-saas-3-way-beisen-xinrenxinshi-2haorenshibu-5y-tco/) | [Jixiaobao price guide 2026-09-14](https://www.jixiaobao.com/knowledge/article/253.html) | [Fangyun 36Kr 2022-04-13](https://www.sohu.com/a/537478456_114778) | [Moka shareholders via innoHere](https://www.innohere.com/ir/111446/frame.html)

**Open source, measured**: [operately/operately](https://github.com/operately/operately) | [Operately LICENSE (verbatim)](https://raw.githubusercontent.com/operately/operately/main/LICENSE) | [Operately 1.10.0 release](https://github.com/operately/operately/releases/tag/1.10.0) | [OCA hr_appraisal_oca](https://github.com/OCA/hr/tree/18.0/hr_appraisal_oca) | [hr_appraisal_oca manifest (verbatim)](https://raw.githubusercontent.com/OCA/hr/18.0/hr_appraisal_oca/__manifest__.py) | [get-thriving/thrive](https://github.com/get-thriving/thrive) | [easysoft/zentaopms](https://github.com/easysoft/zentaopms) | [ZenTao efficiency-management page](https://www.zentao.net/performance-management.html) | [ZenTao version differences](https://www.zentao.net/book/zentaopms/961.html?fullScreen=zentao) | [thijsdezoete/blik](https://github.com/thijsdezoete/blik) | [oslokommune/okr-tracker](https://github.com/oslokommune/okr-tracker) | [CybroOdoo/OpenHRMS](https://github.com/CybroOdoo/OpenHRMS) | [frappe/hrms](https://github.com/frappe/hrms) | [Frappe HR performance docs](https://docs.frappe.io/hr/introduction) | [orangehrm/orangehrm](https://github.com/orangehrm/orangehrm) | [odoo/odoo](https://github.com/odoo/odoo) | [EmpCloud/emp-performance](https://github.com/EmpCloud/emp-performance) | [Perdoo pricing (commercial SaaS)](https://www.perdoo.com/pricing)

**Self-build building-block licences**: [n8n LICENSE](https://raw.githubusercontent.com/n8n-io/n8n/HEAD/LICENSE.md) | [Dify LICENSE](https://raw.githubusercontent.com/langgenius/dify/HEAD/LICENSE) | [Metabase LICENSE](https://raw.githubusercontent.com/metabase/metabase/HEAD/LICENSE.txt) | [Airbyte](https://github.com/airbytehq/airbyte) | [LimeSurvey](https://github.com/LimeSurvey/LimeSurvey) | [Redmine](https://github.com/redmine/redmine) | [DataEase](https://github.com/dataease/dataease)
