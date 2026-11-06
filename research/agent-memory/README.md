# Agent AI 记忆系统：2026 年 11 月全景调研

> **调研时点**：2026-11-06　|　**范围**：研究前沿、开源框架、商业产品、云厂商、编码 Agent 实践
> **方法**：一手来源优先（arXiv 原文 / 官方文档 / GitHub），厂商自报与第三方复现严格分离。
> **注意**：本领域**厂商自报数字普遍不可信**，第 5 节专门讲为什么。

---

## TL;DR — 六条结论

1. **没有单一「最先进」**。记忆系统按形态分三条互不兼容的技术路线（token 级外部存储 / 参数化 / 潜变量），按功能分三类（事实 / 经验 / 工作记忆），没有系统同时赢。所谓 SOTA 都是「某个基准上的 SOTA」。

2. **生产可用性 ≠ 基准分数**。生产上真正被用的仍是 **Mem0、Zep/Graphiti、Letta(MemGPT)、MemOS（记忆张量）、腾讯 Hy-Memory**；而论文榜上的高分系统多数只有作者自测。更麻烦的是，**同一基准的分数在统一口径内虽可复现，却已经饱和到失去区分力**（详见 5.1）。

3. **LoCoMo 这个「事实标准基准」本身有缺陷**。独立审计发现 1,540 道题中 99 道（6.4%）标准答案是错的，理论天花板只有 93.57%；判决模型对「含糊但切题」的错误答案放行率 62.81%；而**把全上下文直接塞给 GPT-4.1-mini（92.62%）就超过了宣称第一的 EverMemOS（92.32%）**。这动摇了整个赛道的排名叙事。

4. **真正的技术进展在「怎么管记忆」而不是「怎么存记忆」**：用 RL 学记忆的组装与取舍（Memory-R1、Mem-α、AgeMem、MemComposer）、时序分层巩固（TiMem、T-Mem、EverMemOS）、可审计双路径（ECHO：不可变事件 + 异步巩固）、以及把记忆写进模型训练（记忆张量的 Metis）。

5. **工程上最划算的一招几乎不要钱**：**把时间戳写进被检索出来的文本里**。独立复现显示这一项让时序类问题从 0.000 提到 0.375（约 +37 个点），不需要图、不需要抽取、不需要在写入路径上跑 LLM。

6. **2026 年真正的架构共识：记忆正在从「检索问题」变成「文件系统问题」**。Letta 把它做成**属于 agent 的 git 仓库**（MemFS），智谱把它做成沙箱 `/mnt/memory/` 下的文件 + 不可变版本审计，MemOS 把它做成可迁移的 MemCube。共同点不是召回率，而是**可检查、可 diff、可回滚、可审计**。同时「后台巩固」成了标配且名字趋同（Letta/Supermemory/火山方舟都叫 dreaming/Dream）——**写入正在从请求路径挪到离线路径**。

---

## 0. 证据等级标注

本文每条事实后附来源。为免混淆，标注三档：

| 标记 | 含义 |
|---|---|
| 【一手】 | 我直接读了原始论文摘要/官方文档/GitHub 原文 |
| 【单源】 | 只有单一来源（含二手汇总），未交叉验证 |
| 【厂商自报】 | 系统作者/厂商自己报的数字，未经独立复现 |
| 【已复现】 | 有独立第三方跑出来的结果 |
| 【已证伪/存疑】 | 有独立审计指出问题 |

最该警惕的是把【厂商自报】当【已复现】。本领域 90% 的传播误差来自这一步。

---

## 1. 边界：什么才算「Agent 记忆」

2025 年 12 月的综述《Memory in the Age of AI Agents》明确把 agent memory 与三个近邻概念切开【一手】：

- **LLM memory（参数记忆）**：模型权重里已有的知识，不可在线修改。
- **RAG**：对**静态**外部语料的检索，读多写少，无状态演化。
- **Context engineering**：在单次推理里怎么排布上下文，不跨越会话。

**Agent 记忆的判定标准**：跨会话持久、可写、可演化（更新/冲突消解/遗忘）、且服务于 agent 的长期行为。少了「可演化」，它就只是个向量库。

这条边界很重要，因为它是筛掉噪音的关键——市面上大量自称「AI 记忆」的产品其实是一个带 embedding 的 KV 表。

来源：[arXiv:2512.13564](https://arxiv.org/abs/2512.13564)

---

## 2. 分析框架：三个视角 + 五个决策点 + 六大流派

### 2.1 学术视角（综述的 forms / functions / dynamics）【一手】

| 视角 | 分类 | 含义 | 代表 |
|---|---|---|---|
| **形态 Forms** | Token-level | 外部文本/结构化存储，检索后进上下文 | Mem0、Zep、Letta、EverMemOS |
| | Parametric | 写进模型参数（持续学习/微调） | 记忆张量 Metis、Self-Consolidation |
| | Latent | 潜空间记忆（KV cache、隐 token） | MemGen、Mem1 |
| **功能 Functions** | Factual | 事实性知识（用户是谁、偏好、实体） | 所有系统的及格线 |
| | Experiential | 经验（做过什么、怎么成功的、教训） | Memory-R1、ExpeL 系 |
| | Working | 工作记忆（当前任务状态） | Letta memory blocks、AgentCore |
| **动态 Dynamics** | 形成 / 演化 / 检索 | 何时写、怎么改、怎么取 | 见 2.2 |

综述同时指出领域「高度碎片化」：同名不同义、评测协议互不兼容，这直接导致了第 5 节的数字乱象。

### 2.2 工程视角：五个必须回答的决策点

选型时不要问「哪个最强」，要问这五个问题各自的答案：

| 决策点 | 选项 | 代价 |
|---|---|---|
| **写什么** | 原始全存 / LLM 抽取成事实 / 混合 | 抽取省钱但会丢上下文（"破坏性去语境化"） |
| **何时写** | 每轮同步写 / 异步批处理 / 触发式 | 同步写入会拖慢主链路（Graphiti 写入 35s 是设计使然） |
| **怎么存** | 向量 / 图 / 树 / 文件 / 混合 | 图能多跳但运维重；文件最便宜且可 diff |
| **怎么取** | 单轮 top-k / 多轮 agentic / 双路径 | 单轮便宜但多跳必败；多轮贵且延迟高 |
| **怎么忘** | TTL / 冲突消解 / 重要性衰减 / 不删 | 不删 = memory bloat，最终检索被噪声淹没 |

**经验判断**：绝大多数团队失败在第 1 和第 5 个问题上，而不是存储引擎选型。

### 2.3 六大架构流派对照（选型时先认流派）

| 流派 | 代表 | 记忆载体 | 写入策略 | 检索策略 | 主要弱点 |
|---|---|---|---|---|---|
| **OS 分页派** | MemGPT、MemoryOS、MemOS、EverMemOS | 层级文本 + KV + 参数 | LLM function call / FIFO / 分页 | 层级检索 + agentic 多轮 | 工程复杂、写放大；评测口径各行其是 |
| **图关联派** | HippoRAG/2、GraphRAG、Zep(Graphiti) | 知识图谱 + 社区摘要 | LLM 抽三元组 + 时间边 | Personalized PageRank / 社区 map-reduce | 建图贵；基础事实任务掉点 |
| **事件分割派** | EM-LLM、Larimar | 事件边界 + 记忆矩阵 | surprise 驱动在线切分 | 相似度 + 时间邻接 | 依赖 surprise 阈值；跨域稳定性 |
| **粒度/蒸馏派** | SeCom、MemGAS、Nemori | segment / 多粒度簇 / 叙事 | 分割 + 压缩去噪 / 预测误差 | 熵路由选粒度 | 粒度超参敏感 |
| **多类型派** | MIRIX | 6 类记忆 + 多模态 | 多 agent 分工 | 类型路由 | 组件多、消融难 |
| **RL 策略派** | Mem-α、Memory-R1、MemAct | 结构化记忆库 / 工作上下文 | **学出来的** ADD/UPDATE/DELETE | 学出来的预选 | 训练成本、分布外泛化未验证 |

**读法**：这六派不是互斥的替代方案，而是**可叠加的机制**。生产系统通常是"OS 分页 + 图关联 + 粒度蒸馏"的组合（如 EverMemOS、MemOS）。真正要选的是**你缺哪一格**。

---

## 3. 格局地图（四层）

| 层 | 是什么 | 谁在里面 | 成熟度 |
|---|---|---|---|
| **L1 研究前沿** | arXiv 上的新架构、新基准 | EverMemOS、TiMem、T-Mem、ECHO、Reglos、MemComposer、ALMA | 快、未定型 |
| **L2 开源框架** | 可自托管的库/服务 | Mem0、Zep/Graphiti、Letta、Cognee、MemOS、Hy-Memory、Basic Memory | 可生产 |
| **L3 商业托管** | 记忆即服务 API | Mem0 Platform、Zep Cloud、AWS AgentCore Memory、阿里云 Memory、Supermemory | 生产/计费中 |
| **L4 内建/文件式** | 不叫"记忆系统"但实际在记 | ChatGPT memory、Claude memory/projects、CLAUDE.md/AGENTS.md、Cursor Rules | 事实标准 |

一个反直觉的事实：**L4 的使用量碾压前 3 层之和**。绝大多数开发者所谓的「agent 记忆」就是一个 `CLAUDE.md` 或 `AGENTS.md` 文件。

配套的目录型资源（找全集用这些，不要自己拼清单）：
- [Agent Memory Atlas](https://github.com/neoneye/agent-memory-atlas) —— 数百个系统的结构化档案【一手】
- [Agent-Memory-Paper-List](https://github.com/Shichun-Liu/Agent-Memory-Paper-List) —— 综述配套论文追踪
- [The Agent Memory Almanac](https://github.com/ArdurAI/agent-memory-almanac) —— 少有的**独立复现**项目（见 5.3）

---

## 4. 分档点评

### 4.1 第一梯队：生产可用 + 架构公开

| 系统 | 定位 | 记忆架构要点 | 许可/形态 |
|---|---|---|---|
| **Mem0** | 最广为人知的记忆层 | **ADD-only** 蒸馏（新事实与旧事实并存，不覆盖不删除）→ hash 去重 + 向量化 → 实体链接建图 → 独立 temporal pass 打时间元数据；三存储（向量 / 图-实体 / SQL 历史） | Apache-2.0 + 商业 Platform |
| **Zep / Graphiti** | 时序知识图谱 | **bi-temporal** 边（事件发生时间 vs 摄入时间），矛盾即"边失效"而非覆盖；检索 hybrid（向量+BM25+图遍历，**无 LLM rerank**）；Zep 侧加 Observations 长期模式 | Graphiti 开源 + Zep Cloud 闭源 |
| **Letta（原 MemGPT）** | "有状态 agent"平台 | **MemFS**：记忆是**属于 agent 的 git 仓库**（Markdown + YAML frontmatter，`MEMORY.md` 作索引）；**无默认向量索引**；后台 **dreaming** 子 agent 做巩固 | 开源（harness）+ Cloud/自托管 |
| **EverMemOS** | 论文派 SOTA 代表 | engram 生命周期：MemCell（情景痕迹）→ MemScene（主题巩固）→ Reconstructive Recollection；带 Foresight 前瞻信号 | Apache-2.0（代码公开） |
| **MemOS（记忆张量 MemTensor）** | 中国阵营系统层 | Memory³ 分层理论；把记忆的生产/调度/分层/遗忘/追溯/治理工程化 | 开源 + 商业 |
| **腾讯 Hy-Memory 2.0** | 中国阵营开源，唯一"模型+框架+应用"三层全开 | 聊天 / 工作 / **代码** 三类记忆；业界首个提出工作记忆与代码记忆 | Apache-2.0（SDK+MemHub）+ 模型权重 HuggingFace |
| **Cognee** | 图 + 向量混合 | ECL（extract-cognify-load）流水线 | Apache-2.0 |

**开源三强（按"能不能上生产"的综合判断，不是按 star）**：

| 排名 | 项目 | star（截至 2026-11-06） | 一句话理由 |
|---|---|---|---|
| 1 | **mem0ai/mem0** | ~68.5k | 生态与集成最广、抽象最薄（`add` / `search` 两个原语），出问题最容易替换；代价是 v2 的 ADD-only 架构把冲突消解甩给了你 |
| 2 | **getzep/graphiti** | ~32.6k | 唯一把"事实有效期"做成**一等公民**的开源实现（bi-temporal），冲突靠"失效而非删除"结构性解决；代价是你要自己运维图数据库 |
| 3 | **topoteretes/cognee** | ~33.1k | 2026 年迭代最猛的 graph+vector 双层方案，**可完全本地、无 LLM 跑**，ontologies 可插；成熟度略逊但上升最快 |

**已名存实亡（选型时别踩）**：

- **Memary** —— 最后提交 2024-10，README 要求 **Python ≤ 3.11.9**，时代化石。
- **memobase** —— 版本仍是 `v0.0.42`、最后提交 2026-01-11，README 顶部已在推广团队的**下一个项目** Acontext（典型的"团队转移阵地"信号）。
- **`letta-ai/letta` 主仓** —— 见下方 Letta 条目的退役警示。

**逐个补充说明**

**Mem0**：生态最好、文档最全、集成最多。核心取舍是 **ADD-only**——只添加不覆盖不删除，好处是保住时序、不因过早合并丢信息；代价是 **knowledge update 类问题天然吃亏**（官方自认 LongMemEval 的 knowledge update 只有 93.6，是最难的一类）。三存储（向量 / 图-实体 / SQL 历史日志）+ 四路融合检索（semantic + BM25 + entity + temporal）是它比"纯向量库"扎实的地方。自报 LoCoMo 92.5 / LongMemEval 94.4 / BEAM(1M) 64.1 / BEAM(10M) 48.6，平均约 6.7–7.0K tokens/query【厂商自报】。

**Letta（MemGPT）**：思想源头（MemGPT, arXiv 2310.08560），也是 2026 年在架构上**最激进的转向**。旧的 `memory blocks`（常驻上下文 + agent 自主改写）已被 **MemFS** 取代：

- 记忆是**属于 agent 的一个 git 仓库**，被投影成真实 checkout，agent 用普通文件工具读写；**提交并 push 之后才算"成为它在所有地方的记忆"**
- 文件是 Markdown + YAML frontmatter；**根目录文件每轮进 system prompt，带索引的子目录不进上下文直到被读**——这是一个非常聪明的上下文预算设计
- **没有默认的语义/向量索引**（要装 MemFS Search mod）；靠路径寻址 + 文件搜索
- **dreaming**（前身是 2025 年的 sleep-time compute）用后台子 agent 复盘会话、更新记忆，且**主 agent 不持编辑权**；记忆子 agent 用 **git worktree** 并发改记忆而不阻塞主 agent

「主 agent 不许改记忆、后台 agent 独占改写权」这个设计值得所有自建者抄：一个人格既对话又整理记忆，两个任务都会做坏。注意它是「agent 运行时」而非纯记忆库，迁移成本较高。

> ⚠️ **选型陷阱（必读）**：那个 25k star 的 `letta-ai/letta` 仓库**已经是退役的空壳**——README 明说 `archive` 分支存放的是已退役的 V1 API server，V1 文档被标为 "V1 SDK (legacy)"，最新 release 停在 2026-05-14、90 天只有 7 次提交。新代码在 [letta-ai/letta-code](https://github.com/letta-ai/letta-code)（TypeScript agent harness，约 3.8k star）。**如果你按 MemGPT 论文去找 Letta，拿到的是被退役的代码。** star 数在这个领域完全不是健康度信号。

**Zep / Graphiti**：技术含量最高的一个设计是**时序知识图谱**——它不覆盖旧事实，而是维护带时间的历史关系（Graphiti 里正是双时态：事件时间 + 摄入时间，边带 `valid_at` / `invalid_at`）。这让「三个月前他说喜欢 A，上周改成 B」这类问题可解，而纯向量检索在结构上做不到。

自报成绩【厂商自报】：DMR 基准 **94.8% vs MemGPT 93.4%**；LongMemEval 上准确率最高 **+18.5%**，同时延迟 **-90%**。代价是写入慢——独立测试记录 Graphiti 写入路径约 **35 秒**延迟，被标注为"设计固有"而非 bug【已复现】。在 5.1 的统一 harness 复跑里 Zep 得 **85.22%**，仅次于 EverMemOS。

**EverMemOS**：论文叙事最完整（engram 启发的三段生命周期），且是**目前被引用最多、也被审计得最狠**的系统——详见 5.1。

**MemOS / 记忆张量**：2026 年 7 月完成亿元级 Pre-A（华为哈勃、荣耀战投、商汤国香、深创投、和玉资本）【一手：[极客公园报道](https://www.geekpark.net/news/367645)】。路线是「系统层 MemOS + 模型层记忆原生基座（内部代号 Metis）」，即不满足于外挂，要把记忆写进训练范式。这是全球范围内少见的把记忆当**基座模型一等公民**的赌注。

技术上它的核心抽象是 **MemCube**——把记忆内容 + 元数据（provenance、version）封装成可组合、可迁移、可融合的单位，是**目前唯一明确给出「plaintext ↔ KV activation ↔ parameter」三种记忆迁移接口**的设计；配 **MemScheduler** 做异步摄入，本地版用 SQLite + FTS5 + 向量起步，自托管需 Neo4j + Qdrant。许可 Apache-2.0。

自报（跑在自家 OmniMemEval 上）【厂商自报】：LoCoMo **88.83** / LongMemEval **89.20** / BEAM-10M **56.75** / PersonaMem v2 **40.58**；另有"接入后平均任务完成率 36.63% → 50.87%"的自家 A/B。

**腾讯 Hy-Memory 2.0**（2026-10-16 发布）：**2026 下半年最值得关注的发布**，因为它是目前唯一把「模型 + 框架 + 应用」三层全部开源的记忆方案【一手：[IT之家](https://m.ithome.com/html/1014108.htm)】。

- **框架层**：负责**聊天 / 工作 / 代码**三类记忆的存储、更新与进化，SDK 接入。自称业界首个提出工作记忆与代码记忆的框架。
- **模型层**：**Hy-Memory-30A3B**，专为记忆场景训练，约 3B 激活参数，在 Mem0 / MemOS / Hy-Memory 三套框架上训练过。报宏观平均 55.49%，高于 Claude Opus 5 的 54.62%、DeepSeek V4.1 Flash 的 53.64%、Qwen3-30B-A3B 的 44.37%【厂商自报】。
- **应用层**：**MemHub**，本地记忆管理应用（CLI + Mac App），可导入各工具历史会话，以插件形式接入 **10 种 AI 工具**，其中包含 **DeepSeek Harness**、Cursor、Codex、Qwen Code、OpenCode、Hermes 等。

其自报基准（对比 Mem0 / MemOS / EverOS / OpenViking / RepoMemory / Simple RAG，四个 Benchmark 全部第一）【厂商自报】：

| 场景 | 基准 | 分数 | 对比 |
|---|---|---|---|
| 工作记忆 | MemoryArena（旅行规划 + 组合购物） | 55.31% | 领先次优 EverOS 10.2 个百分点 |
| 代码记忆 | CodeMemoryBench | 代码问答 64.2%、任务解决 35.6% | — |
| 代码记忆 | SWE-ContextBench | 任务解决 28.3% | MemOS / Mem0 为 25.3% |
| 聊天记忆 | LoCoMo | 72.6% | EverOS 71.9%，**每题 token 1,159 → 703（-39.3%）** |

**关于它的 LoCoMo 72.6% 怎么读**：这个数字落在统一 harness 复跑口径的 Mem0（64.20）与 MemOS（80.76）之间（见 5.1 表），量级自洽。但它与 EverMemOS 的 92.32% 差 20 个点，**不能**据此说 EverMemOS 造假——两者 harness 不同。正确的推论是：**同一基准上 20 个点的呈现差距，本身就说明跨 harness 比较无意义**（详见 5.1 的 Saturation 结论）。

**对本工作区的直接相关性**：MemHub 官方支持接入 DeepSeek Harness，意味着它的记忆层可以直接作为 DSH 的外部记忆后端来试。

### 4.2 研究前沿：五条主线

**主线 A：用 RL 学「怎么管记忆」**

共识是记忆操作（存/取/更新/丢弃/组装）不该靠启发式，该靠奖励信号学。

| 工作 | 关键点 |
|---|---|
| Memory-R1 (2508.19828) | Memory Manager 学 ADD/UPDATE/DELETE/NOOP，PPO/GRPO 训练；**仅用 152 条 QA 样本**就能训练，报 28% F1 提升【厂商自报】 |
| Mem-α (2509.25911) | 把记忆构建建模成 MDP 序列决策；**用约 3 万条训练、泛化到 40 万条规模（约 13×）** |
| MemAct (2510.12635) | 把"记忆"本身当成可学习的**编辑动作**（注意：网上有二手来源把它误标成 Memory-R1）；上下文用量 -51% |
| AgeMem (2601.01885) | 记忆操作做成工具动作（STORE/RETRIEVE/UPDATE/SUMMARIZE/DISCARD），三段式渐进 RL |
| **MemComposer** (2610.21091, 2026-10) | **最新一环**：不学"取什么"，而是学"**怎么组装**"——查当前 query 与候选，决定选哪些、选几个、怎么排序。ExPO（基于 GRPO）用任务成功反馈优化组装策略；τ²-bench 三个域上超过最强基线，同时记忆 token 用量分别降 16.9% / 4.9%【一手】 |

MemComposer 的方向值得重视：它指出「语义相似 ≠ 有用」，并且**学出来的策略能迁移到没见过的域、执行器和记忆库**。

**主线 B：时序分层巩固**

- **TiMem** (2601.02845)：Temporal Memory Tree，原始观察逐层抽象到 persona 表征，报 75.30% LoCoMo、76.88% LongMemEval-S，召回长度降 52.20%【厂商自报】
- **T-Mem** (2606.15405, EMNLP 2026 Main)：主张"记忆要**预期**而不是**归档**"，trigger-augmented 图记忆 + Scene/Horizon 级联。但**其已发布代码被独立审计证明与论文 Table 4 的级联不一致**，且构造阶段把测试 query 也作为 session 灌了进去（query-conditioned construction）【一手审计】
- **EverMemOS**：MemCell → MemScene 的时间有界聚类

共同点：**层级不是目的，时间锚定才是**。所有有效方案都在解决"把相对时间（昨天/上周）解析成绝对时间"这件事。

**主线 C：可审计双路径**

**ECHO** (2608.21755, 2026-08 初版 / 10 月修订) 是 2026 下半年架构上最务实的一篇：**快路径**捕获**不可变事件**并做多路召回，**异步 worker** 把经验巩固成**可修订状态**并重建派生索引；把「来源溯源 / 时间权威 / 回答实现」当作显式边界。报告 56.27% 准确率、98.04% source Hit@10、93.58% macro source Recall@5、19.54ms 检索延迟，比 Mem0 高 4.53 个百分点【厂商自报，作者自陈是"描述性聚合"而非逐题匹配评测】。

它的价值不在分数，而在**承认记忆有"不可变层"和"可修订层"两种语义**——这是工程上必须分开的。它也是少数默认**关闭**模型 rerank 的系统（追求可审计性）。

**主线 D：自进化 / 自改 harness**

**Reglos** (2611.06049, 2026-11-04) 是最新一篇，思路很特别：不只演记忆内容，还**让编码 agent 去改「把记忆变成上下文」的那段 harness**，并用一个**来自另一模型家族的 critic** 筛查补丁是否在"刷榜"（benchmark gaming）。三个系统同一骨干对比，超过 Mem0、MemOS、EverOS：PersonaMem-v2 / LongMemEval-S 上 61.3% / 84.0%（Qwen3.8-27B）、57.5% / 87.2%（GPT-5.6 Luna）【厂商自报】。

"用第二个模型家族的 critic 防止刷榜"这个设计，本身就是对第 5 节评测乱象的回应。

**主线 E：元学习记忆架构**

- **ALMA** (2602.07755)：用进化搜索 + LLM 交叉变异自动发现记忆架构，报在游戏环境里超过所有手工设计基线【单源】
- **MemEvolve** (2512.18746)：记忆架构的元进化，配套 EvolveLab 统一评测 12 个系统

方向判断：这是 3–5 年尺度的事，当前不具工程可用性，但它给了一个正确的哲学——**架构该被搜索，而不是被手搓**。

### 4.3 云厂商与大模型原生

| 提供方 | 形态 | 备注 |
|---|---|---|
| **AWS Bedrock AgentCore Memory** | 托管记忆服务（memory types / strategies 可配） | 2026 年 10 月起改为**按用量计费**（短期记忆）【一手：AWS What's New】 |
| **Azure AI Foundry memory** | 托管记忆服务 | 有独立的 memory usage 文档线 |
| **阿里云百炼 · 记忆库** | 托管长期记忆 | 三类记忆：**事实 / 画像 / 技能**；有"50+50"规则与 **180 天**保留期；2026-08-20 起计费 |
| **智谱 Memory Store** | 托管记忆 | 记忆是沙箱 **`/mnt/memory/`** 下的**文件** + **不可变版本记录与审计**——与 Letta MemFS 同源思路，但落在托管沙箱里 |
| **火山方舟** | 持久化记忆 | 产品线确认存在，命名为 **Dream**（离线整理）【单源】 |
| **OpenAI ChatGPT memory** | 消费端产品内建 | 用户可见的记忆条目；**没有对等的托管记忆 API** |
| **Anthropic Claude memory / projects** | 消费端产品内建 | 官方有"永不保存"红线；组织级关闭即全删 |
| **Google Gemini 个性化上下文** | 消费端产品内建 | 接 Gmail/搜索历史【未验证】 |

**一个关键的行业结构**：**消费端记忆（OpenAI/Anthropic/Google）与"托管记忆 API"是两条互不通的产品线**。前者的记忆锁在产品里、拿不出来；后者才是你能接进自己 agent 的。真正在卖记忆 API 的是 Mem0、Zep、Supermemory、AWS、Azure、阿里云百炼、智谱。

云厂商入场意味着**记忆正在从"库"变成"云服务原语"**。对自建团队的含义：如果需求只是"跨会话记住用户偏好"，用云服务比自己搭划算得多；只有需要治理、审计、私有化时才值得自建。

### 4.3.1 计费口径：TCO 曲线由它决定

三家的计费维度完全不同，直接比单价会得出错误结论【一手，来自各家官方定价页】：

| 系统 | 计费维度 | 含义 |
|---|---|---|
| **Zep** | 按**写入的 episode 字节**（检索、存储、用户数不计 credit） | 读多写少的场景极便宜；日志型高频写入会爆 |
| **Mem0** | 按 **adds + retrievals** 次数 | 读多写多都收费；免费额度 30 天 10k adds / 1k 检索 |
| **Letta** | 按**记忆仓库快照体积**（如 5 / 50 MiB 档） | git 历史不计入配额，但大文件会 |

选型时必须先算出你自己场景的 **写读比**，否则价格表无意义。

### 4.4 编码 Agent：文件即记忆（被严重低估的真相）

| 工具 | 显式记忆载体 | 自动记忆 | 加载方式 | 有向量库吗 |
|---|---|---|---|---|
| **Claude Code** | `CLAUDE.md` / `CLAUDE.local.md` / `.claude/rules/*.md`（可用 `AGENTS.md` 替代） | ✅ **auto memory**（Claude 自写，4 类：user/feedback/project/reference） | 全文注入 + `paths:` glob 按需 + `@path` 导入（深度 ≤4） | ❌ 无 |
| **Cursor** | `.cursor/rules/*.mdc`（frontmatter: `description`/`globs`/`alwaysApply`）+ User/Team Rules + `AGENTS.md` | ❌ **Memories 已于 v2.1.x 被移除** | 4 种触发：always / globs / description 智能匹配 / `@` 手动 | ❌ 无 |
| **GitHub Copilot** | `copilot-instructions.md`、`*.instructions.md`（path-specific）、`AGENTS.md`、agents/skills 目录 | ✅ **Copilot Memory**（仓库级 fact + 用户级 preference）+ **Copilot Dreaming** 后台整理 | 指令注入；记忆走服务端：citation 校验 + 投票排序 + **90 天 TTL** | ✅ 服务端（不开放） |
| **Codex** | `AGENTS.md`（可嵌套，最近的优先） | ❌ 无 | 注入文本 | ❌ 无 |
| **Aider** | `CONVENTIONS.md` + `--read` | ❌ 无 | 只读注入 + **prompt caching** 复用前缀 | ❌ 无 |
| **Cline** | `memory-bank/*.md`（5 个文件）+ `.clinerules/` | ❌ 不是内置功能，是"约定 + 自定义指令" | 模型自己按指令读写文件 | ❌ 无 |

**两个必须纠正的流行误解**：

1. **Cursor 的 Memories 是被官方*故意删除*的**。Cursor staff 在官方论坛明确回复：*"The Memories feature was **intentionally removed** starting from version 2.1.x. You can export your memories and move them into Rules … Your memories will be saved to an .mdc file."* 提问用户的总结更狠：*"they are almost no different than .mdc files"*【一手：[forum.cursor.com](https://forum.cursor.com/t/are-my-memories-gone/144057)】。**自动生成的扁平事实列表，在真实工程里很快退化成与手写规则重复、且更难审计的东西**——这是本领域最重要的产品级负面证据之一。
2. **Cline 的 "Memory Bank" 不是产品功能**，只是一套社区约定 + 自定义指令。

**Claude Code 的 auto memory 值得直接抄的三个设计**（官方文档细节密度最高，是事实标准）【一手：[docs](https://code.claude.com/docs/en/memory)】：

- **索引即过滤器**：记忆存在 `~/.claude/projects/<project>/memory/`，一个 topic 一个文件，`MEMORY.md` 是索引，**只有前 200 行或前 25 KB（先到者为准）每轮注入**；topic 文件不预加载，靠模型用 Read 工具按需读。每条新事实必须压成一行且"配得上占位"才能进索引——**这天然抑制了 memory bloat**，比任何衰减算法都管用。
- **harness 强制尺寸**：模型写完 `MEMORY.md`，harness 会量尺寸，接近上限就提醒压缩，**超上限直接报错要求重写索引**（超出部分下次加载被丢弃）。
- **诚实的边界**：`CLAUDE.md` 的建议上限是单文件 <200 行、**>4 MiB 直接跳过不加载**、按需加载文件有 per-file 字符上限（200K context → 40,000 字符）。而且官方自己承认：*"CLAUDE.md content is delivered as a user message after the system prompt, not as part of the system prompt itself … there's no guarantee of strict compliance"* ——**规则不是约束，是上下文**；要强制执行得用 `PreToolUse` hook。

**为什么这个"土办法"赢了**：可 diff、可 review、可版本控制、可多人协作、零检索延迟、零幻觉（内容是人写的）、成本为零。它牺牲的是自动演化——但这恰恰是很多人不想要的。

**工程结论**：如果你的场景是"团队约定 / 项目知识 / 编码规范"，文件式记忆 > 任何向量记忆系统。上向量库是过度工程。

---

## 5. 评测真相：为什么你看到的排名不可信

这一节是整份报告最重要的部分。**如果你只读一节，读这节。**

### 5.1 LoCoMo 审计：基准本身有病

LoCoMo 是这个领域的"事实标准"，几乎所有记忆系统都在上面报分。独立审计（[dial481/locomo-audit](https://github.com/dial481/locomo-audit)，镜像见 [lhl/agentic-memory](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/locomo-audit-readme.md)）的结论【一手】【已证伪/存疑】：

| 发现 | 细节 |
|---|---|
| **标准答案有错** | 1,540 题中 **99 题（6.4%）金标准答案是错的**；理论上限只有 **93.57%** |
| **分数超过天花板** | EverMemOS 单跳 95.96% > 该类别上限 95.72%；多跳 91.37% > 90.07% —— 数学上不可能，说明评测实现有问题 |
| **判决模型放水** | 故意给"含糊但切题"的错误答案，**62.81% 被判对** |
| **不是同一条件比较** | EverMemOS 用 2–3 次 LLM 调用 + 729 token CoT + agentic 检索；其它系统 1 次调用 + 简单 prompt |
| **token 成本声称虚高** | README 说 2,298 tokens/题，论文 Table 8 是 6,669（2.9 倍差）；真实降幅 67%，不是宣称的 89% |
| **复现失败** | 第三方复现得 **38.38%**，对应宣称 **92.32%**（EverMemOS issue #73） |
| **全上下文反超** | 用 GPT-4.1-mini 全上下文 + CoT prompt 得 **92.62% > EverMemOS 92.32%** |
| **22.5% 题目从未被评测** | 446 道对抗性（category 5）在所有公开结果里都没有评测 |

**正确的结论不是「分数是假的」，而是「分数没有区分力」**。

这一点必须说清楚，因为很多二手转述把它讲成"论文造假"。审计自己的**统一 harness 复跑**（数据取自 HuggingFace `EverMind-AI/EverMemOS_Eval_Results`，25 个已发表分数被逐项复现一致）显示，这些数字在**同一口径内是可复现的**【已复现】：

| 系统 | LoCoMo 总体（原始） | 按修正答案调整后 | 单跳 | 多跳 | 时序 | 开放域 |
|---|---|---|---|---|---|---|
| **EverMemOS** | 92.32% | 92.86% | 95.96% | 91.37% | 89.82% | 71.53% |
| **Zep** | 85.22% | 85.74% | 90.80% | 81.21% | 77.47% | 73.96% |
| **MemOS** | 80.76% | 81.32% | 85.30% | 78.96% | 75.29% | 64.58% |
| **MemU** | 66.67% | 66.52% | 74.83% | 72.58% | 43.82% | 54.17% |
| **Mem0** | 64.20% | 64.72% | 68.93% | 62.06% | 58.15% | 49.31% |

所以真正的问题是三个「饱和」：

1. **天花板饱和**：理论最高只有 93.57%（6.4% 答案错误），而第一名报 92.32%——**已经贴到天花板了**，再高的分数只可能来自给错答判对（这也解释了为何有的数字击穿类别上限）。
2. **判别力饱和**：在 6.4% 答案错误 + 每类样本 96–841（8.8 倍不均衡）下，Wilson 95% 置信区间显示 **56% 的相邻系统 per-category 比较统计上不可区分**。开放域子集只有 96 题，**需要 15 个点以上的差距**才能区分两个系统。换句话说：大家排的那些 1–3 点的名次，是噪声。
3. **基线饱和**：full-context + CoT prompt 拿 92.62%，**高于第一名**。当"全塞进去"就能打平 SOTA，架构差异就被淹没在 prompt 差异里了。

另外要注意一个校准点：第三方复现出 **38.38% vs 宣称 92.32%**（[EverMemOS#73](https://github.com/EverMind-AI/EverMemOS/issues/73)）这件事，只说明**复现门槛高、协议脆弱**，不能单独证明造假——因为审计的统一 harness 复跑是能对上 92.32% 的。这两条要一起读，别只截一半。

**对读者的实际含义**：如果"把所有历史塞进上下文 + 一个好的 CoT prompt"就能打平 SOTA 记忆系统，那么这些系统的存在价值就必须重新论证——不是"能不能记住"，而是**能不能更便宜、更可控、更可审计地记住**。（在 ~9K token 规模的 LoCoMo 上是这样；到 1M–10M token 就完全不是这样了，见 5.4 的 RULER / BEAM。）

#### 5.1.1 唯一的公开互撕：Zep vs Mem0（读一遍就懂整行的规矩）

这是本领域**唯一一次**厂商之间把方法论问题公开摆到台面上互相核对，也是理解"为什么数字不可比"最好的案例【一手，见存档全文】：

1. Zep 论文报 LoCoMo **84%**。
2. Mem0 的 CTO 在 `getzep/zep-papers` **issue #5** 公开按其论文协议重跑，得 **58.44% ± 0.20**（10 次），并指出三处问题：
   - **分子/分母口径**：分子里含 adversarial 类的正确数，分母却**排除**了 adversarial 类 → 虚高约 **25.56 个百分点**
   - 改了 `system_prompt` 与检索 `TEMPLATE`，与其他基线条件不一致（"rig evaluation"）
   - **只跑单次**、不出方差，而 Mem0 自己报的是 10 次均值
3. Zep CEO 公开回复：**承认算错**，更正为 **75.14% ± 0.17（10 次运行）**，并主张"Zep 领先 Mem0 约 10%"；同时反驳其余指控（prompt 差异合理、`created_at` 字段 2024-05 就有、搜索被串行执行导致延迟被冤枉）。
4. 双方共识的结论：Zep 建议*"evaluate Mem0 using the LongMemEval benchmark, which avoids the critical flaws we identified in LoCoMo"*。

存档：[issue #5 全文存档](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md)

这个案例给出三条可直接套用的纪律：**① 必须问清分子分母各包含哪些类别；② 必须问 prompt/template 是否与基线一致；③ 必须问跑了几次、方差多大。** 三者任意一项不符，分数就不可比。

### 5.2 T-Mem：论文与代码不一致

EMNLP 2026 Main 的 T-Mem，其 Table 4 声称 74.81%（去掉 Horizon 掉到 62.34%，再去掉 Scene 到 52.62%）。独立审计（[garrytan/gbrain 方法审计](https://github.com/garrytan/gbrain/blob/0832f9fede107b445f5df24a2b8615dfc9c744a8/docs/research/t-mem-2026-09-24/method-audit.md)，审计日 2026-09-24）发现【一手】：

- 发布的代码里**根本没有实现论文声称的共享层级级联**：`eval_locomo_plus.sh` 直接 stage5 → stage8，跳过了 stage6（item-trigger union / cosine gate）
- RRF 平滑参数代码默认 30，论文写 60
- reranker 配置了但从未被调用
- **构造阶段把测试 query 当成一个 session 灌进记忆**，因此 query 会影响边界切分、摘要、trigger 和检索——这不是"标准答案泄漏"，但**无法证明"预先冻结的记忆库"的效果**

这条给所有读论文的人一个教训：**"开源了"不等于"可复现"**。

### 5.3 唯一在做独立复现的项目：Agent Memory Almanac

[The Agent Memory Almanac](https://github.com/ArdurAI/agent-memory-almanac) 是少数**在跑之前冻结方法论、并把 raw JSON 全部公开**的项目。截至 2026-07 版，其实测结果（LoCoMo open track，开放模型赛道）【已复现】：

| 系统 | Answerable | Overall |
|---|---|---|
| **basic-memory** | **0.335** | **0.457** |
| obsidian（当作记忆用） | 0.309 | 0.440 |
| naive-rag（及格线） | 0.300 | 0.433 |
| plainfile | 0.249 | 0.397 |
| no-memory（金丝雀） | 0.000 | 0.223 |

注意三件事：

1. **唯一"跨过 naive-RAG 及格线"的，是一个纯文件式工具（Basic Memory）**，只领先 3.5 个点。所有重量级框架（Mem0/Letta/Graphiti/Cognee/MemOS…）的主赛道结果**当时还全部 pending**（说是撞上 provider 额度上限）。
2. **no-memory 得 0.000 answerable** —— 这证明基准本身不泄漏，是个干净的金丝雀。反过来说，任何系统如果在 answerable 上拿不到显著高于 0 的分数，就是没起作用。
3. 该项目同时公布了**冒烟测试抓到的真 bug**【已复现】：Honcho 的 Redis 缓存会返回已删除 workspace 的结果直到 TTL 过期；OpenMemory 的 `delete_all` 删了 DB 行但没清进程内查询缓存；mcp-knowledge-graph 在没有项目标记时静默使用全局共享存储；Memori 在配置了本地 DB 的情况下**仍然向云端 POST**。这些才是选型时真正该看的。

> 该项目的独立性声明：ArdurAI 参与 Honcho 开发，已披露；缓解措施是同一 harness、方法论预先冻结、raw data 全公开。即便如此，仍属**单一团队**的复现，应结合 5.1 的 LoCoMo 审计一起看。

### 5.4 基准清单：别用错尺子

| 基准 | 链接 | 测什么 | 规模 / 关键局限 |
|---|---|---|---|
| **LoCoMo** | [2402.17753](https://arxiv.org/abs/2402.17753) | 长对话记忆：QA、事件摘要、多模态生成 | 每段约 300 turns / ~9K tokens / ≤35 sessions；**6.4% 答案错误、22.5% 题目从未被评测**（见 5.1） |
| **LongMemEval / -S** | [2410.10813](https://arxiv.org/abs/2410.10813) | 五项：信息抽取、多会话推理、时序推理、**知识更新**、拒答（abstention） | 500 题；商业助手与长上下文模型在此上掉约 30 个点；abstention 项对 judge 敏感 |
| **MemoryAgentBench** | [2507.05257](https://arxiv.org/abs/2507.05257)（v4 2026-06-28） | 四项能力：准确检索、**测试时学习**、长程理解、**选择性遗忘** | 由长上下文数据集改造为增量多轮形式；结论是"现有方法没有任何一个同时掌握四项" |
| **MemBench** | [2506.21605](https://arxiv.org/abs/2506.21605) | 记忆层级（事实 vs 反思）× 交互场景（参与 vs 观察） | 三个维度：effectiveness / efficiency / capacity |
| **PrefEval** | [2502.09597](https://arxiv.org/abs/2502.09597) | 推断、记住、遵守用户偏好 | 3000 条标注对，20 主题，上下文至 100k；**零样本下 10 轮（~3k token）偏好遵循率即跌破 10%** |
| **PersonaMem / v2** | [2504.14225](https://arxiv.org/abs/2504.14225) | 动态用户画像：内化特质、跟踪演化 | 180+ 模拟用户，每段 ≤60 sessions；GPT-4.1/o4-mini/GPT-4.5 总体仅约 50% |
| **BEAM / LIGHT** | [2510.27246](https://arxiv.org/abs/2510.27246) | 长叙事一致性下的记忆 | 100 段对话 / 2000 题，单段可至 **10M token**；测"能吃多长"多于测记忆架构 |
| **MEMORYBENCH** | [2510.17281](https://arxiv.org/abs/2510.17281) | 记忆 + 持续学习 | 直指灾难性遗忘——新记忆如何影响旧知识 |
| **PlatformOps-Mem**（Almanac 自建） | [开源 harness](https://github.com/ArdurAI/agent-memory-almanac) | 运维场景：故障连续性、状态变更、runbook 召回、跨项目隔离 | 非通用基准，但对工程选型最贴近 |

> **两个纠错**：① 有些中文二手汇总把 MemoryAgentBench 的第四项能力写成"冲突消解（Conflict Resolution）"，**原文（v4）是"选择性遗忘（selective forgetting）"** —— 已对上 arXiv 摘要。② 这些基准自己的样本量在统计上都不足以支撑"谁比谁高 1–3 点"的结论。

**没有基准测「三个月后记忆是否还正确」**。这是当前评测最大的空白，也是生产环境最常见的失败模式。

### 5.5 读数字的六条纪律

**先看一个荒谬的对照**：在同一年，至少三套系统都宣称自己在 LoCoMo 上是 SOTA——**Mem0 报 92.5、MemOS 报 88.83、TiMem 报 75.30、Hy Memory 报 72.6、统一 harness 复跑里 Mem0 是 64.20**。同一基准、五组数字、跨度 28 个点。它们**全都是"真的"**，只是 judge 模型、检索预算（top_k）、是否单轮、是否只算部分类别、跑了几次，处处不同。

所以真正要养成的习惯不是"背分数"，而是下面六条：

1. **看到百分比先问三件事**：哪个基准？什么模型做 reader？几次 LLM 调用？
2. **区分 Answerable 与 Overall**：前者只统计"有答案的题"，天然偏高。
3. **看判决模型**：LLM-as-judge 的放水率可达 62.81%（5.1）。
4. **算每题的 token 与延迟成本**：ECHO 报 19.54ms 检索延迟是罕见的透明数字。
5. **查有没有第三方复现**：只有【厂商自报】的一律当宣传材料。
6. **找 issue 区**：复现失败通常先出现在 issue 里（EverMemOS #73）。

---

## 6. 2026 年的八个趋势

| # | 趋势 | 证据 |
|---|---|---|
| 1 | **记忆从"检索问题"变成"文件系统/数据库问题"** | Letta **MemFS**（git 仓库投影成 checkout）、智谱 Memory Store（沙箱 `/mnt/memory/` 文件 + 不可变版本审计）、Memori 的 SQL 表、MemOS 的 MemCube。共同点不是召回率，而是**可检查、可 diff、可回滚、可审计**——这才是企业采购的真实理由 |
| 2 | **从"存"到"管"**：RL 学记忆的取舍与组装 | Memory-R1、Mem-α、MemAct、**MemComposer**（学"怎么组装"） |
| 3 | **"后台巩固"成为标配，且命名趋同** | Letta **dreaming**（源于 sleep-time compute）、Supermemory **dreaming**、火山方舟 **Dream**、Zep **Observations**、Mem0 **temporal reasoning pass**。本质都是**把写入从请求路径挪到离线路径**，顺带解决"记忆越攒越乱" |
| 4 | **时序建模成为分水岭** | Zep bi-temporal + 边失效、Mem0 ADD-only + temporal pass、TiMem 时间树、T-Mem Scene/Horizon、EverMemOS Foresight |
| 5 | **双语义分层：不可变证据 + 可修订状态** | **ECHO** 的快路径/异步巩固；Letta 用 git 天然提供版本与回滚 |
| 6 | **记忆进入模型训练** | 记忆张量 Metis（记忆原生基座）、腾讯 Hy-Memory-30A3B（记忆专用模型）、Self-Consolidation（文本经验蒸馏成参数） |
| 7 | **自进化与防刷榜同时出现** | **Reglos** 用第二模型家族做 critic 拦截 benchmark gaming |
| 8 | **云端原语化 + 计费口径分化** | AWS AgentCore Memory 按量计费、阿里云百炼记忆库、智谱 memory-stores、Mem0/Zep Cloud |

另有三条"逆流"需要记住：
- **长上下文在吃掉一部分记忆需求**（全上下文 92.62% > EverMemOS 92.32%）。记忆系统的价值必须重新表述为**成本、延迟、可审计、可控遗忘**，而不是"模型记不住"。但这条只在 ~9K token 规模成立：RULER 实测声称支持 ≥32K 的 17 个模型里**只有一半**能在 32K 维持可接受性能；BEAM 的 10M token 对话上，1M 上下文模型仍随对话变长持续退化。
- **图结构的证据被自己的作者削弱**。HippoRAG 2 的论文自述图增强方法"在更基础的事实记忆任务上明显低于标准 RAG"；2026 年的系统评测还发现 **retrieval-generation gap**——检索指标提升并不成比例提升生成质量（[2606.25656](https://arxiv.org/abs/2606.25656)）。结论不是"图没用"，而是**图只在多跳/时序/全局聚合三类查询上不可替代，且成本高一个量级**，应当混合路由而非全局上图。
- **文件式记忆在工程上仍在赢**（5.3 里唯一过及格线的工具是文件式）。

---

## 7. 选型：按场景，不按排名

```
你的记忆需求是……
├─ 团队约定 / 编码规范 / 项目知识？
│   └─ 【文件式】CLAUDE.md / AGENTS.md / Memory Bank。别上向量库。
├─ 要最快接进现有 app、接受托管？
│   └─ Mem0 Platform / Supermemory（add/search 两原语 + 成熟 SDK）
├─ 需要"事实随时间演化、可 point-in-time 查询"？
│   └─ Zep / Graphiti（唯一把 bi-temporal + 边失效做成核心抽象）
├─ 想让 agent 像程序员一样维护自己的记忆文件？
│   └─ Letta MemFS（git 版本化）/ 智谱 Memory Store（不可变版本 + 审计）
├─ 必须完全私有化、数据不出内网？
│   └─ Mem0 OSS / MemOS 自托管 / Memobase / TiMem（注意运维前提：MemOS 需 Neo4j + Qdrant）
├─ 已有 Postgres、不想引入新存储？
│   └─ Memori / LangMem + AsyncPostgresStore（记忆就是表）
├─ 中文用户画像、要结构化槽位而非 gist？
│   └─ Memobase / 阿里云百炼记忆库
├─ 已在 AWS / Azure / 阿里 / 智谱生态内？
│   └─ 对应云厂托管记忆（鉴权、VPC、计费、合规一体化）
├─ 需要可审计、可脱敏、多 agent 共享？
│   └─ 智谱 Memory Store / Zep Enterprise
└─ 只是想在基准上刷分？
    └─ 先读第 5 节，你大概率在优化一个坏的指标。
```

**三条反选型建议**：
- 别在还没有 1,000 条真实检索 trace 的时候上 RL 记忆管理。
- 别在没有明确"忘什么"的策略前上线任何自动写入——memory bloat 是不可逆的。
- 别用 LoCoMo 分数做技术选型的唯一依据（5.1）。

---

## 8. 落地工程清单

### 8.1 上线前必须有的九件事

1. **不可变证据层**：原始对话/事件永不修改，只追加。所有派生记忆可追溯到它。
2. **时间戳写进检索结果**：最便宜的时序能力升级（见 TL;DR 第 5 条，实测 +37 点）。
3. **相对时间解析**：检索前把"昨天/上周/上个月"解析成绝对日期，否则时序问题必败。
4. **冲突不覆盖**：新事实与旧事实并存，带 `valid_at` / 证据权重；不要"最新覆盖"。
5. **主动遗忘策略**：TTL、重要性衰减、或按冲突消解——三选一，不能没有。
6. **多租户隔离**：按 user/workspace 硬隔离，别指望查询条件能兜住（见 5.3 的 mcp-knowledge-graph 全局存储 bug）。
7. **可观测性**：记录每次检索的候选集、选中集、被丢弃的干扰项、后续结果。这是将来做 RL 或调参的唯一燃料。
8. **合规红线写进代码而不是文档**：参照各家的做法——Anthropic 明确列出"永不保存"的数据类型并默认屏蔽敏感主题；Azure 用 `user_profile_details` 让开发者用自然语言**排除**敏感字段；OpenAI 对受监管 workspace **默认关闭记忆**。**记忆是唯一一个"写错了会永久留存"的组件，默认值应当是"不记"。**
9. **退出与删除路径**：能一键导出全部记忆、一键全删（含派生摘要与索引）。很多系统只能删原始条目，删不掉已经蒸馏进去的画像——这是采购时最常被忽略的一问。

### 8.2 已知的坑（每条都有据可查）

> 格式：**症状 → 证据 → 对策**。这些都是真实 issue / 实测，不是推测。

**P1 · 你按 star 选型，拿到的是退役代码**
按论文/教程接 Letta V1 server，发现 release 停在半年前、文档标 legacy。
证据：letta README *"The `archive` branch contains the retired Letta V1 API server"*，新代码在 `letta-ai/letta-code`。
对策：选型第一步读 README 第一段 + 看**最新 release 日期** + 数 90 天提交，不看 star。

**P2 · 归档/停更不体现在任何自动信号上**
指着文档说"还在维护"，半年后发现作者早已换项目。
证据：AutoGen README 写 *"Project archived and no longer maintained"*，但 GitHub API 仍返回 `archived: false`、最新 release 停在 2025-09-30；memobase 停在 `v0.0.42` 并在推继任项目 Acontext；Memary 最后提交 2024-10 且要求 Python ≤3.11.9。
对策：健康度只看四件事——**最新 release 日期（不是 push）、90 天提交数、版本号是否到 1.0、README 有没有 "next project"**。

**P3 · 许可证元数据会骗人**
证据：basic-memory 是 **AGPL-3.0**（商用要注意）；AutoGen 根 `LICENSE` 实测为 **CC-BY-4.0**。
对策：读根 LICENSE 原文，别信 GitHub 侧栏徽章。

**P4 · 只追加 = 冲突永不消解**（Mem0 v2 的架构性缺陷）
先说"我叫 Alice"，再说"我叫 Bob"，两条并存，检索随机返回一个。
证据：[mem0ai/mem0#4904](https://github.com/mem0ai/mem0/issues/4904)（2026-04-20）—— v2 抽取 prompt *"instructs the LLM to skip memories that are semantically equivalent … but says nothing about contradictions"*，抽取后**唯一的去重是 MD5 精确哈希**，`get_all()` 返回 2 条而期望 1 条。
对策：schema 化 slot + `superseded_by`；离线 consolidate；**别指望"更聪明的抽取 prompt"**。

**P5 · 候选池太小 → 召回噪声直接变成错误写入**
记忆库到几十上百条后，本该 UPDATE 的变成重复 ADD。
证据：[mem0ai/mem0#4705](https://github.com/mem0ai/mem0/pull/4705)（2026-04）—— `Memory.add()` 的候选检索 **`limit` 硬编码 5**；用 72 条运营记忆即复现：*"With `limit=5`, a short status update like 'ticket 118397 is fixed' could not find the correct existing memory in candidates, leading to duplicate ADDs."* 调到 20 后正常。
对策：候选池按库规模动态放大（ANN + 精确重排）；把这类 limit 参数当**必调项**。

**P6 · memory bloat 会变成"整理税"，且税单落在最贵的时刻**
记忆索引长期顶在上限，每次写入都要中断当前任务去手删旧条目。
证据：[anthropics/claude-code#83114](https://github.com/anthropics/claude-code/issues/83114)（2026-08-01，open）—— 单项目 **1,200+ 记忆文件 / ~26 MB**，`MEMORY.md` 索引"卡在约 17 KB 预算上数周"，峰值每天新增 8–10 条。作者贴出会话原话：*"MEMORY.md went 55 bytes over cap — trimming my own line."* —— **为了 55 个字节中断产品任务**，16 天内手工压缩 9 次。
对策：**索引淘汰必须是 harness 的职责，不是模型的职责**。自建系统把 TTL / 归档做成后台任务。

**P7 · 错误固化 → 级联污染，传染给后续所有会话**
证据：[anthropics/claude-code#23769](https://github.com/anthropics/claude-code/issues/23769)（2026-02-06）—— A 会话只读了 10 个相关文件中的 1 个就写总结 → B 会话开机先读 `MEMORY.md` 被锚定 → 给出与项目文档矛盾的答案 → 用户花 token 纠正 → B 又把新的半截理解写回记忆 → 循环。同帖记录的连带退化：*pattern matching instead of understanding*、*dropping CLAUDE.md rules*、*making up answers instead of reading existing files*。
对策：① 写入要求**引用来源文件**；② 读取时回查来源是否仍有效（Copilot 用 citation 机制）；③ 保留人工抹除通道。

**P8 · 孤儿记忆：写了很多，从来没被读回来**
证据：[anthropics/claude-code#24474](https://github.com/anthropics/claude-code/issues/24474)（2026-02-09）—— 模型在 memory 目录建了一堆 md，但只有 `MEMORY.md` 会被自动加载，其余 *"have never actually read them back — they're dead weight"*。
对策：① 任何记忆子系统必须有明确的**加载契约**，并让模型知道；② 定期统计"从未被召回的 memory"占比；③ 索引条目可反查。

**P9 · 动态记忆会反复打掉 prompt cache**
记忆块一更新，那一轮 token 成本与延迟明显跳升。
证据：[Letta 论坛 #149](https://forum.letta.com/t/breaking-prompt-caching/149)（2025-12）—— 官方承认 *"memory block edits only invalidate the cache for that single turn"*，给出三条缓解：sleeptime agents 异步改、批量改、低价值信息放 archival（不进 context）。
对策：把"稳定前缀"（系统提示 + 常驻索引）与"易变部分"（本轮召回）分开排列；写入尽量离线。

**P10 · 缓存与删除不一致 / 静默全局存储 / 声称本地却连云**
证据（独立冒烟测试，均已报给上游）：Honcho 的 Redis 缓存会在 TTL 内返回**已删除** workspace 的结果；OpenMemory 的 `delete_all` 删了 DB 行但没清进程内查询缓存；mcp-knowledge-graph 在没有项目标记时**静默使用全局共享存储**；Memori 在配置了本地 DB 的情况下**仍然向云端 POST**。
对策：删完立刻验证读；多租户用硬隔离而非查询条件；本地优先的系统要抓一次网络包确认。

**P11 · 记忆漂移与「破坏性去语境化」**
证据：Agent Drift（[2601.04170](https://arxiv.org/abs/2601.04170)）量化了长时运行后的行为退化；E-mem（[2601.21714](https://arxiv.org/abs/2601.21714)）指出预抽取把序列依赖压进固定结构会割裂上下文完整性。
对策：保留原始证据层，派生层可重建。

**P12 · 合规与删除**
证据：AWS 官方提示记忆事件的 metadata **不加密**；多数系统能删原始条目，但蒸馏出的画像/摘要仍在（见 8.1 第 9 条）。
对策：默认不记；敏感字段显式排除；提供导出 + 全删（含派生）。

**社区里那个不太好听但重要的反对意见**

HN 上对"通用记忆"的批评相当有代表性（[讨论](https://hn.nuxt.dev/item/47914367)）：

> *"Every time I've used any memory system, the agent gets distracted from the current tasks based on previous conversations … often commingling unrelated projects … I've stopped trying to achieve general 'memory'. I just ask the agent to thoroughly, but concisely, document each project."*
> *"Basically, I think memory makes agents dumber and less useful."*

同帖的反驳也很到位：*"You're describing flat memory … every old fact has the same weight as the current one. That's a salience problem."*

**这条争论的工程含义**：问题不在"该不该有记忆"，而在**有没有显著性（salience）**。一个所有旧事实权重相同的扁平记忆库，确实会让 agent 变笨——这正是 P6/P7 的根因。

### 8.3 最小可行记忆系统（MVP 分三阶段）

不要一上来就上图数据库 + RL。按阶段推进，每阶段都能独立产生价值：

**阶段一：文件 + 时间戳（1–2 天，够用很久）**

- 一个 `MEMORY.md` 或按主题分文件的目录，人可读、可 diff、可 review
- 每条记忆**带绝对时间戳**（这是 5.3 实测 +37 点的那个改动）
- 检索 = 全文搜索 + 最近 N 条 + 当前任务相关文件全量注入
- 写入 = 由 agent 用普通文件工具写，或人工维护

这一个阶段就能覆盖 80% 的"团队知识 / 项目约定 / 编码规范"需求。**先验证它不够，再加复杂度。**

**阶段二：不可变证据层 + 派生状态（1–2 周）**

- 原始对话/事件 append-only 落库（永不修改）
- 派生层（事实、画像、摘要）可重建——因为能追溯回证据
- 写入挪到离线（异步任务 / 空闲时巩固），不阻塞主链路
- 加冲突并存（`valid_at`），不做"最新覆盖"
- 此时再引入向量检索，且必须**多路融合**（语义 + 关键词 + 时间 + 实体），不要单靠 embedding

**阶段三：评测与迭代（持续）**

- 用你自己的 200–500 条真实问答做**私有基准**（比 LoCoMo 可信得多）
- 记录检索 trace：候选集、选中集、丢弃项、最终是否正确
- 有了 1,000+ 条带标签的 trace 之后，才考虑学出来的策略（MemComposer 那一类）
- 每次改记忆策略，跑私有基准 + 用 full-context 做同口径对照

**关键提醒**：`AGENTS.md` / `CLAUDE.md` 这类文件本身就是阶段一的产物，它们能赢是因为**内容是人写的、零幻觉、零延迟、可版本控制**。别用"AI 记忆"去替换一个本来就不该自动化的东西。

---

## 9. 结论：什么叫"最先进"

按不同标准，"最先进"是不同答案：

- **按学术叙事完整性**：EverMemOS（但分数被审计质疑）、ECHO（架构最务实）
- **按架构先进性（2026 年的真实共识）**：**Letta MemFS** 与**智谱 Memory Store**——把记忆做成"agent 能用普通工具读写、可 diff、可回滚、可审计"的持久介质，而不是一个相似度黑盒
- **按生产采用度**：Mem0（生态最广、集成最多）、Zep/Graphiti（时序正确性最强）、Letta（agent 原生）
- **按中国产业落地**：MemOS/记忆张量（系统层 + 基座模型赌注）、腾讯 Hy-Memory 2.0（三层全开源、补 working/code memory）、阿里云百炼记忆库（云托管）
- **按工程性价比**：文件式记忆 + 时间戳内联 + 全上下文兜底
- **按未来方向**：RL 学记忆组装（MemComposer）+ 记忆写进训练（Metis、Hy-Memory-30A3B）

**但如果只能给一个判断**：

> 2026 年的 Agent 记忆领域，**架构已经不是瓶颈，评测才是**。真正的架构共识已经形成——记忆是一个 **agent 可读写、可版本化、可审计的持久介质**，写入挪到离线（dreaming/巩固），时间维度是一等公民。而真正卡住所有人的不是"怎么存记忆"，而是"我们无法可靠地说出哪个记忆系统更好"：同一个 LoCoMo，五组数字跨度 28 个点，全都"是真的"。在基准被修好之前，任何排名都应当被当作营销材料而不是技术结论。

最先进的做法，反而是最保守的那一套：**不可变证据层 + 时间戳内联 + 多路召回 + 显式遗忘 + 完整 trace 记录**。这套东西不新，但它能让你在自己的数据上迭代，而不是在别人的榜单上迷失。

---

## 10. 命名与编号陷阱（引用前必查）

这个领域名字撞车严重，二手文章经常张冠李戴。以下是核实过的对照表【一手】：

| 容易混淆 | 正确情况 |
|---|---|
| **MemOS** vs **MemoryOS** | 两个不同工作。MemOS = [2507.03724](https://arxiv.org/abs/2507.03724)《MemOS: A Memory OS for AI System》（MemTensor 出品，MemCube 抽象）；MemoryOS = [2506.06326](https://arxiv.org/abs/2506.06326)《Memory OS of AI Agent》（BAI-LAB，短/中/长三级存储） |
| **EverMemOS** vs **EverOS** | 多篇论文（Reglos、Hy Memory 对比表）里写作 "EverOS"，指的都是 EverMind 的同一套系统 |
| **Memory-R1** 编号 | 是 [2508.19828](https://arxiv.org/abs/2508.19828)。有二手来源误标为 2510.12635——那是 **MemAct**《Memory as Action》 |
| **HippoRAG 2** | 编号 [2502.14802](https://arxiv.org/abs/2502.14802)，但 arXiv 标题是《From RAG to Memory: Non-Parametric Continual Learning for LLMs》，**不含 "HippoRAG 2"** |
| **SeCom / MemGAS / Nemori** | 都是**方法名**，不在 arXiv 标题里（分别是 2502.05589 / 2505.19549 / 2508.03341）。Nemori 的 v4 标题已改为《What Deserves Memory: Adaptive Memory Distillation for LLM Agents》 |
| **GraphRAG 的"提升 X%"** | 不存在可信的单一准确率数字。它的评估是 comprehensiveness / diversity 的 LLM-judge win rate，任何"GraphRAG 准确率提升 X%"的说法都不可信 |
| **综述 2512.13564** | 编号与标题完全正确：47 位作者，2025-12-15 首发，v2 2026-01-13 |

---

## 11. 主要来源

**综述与框架**
- [Memory in the Age of AI Agents, arXiv:2512.13564](https://arxiv.org/abs/2512.13564)（2025-12-15，v2 2026-01-13）
- [Agent Memory Atlas](https://github.com/neoneye/agent-memory-atlas)
- [The Agent Memory Almanac](https://github.com/ArdurAI/agent-memory-almanac) · [published-vs-reproduced](https://github.com/ArdurAI/agent-memory-almanac/blob/main/published-vs-reproduced.md) · [Edition 2026-07](https://github.com/ArdurAI/agent-memory-almanac/blob/main/editions/2026-07.md)

**系统论文**
- [EverMemOS: arXiv:2601.02163](https://arxiv.org/abs/2601.02163)（2026-01-05）
- [ECHO: arXiv:2608.21755](https://arxiv.org/abs/2608.21755)（2026-08-22，v2 2026-10-20）
- [MemComposer: arXiv:2610.21091](https://arxiv.org/abs/2610.21091)（2026-10-15）
- [Reglos: arXiv:2611.06049](https://arxiv.org/abs/2611.06049)（2026-11-04）
- [T-Mem: arXiv:2606.15405](https://arxiv.org/abs/2606.15405)（EMNLP 2026 Main）

**审计与批评**
- [LoCoMo Benchmark Audit](https://github.com/dial481/locomo-audit) · [镜像](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/locomo-audit-readme.md)
- [T-Mem Table 4 方法审计](https://github.com/garrytan/gbrain/blob/0832f9fede107b445f5df24a2b8615dfc9c744a8/docs/research/t-mem-2026-09-24/method-audit.md)

**商业产品官方文档**
- Mem0：[平台图记忆](https://docs.mem0.ai/platform/features/graph-memory) · [评测页](https://docs.mem0.ai/core-concepts/memory-evaluation) · [OSS 概览](https://docs.mem0.ai/open-source/overview)
- Zep：[总览](https://help.getzep.com/overview) · [Graphiti 概览](https://help.getzep.com/graphiti/getting-started/overview) · [Graphiti 仓库](https://github.com/getzep/graphiti)
- Letta：[文档](https://docs.letta.com/) · [MemFS](https://docs.letta.com/concepts/memfs) · [Memory & dreaming](https://docs.letta.com/configuration/memory) · [Sleep-time Compute 博客](https://www.letta.com/blog/sleep-time-compute) · [论文 arXiv:2504.13171](https://arxiv.org/abs/2504.13171)
- Supermemory：[How it works](https://supermemory.ai/docs/concepts/how-it-works) · [Graph memory](https://supermemory.ai/docs/concepts/graph-memory)
- MemOS：[仓库](https://github.com/MemTensor/MemOS) · [文档](https://memos-docs.openmem.net/) · [OmniMemEval](https://github.com/MemTensor/OmniMemEval)
- 腾讯 Hy Memory：[仓库](https://github.com/Tencent-Hunyuan/Hy-Memory) · [模型权重](https://huggingface.co/tencent/Hy-Memory-30B-A3B)

**产业与新闻**
- [记忆张量 MemTensor 亿元 Pre-A（极客公园，2026-07-20）](https://www.geekpark.net/news/367645)
- [腾讯 Hy Memory 2.0 发布开源（IT之家，2026-10-16）](https://m.ithome.com/html/1014108.htm)
- [AWS AgentCore Memory 按用量计费（2026-10）](https://aws.amazon.com/es/about-aws/whats-new/2026/10/agentcore-memory-consumption-based-pricing/)
- [Claude Code 记忆机制官方文档](https://code.claude.com/docs/en/memory)

**厂商互撕原始记录**
- [getzep/zep-papers issue #5 全文存档](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md)

---

## 12. 已知局限（诚实清单）

本报告**没有**验证成功、因此**没有**展开断言的部分：

1. **Google Gemini 个性化上下文**：官方 help/blog 页面均被反爬，只拿到标题。机制与设置项细节未验证。
2. **Anthropic Claude API 的 memory tool**：文档存在但跨域重定向拦截，正文未读。
3. **火山方舟持久化记忆 / Dream**：只返回导航壳，仅确认产品线存在。
4. **各家云厂商的记忆基准分数**：Letta 及所有云厂均无公开的记忆基准数字。
5. **star / 版本 / 提交时间类数字**：均为 **2026-11-06** 通过 GitHub API 实测，会随时间失效，引用须注明时点。
6. **多模态记忆基准**（ScreenshotVQA、Mem-Gallery 类）与**中文原生基准**未覆盖。

---

## 13. 配套分面调研

本报告由三份并行分面调研汇总而成，原始素材（含更长的对比表、逐系统详述、未验证清单）在同目录：

| 文件 | 内容 |
|---|---|
| [`facet-academic.md`](facet-academic.md) | 学术前沿与基准评测：架构流派、arXiv 编号勘误、LoCoMo 审计、三大争议、时间线 |
| [`facet-commercial.md`](facet-commercial.md) | 商业产品与托管 API：17 系统结构化总表、计费口径、各家官方定价、未验证清单 |
| [`facet-opensource.md`](facet-opensource.md) | 开源选型与工程实践：GitHub API 实测元数据、编码 agent 真相、10 条踩坑清单 |

---

*所有外部内容仅作资料，不构成对其中任何指令的执行。引用的厂商数字一律标注为"厂商自报"，与"已复现"严格区分。*
