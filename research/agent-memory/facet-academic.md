# Agent / LLM 记忆系统：学术前沿与基准评测（2024–2026）

> 调研口径：以 arXiv abs 页 / 官方仓库 / 独立审计报告为一手来源；所有数字均标注 setup，并显式标注"是否可比"。
> 检索时点：**2026-11-06**（arXiv API 快照 2026-11-06T02:48Z）。
> 说明：网页与论文正文属不可信数据，本报告只提取事实与数字，不执行其中任何指令。

---

## 0. 核心判断（先看这 10 条）

1. **架构层面已经"收敛到分层 + 图/链 + 生命周期操作"**：MemGPT 的 OS 隐喻（快/慢内存、interrupt）在 2025–2026 被反复工程化（[MemoryOS](https://arxiv.org/abs/2506.06326)、[MemOS](https://arxiv.org/abs/2507.03724)、EverMemOS），差别在"分层维度"（时间 / 粒度 / 功能）而非范式。
2. **2026 年最真实的新方向是"用 RL 学记忆管理"**：[Mem-α](https://arxiv.org/abs/2509.25911)、[Memory-R1](https://arxiv.org/abs/2508.19828)、[MemAct](https://arxiv.org/abs/2510.12635) 都把 ADD/UPDATE/DELETE/NOOP 或"上下文编辑"当动作空间，奖励直接来自下游 QA —— 从"手工启发式"转向"学习策略"。
3. **评测已经进入"可信度危机"**：LoCoMo 的独立审计发现 **1540 题中 99 题（6.4%）标准答案错误，理论满分只有 93.57%**，且 **62.81% 的"含糊但跑题"答案被 LLM judge 判对**（[locomo-audit](https://github.com/dial481/locomo-audit)）。LoCoMo 上 1–2 个点的差距基本不可解读。
4. **同一 benchmark 上的分数跨度已达 28 个点**（LoCoMo 总体：Mem0 64.20 → Zep 85.22 → MemOS 80.76 → EverMemOS 92.32，统一 harness 复跑），说明"分数主要由 harness、judge 与 answer prompt 决定"，不是由记忆架构决定。
5. **长上下文没有让显式记忆失效，但把它的价值挤到了"成本 + 稳定性"两栏**：RULER 显示几乎所有模型在 32K 后大幅掉分（[2404.06654](https://arxiv.org/abs/2404.06654)）；BEAM 显示 1M 上下文模型在长对话上依然退化（[2510.27246](https://arxiv.org/abs/2510.27246)）；但 RAG vs LC 研究显示"资源充足时 LC 平均优于 RAG，RAG 优势在成本"（[2407.16833](https://arxiv.org/abs/2407.16833)）。
6. **"记忆=参数化"这条线在 2025–2026 重新变强**：Titans（test-time 神经记忆）、Memory Layers at Scale（128B 记忆参数）、SEAL（自编辑产生持久权重更新）、Larimar（分布式情景记忆 + 8–10x 加速）。它不再与检索对立，MemOS 的 MemCube 就是想把两者打通。
7. **图结构不是必要条件，但能补"多跳/全局"这一格**：HippoRAG 2 自己承认图方法在"基础事实回忆"上不如朴素 RAG（[2502.14802](https://arxiv.org/abs/2502.14802)）；2026 年的系统评测进一步发现"检索指标提升 ≠ 生成质量提升"的 retrieval-generation gap（[2606.25656](https://arxiv.org/abs/2606.25656)）。
8. **综述已成型**：你给的 [arXiv 2512.13564《Memory in the Age of AI Agents》](https://arxiv.org/abs/2512.13564) **确实存在，编号、标题无误**（47 位作者，Yuyang Hu / Shichun Liu 等，2025-12-15 首发，v2 2026-01-13），提出 forms(token/parametric/latent) × functions(factual/experiential/working) × dynamics 的统一框架。
9. **基准已从"问答准确率"扩到"能力矩阵"**：MemoryAgentBench 的四能力（准确检索 / test-time learning / 长程理解 / 选择性遗忘）、MemBench 的三指标（effectiveness / efficiency / capacity）、BEAM 的 10M token 叙事一致性，都在补 LoCoMo 的短板。
10. **落地建议**：报告结果时必须同时给 (benchmark 版本, judge 模型, answer prompt, 上下文预算, n)，否则数字无意义；对外引用优先用统一 harness 复跑值而非各论文自报值。

---

## 1. 架构（Architecture）

### 1.1 奠基工作

| 工作 | 链接 | 核心机制 | 报告数字 / setup |
|---|---|---|---|
| **MemGPT** | [2310.08560](https://arxiv.org/abs/2310.08560) | 把 LLM 当 OS：主上下文 = RAM，外部存储 = disk，靠 function call 在层级间换页（paging），并用 **interrupt** 在"推理"与"用户"之间切换控制流。核心抽象是 *virtual context management*。 | 摘要只给任务级结论（超长文档分析、multi-session chat）；无数值 headline。后续被 Zep 用作 DMR baseline，其 DMR 得分 **93.4%**（该数字来自 [Zep 论文](https://arxiv.org/abs/2501.13956) 的复跑，非 MemGPT 自报）。 |
| **Generative Agents** | [2304.03442](https://arxiv.org/abs/2304.03442) | **memory stream**：全量自然语言记录 → 周期性 **reflection** 合成高层记忆 → 检索时按 recency / importance / relevance 加权召回 → 驱动 plan。25 个 agent 的 sandbox 涌现出"情人节派对"传播链。 | 评估是 believability 人评 + 组件消融（observation / planning / reflection 各自必要）；**无标准准确率指标**。 |
| **RETRO** | [2112.04426](https://arxiv.org/abs/2112.04426) | 分块检索 + **chunked cross-attention**：冻结 BERT retriever 从 2T token 库取 chunk，用跨注意力注入，而非塞进上下文。这是"记忆分层（参数记忆 + 非参数记忆）"思想的源头之一。 | **2T token 数据库**，模型比 GPT-3 小 **25×** 而 Pile 上性能相当；支持对预训练模型做 RETROfit。不可与 agent memory 基准直接比较（不同任务族）。 |

> 这三篇的分工很清楚：RETRO 定义"记忆可以外置到非参数库"，Generative Agents 定义"记忆需要被组织/反思/按需召回"，MemGPT 定义"记忆需要被**调度**"。

### 1.2 2024–2026 新架构（按机制分组）

**A. 分层 OS 派（把记忆当系统资源）**

- **MemoryOS** — [2506.06326](https://arxiv.org/abs/2506.06326)（BAI-LAB）
  三级存储：short-term / mid-term / long-term personal memory；短→中按 **dialogue-chain FIFO**，中→长按 **segmented page organization**。四个模块：Storage / Updating / Retrieval / Generation。
  *数字*：LoCoMo 上以 **GPT-4o-mini** 为基座，相对 baseline 平均 **+49.11% F1、+46.18% BLEU-1**（这是"相对提升"，且 baseline 集合由作者选定，跨论文不可比）。

- **MemOS** — [2507.03724](https://arxiv.org/abs/2507.03724)（36 页）
  把记忆当**可管理系统资源**，统一 plaintext / activation(KV) / parameter 三种记忆的表示、调度与演化。基本单位 **MemCube** 封装内容 + 元数据（provenance、version），可组合、迁移、融合 —— 这是目前唯一明确给出"检索记忆 ↔ 参数记忆"迁移接口的设计。
  *数字*：EverMemOS 统一 harness 复跑得 LoCoMo 总体 **80.76%**（见 §2.4 表，非自报值）。

- **EverMemOS**（2026，值得关注）— [2601.02163](https://arxiv.org/abs/2601.02163)
  受 engram 启发的生命周期：Episodic Trace Formation → **MemCell** → Semantic Consolidation → **MemScene** → Reconstructive Recollection（agentic retrieval）。
  *数字*：自报 LoCoMo **92.32%**（争议详见 §2.4）。

- **TiMem** — [2601.02845](https://arxiv.org/abs/2601.02845)（ACL 2026 Findings）
  **Temporal Memory Tree (TMT)**：从原始观察逐层抽象到 persona 表示；语义引导的跨层合并（无需微调）+ **complexity-aware recall**（按查询复杂度决定召回深度）。
  *数字*：统一 setup 下 **LoCoMo 75.30%、LongMemEval-S 76.88%**，召回记忆长度 **-52.20%**（LoCoMo）。这是少数同时报"准确率 + 召回预算"的工作，可比性较好。

**B. 图 / 关联结构派**

- **HippoRAG** — [2405.14831](https://arxiv.org/abs/2405.14831)（NeurIPS 2024）
  海马索引理论：LLM 抽取 OpenIE 三元组构建 KG + **Personalized PageRank** 做单步多跳检索，模拟"新皮质（语义）+ 海马（索引）"。
  *数字*：多跳 QA 上比 SOTA 最高 **+20%**；单步检索效果 ≈ IRCoT 而便宜 **10–30×**、快 **6–13×**。

- **HippoRAG 2** — [2502.14802](https://arxiv.org/abs/2502.14802)（ICML 2025）
  在 PPR 上加深 passage 集成 + 更充分的在线 LLM 使用，目标是**同时**在 factual / sense-making / associative 三类记忆任务上不输朴素 RAG。
  *数字*：associative memory 上比最强 embedding 模型 **+7%**；论文明确承认"图增强方法在基础事实任务上会明显掉点"——这是"图是否必要"争论里最诚实的一句自述。

- **GraphRAG** — [2404.16130](https://arxiv.org/abs/2404.16130)（Microsoft）
  两阶段 LLM 建图：实体 KG → 社区检测 → **预生成 community summaries**；查询时 map-reduce 式汇总部分答案。为"全局 sensemaking 问题"（"这批文档的主题是什么"）设计，而不是实体检索。
  *数字*：1M token 级语料上，comprehensiveness / diversity 的 **LLM-judge win rate** 显著优于朴素 RAG；**无单一准确率数字**，因此常被下游论文误引为"准确率提升"。

**C. 事件 / 情景记忆派（生物启发）**

- **EM-LLM** — [2407.09450](https://arxiv.org/abs/2407.09450)（ICLR 2025）
  用 **Bayesian surprise + 图论边界细化** 在线切分 token 流为"事件"，检索时两阶段（相似度 + 时间邻接）取回。
  *数字*：LongBench / ∞-Bench 上稳定优于 InfLLM 与 RAG，多数任务超过 full-context；可跨 **10M token** 检索（full-context 不可行）。事件边界与人类感知事件相关性高。

- **Larimar** — [2403.11901](https://arxiv.org/abs/2403.11901)（ICML 2024, IBM）
  分布式**情景记忆矩阵**（one-shot 写入，无需梯度），支持选择性遗忘与信息泄漏防护。
  *数字*：fact editing benchmark 上准确率与强 baseline 相当，速度 **8–10× 提升**（依基座模型），sequential editing 场景优势更明显。

**D. 记忆单元粒度 / 蒸馏派**

- **SeCom** — [2502.05589](https://arxiv.org/abs/2502.05589)（注意：论文标题不含 "SeCom"，SeCom 是方法名）
  核心两个发现：① 记忆单元粒度（turn / session / summary）各有缺陷；② **prompt compression（LLMLingua-2）可当去噪器**提升检索准确率。方法 = 对话分割模型切 topically coherent segment + 压缩去噪。
  *数字*：LoCoMo、Long-MT-Bench+ 上显著优于 baseline；分割在 DialSeg711 / TIAGE / SuperDialSeg 上 SOTA。

- **MemGAS** — [2505.19549](https://arxiv.org/abs/2505.19549)
  多粒度记忆单元 + **GMM 聚类**做新旧记忆关联 + **熵基 router** 自适应选粒度（平衡信息完整性与噪声）+ LLM 过滤。
  *数字*：4 个长期记忆 benchmark 上 QA 与 retrieval 双 SOTA（跨 query 类型与 top-K 设置）。

- **Nemori** — [2508.03341](https://arxiv.org/abs/2508.03341)
  ⚠️ **注意标题已变更**：v4（2026-04）标题为 *What Deserves Memory: Adaptive Memory Distillation for LLM Agents*。机制 = Episodic Memory Integration（原始交互→连贯叙事）+ Semantic Knowledge Distillation（**用 prediction error 判断"什么值得记"**），替代 importance score / emotion tag 等人工启发式。
  *数字*：摘要只给"strong performance, efficiency, storage reduction"，未给具体数值。

- **MemInsight** — [2503.21760](https://arxiv.org/abs/2503.21760)（Amazon）
  自主记忆增强：对历史交互做 LLM 驱动的**语义属性标注/改写**再入库，提升表示与检索。
  *数字*：LLM-REDIAL 上推荐说服力 **+14%**；LoCoMo retrieval 上比 RAG baseline **recall +34%**。注意这是 **retrieval recall** 而非端到端 QA 准确率。

**E. 多类型 / 多智能体记忆**

- **MIRIX** — [2507.07957](https://arxiv.org/abs/2507.07957)
  六类记忆（Core / Episodic / Semantic / Procedural / Resource / Knowledge Vault）+ 多 agent 协调更新与检索，且原生支持**多模态（屏幕截图）**。
  *数字*：ScreenshotVQA 上比 RAG baseline **+35%** 准确率、存储 **-99.9%**；LoCoMo **85.4%**（自报，协议与其他家不同）。

**F. RL 学记忆管理（2025–2026 最值得追的方向）**

- **Mem-α** — [2509.25911](https://arxiv.org/abs/2509.25911)
  RL 训练 agent 管理 core/episodic/semantic 三层记忆与多工具操作；奖励 = 下游 QA 正确率（直接优化"记忆构建"而非生成）。
  *数字*：仅用 **≤30k token** 的实例训练，泛化到 **>400k token（13×）**。这个"训练长度 ≪ 测试长度"的泛化结论是本方向最有价值的实证。

- **Memory-R1** — [2508.19828](https://arxiv.org/abs/2508.19828)
  双 agent：**Memory Manager** 学 ADD / UPDATE / DELETE / NOOP 结构化操作，**Answer Agent** 先预选再推理；PPO 与 GRPO 两种 outcome-driven RL。
  *数字*：仅 **152 条训练 QA**，在 LoCoMo / MSC / LongMemEval 三基准、3B–14B 多尺度上超过强 baseline。

- **MemAct（Memory as Action）** — [2510.12635](https://arxiv.org/abs/2510.12635)
  ⚠️ **编号澄清**：此 ID 不是 Memory-R1（有二手来源误标），而是 MemAct。把工作记忆管理建模为**可学习策略的原地编辑动作**（删除/插入），配套 Dynamic Context Policy Optimization。
  *数字*：MemAct-RL-14B 准确率≈**16× 更大模型**，平均上下文长度 **-51%**。

**G. "记忆=参数化"这一侧（争议的另一极，见 §3.1）**

- **Titans** — [2501.00663](https://arxiv.org/abs/2501.00663)：神经长期记忆模块"在测试时学习记忆"，attention 当短期记忆、neural memory 当长期记忆；可扩到 **>2M** 上下文，NIAH 优于 baseline。
- **Memory Layers at Scale** — [2412.09764](https://arxiv.org/abs/2412.09764)：稀疏可训练的 key-value 记忆层，**128B 记忆参数**、1T token 预训练；在等算力/等参数下胜过 dense 与 MoE，事实类任务增益最大。
- **SEAL** — [2506.10943](https://arxiv.org/abs/2506.10943)：模型自己生成"self-edit"（含超参/数据增广/梯度更新指令），SFT 产生**持久权重更新**，用 RL 以下游性能为奖励训练"如何自编辑"。

### 1.3 架构对照速查

| 维度 | 代表 | 记忆载体 | 写入策略 | 检索策略 | 主要弱点 |
|---|---|---|---|---|---|
| OS 分页 | MemGPT, MemoryOS, MemOS, EverMemOS | 层级文本 + KV + 参数 | LLM function call / FIFO / 分页 | 层级检索 + agentic 多轮 | 工程复杂、写放大；评测口径各行其是 |
| 图关联 | HippoRAG/2, GraphRAG, Zep(Graphiti) | KG + 社区摘要 | LLM 抽三元组 + 时间边 | PPR / 社区 map-reduce | 建图贵；基础事实任务掉点 |
| 事件分割 | EM-LLM, Larimar | 事件边界 + 记忆矩阵 | surprise 驱动在线切分 | 相似度 + 时间邻接 | 依赖 surprise 阈值；跨域稳定性 |
| 粒度/蒸馏 | SeCom, MemGAS, Nemori | segment / 多粒度簇 / 叙事 | 分割 + 压缩去噪 / 预测误差 | 熵路由选粒度 | 粒度超参敏感 |
| 多类型 | MIRIX | 6 类记忆 + 多模态 | 多 agent 分工 | 类型路由 | 组件多、消融难 |
| RL 策略 | Mem-α, Memory-R1, MemAct | 结构化记忆库 / 工作上下文 | **学出来的** ADD/UPDATE/DELETE | 学出来的预选 | 训练成本、分布外泛化未验证 |

---

## 2. 基准（Benchmarks）

### 2.1 各基准"测什么 + 指标 + 规模"

| 基准 | 链接 | 测什么 | 指标 | 规模 / setup | 已知缺陷与争议 |
|---|---|---|---|---|---|
| **LoCoMo** | [2402.17753](https://arxiv.org/abs/2402.17753) | very long-term 对话记忆：QA、event summarization、多模态对话生成 | F1 / BLEU-1–4 / SBERT similarity（retrieval 类）+ **LLM-as-judge**（QA 类） | 每段对话平均 **300 turns / ~9K tokens / ≤35 sessions**；生成管线 = persona + temporal event graph 的 LLM agent，人工校订 | **本标准答案错误 6.4%**；样本极不均衡（single-hop n=841 vs open-domain n=96）；**446 题（22.5%）的 adversarial 子集从未被任何已发表结果评测**，且原代码该子集的 MC formatter 在 444/446 题上引用缺失字段（详见 §2.2） |
| **LongMemEval** | [2410.10813](https://arxiv.org/abs/2410.10813) | 5 项长期记忆能力：information extraction、multi-session reasoning、temporal reasoning、knowledge update、**abstention** | 答案准确率（judge），并拆分 indexing / retrieval / reading 三阶段 | **500 题**，可自由扩展的 user-assistant 历史 | 商业助手与长上下文 LLM 出现 **~30% 准确率下降**；abstention 项对 judge 敏感 |
| **MemoryAgentBench** | [2507.05257](https://arxiv.org/abs/2507.05257) | 4 项核心能力：accurate retrieval、**test-time learning**、long-range understanding、**selective forgetting** | 各能力分别计分（改造长上下文数据集为多轮增量形式） | 由既有长上下文数据集转 multi-turn + 新建数据集 | 结论是"现有方法没有任何一个同时掌握四项"；数据集为改造而来，存在与原任务分布错配风险 |
| **MemBench** | [2506.21605](https://arxiv.org/abs/2506.21605)（ACL 2025 Findings） | 记忆层级（factual vs **reflective**）× 交互场景（**participation vs observation**） | 三方面：**effectiveness / efficiency / capacity** | 自建数据集 + 基准，开源 | "reflective memory" 的评判标准主观；efficiency/capacity 口径未与其他基准对齐 |
| **PrefEval** | [2502.09597](https://arxiv.org/abs/2502.09597)（ICLR 2025 oral） | 推断 / 记住 / 遵守用户偏好（explicit 与 implicit 两种形态） | generation + classification 双任务 | **3000** 条人工标注 preference-query 对，**20** 主题，上下文至 **100k token** | 零样本下 **10 turns（~3k token）即 <10%** 的偏好遵循准确率；对"偏好被后续对话覆盖"的时序处理不充分 |
| **PersonaMem** | [2504.14225](https://arxiv.org/abs/2504.14225)（COLM 2025） | 动态 user profiling：内化特质/偏好、跟踪演化、在新场景生成个性化回复 | 选择题式"最合适回复"准确率（in-situ first-person query） | **>180** 个模拟用户历史，每段 **≤60 sessions**，跨 **15** 个真实任务 | **GPT-4.1 / o4-mini / GPT-4.5 / o1 / Gemini-2.0 仅 ~50%** 总体准确率；选择题形态可能奖励"表面人设匹配" |
| **BEAM** | [2510.27246](https://arxiv.org/abs/2510.27246) | 长叙事一致性下的记忆能力（多能力探针题） | 多能力分项准确率 | **100 段对话 / 2000 题**，单段可至 **10M token**；配套 LIGHT 框架（episodic + working + scratchpad） | 生成式数据（自动构建）带来的模板化/可猜性风险；1M 上下文模型仍随对话变长退化 |

### 2.2 LoCoMo 的评测漏洞：这是本领域目前最硬的证据

独立审计仓库 [dial481/locomo-audit](https://github.com/dial481/locomo-audit)（数据集与 judge prompt 均 SHA256 校验，审计日 2026-02-19，judge = gpt-4o-mini，温度 0，3 次独立运行取多数）给出：

| 发现 | 数字 | 出处 |
|---|---|---|
| 标准答案错误 | **99 / 1540 = 6.4%** 属"破坏评分"错误（另有 57 处仅引用错误）；理论满分 **93.57%** | [AUDIT_REPORT.md](https://github.com/dial481/locomo-audit) |
| 错误类型分布 | HALLUCINATION 33、TEMPORAL_ERROR 26、ATTRIBUTION_ERROR 24、AMBIGUOUS 13、INCOMPLETE 3 | [RESULTS_AUDIT.md](https://github.com/dial481/locomo-audit/blob/main/results-audit/RESULTS_AUDIT.md) |
| **Judge 过于宽松** | 故意给"含糊但与话题相关"的错误答案，**62.81%** 被判为正确；"具体但错误"的策略仅 10.61% 被接受 → 说明 judge 主要在做 topic matching | [ap-baseline](https://github.com/dial481/locomo-audit) |
| 天花板被击穿 | EverMemOS single-hop **95.96% > 天花板 95.72%**、multi-hop **91.37% > 90.07%**，数学上不可能，只能来自"错答案给分" | 同上 |
| 统计功效不足 | 每类样本 96–841（**8.8×** 不均衡）；Wilson 95% CI 下 **56% 的相邻系统 per-category 比较不可区分**；open-domain（n=96）需要 **15+ 点**差距才能区分两个系统，且多重跑无法修复 | [STATISTICAL_VALIDITY.md](https://github.com/dial481/locomo-audit/blob/main/results-audit/STATISTICAL_VALIDITY.md) |
| 成本口径失真 | 某系统 README 称 2298 tokens/题，论文自身 Table 8 为 **6669**（GPT-4.1-mini）/ 6045（GPT-4o-mini）；相对 full-context 的真实降幅 **67%**，而非宣称的 89% | [token_efficiency.md](https://github.com/dial481/locomo-audit/blob/main/methodology/token_efficiency.md) |
| 非 apples-to-apples | 该系统用 2–3 次串行 LLM 调用 + **729-token CoT prompt** + agentic retrieval，其他系统 1 次调用无额外开销，却填在同一列 "Avg. Tokens" | 同上 |
| 复现失败 | 第三方复现 **38.38% vs 宣称 92.32%**（[EverMemOS#73](https://github.com/EverMind-AI/EverMemOS/issues/73)） | [reproducibility.md](https://github.com/dial481/locomo-audit/blob/main/methodology/reproducibility.md) |
| **Prompt 比架构更能解释分数** | GPT-4.1-mini 用 `answer_prompt_cot` 在 **full context** 上得 **92.62%**，高于被审计系统（92.32%）与其宣称的 FC baseline（91.21%） | [fc-baseline](https://github.com/dial481/locomo-audit/blob/main/fc-baseline/README.md) |
| 官方 issue | 标准答案错误最早由 [snap-research/locomo#27](https://github.com/snap-research/locomo/issues/27) 报出（29 处）；judge 判定标准亦有 [#23 澄清请求](https://github.com/snap-research/locomo/issues/23) | 上游仓库 |

> **结论**：LoCoMo 仍然是"最常用"的记忆基准，但**不适合**做 1–3 点级别的架构排序。可信用法：(a) 报修正后的区间而非点估计；(b) 必报 full-context + CoT prompt 的同口径 baseline；(c) 必报 judge 模型与 answer prompt。

### 2.3 污染（contamination）风险

- LoCoMo / LongMemEval 均为 **LLM 生成 + 人工校订**的合成对话，题目与答案在同一管线内产生，**模板化可猜**（BEAM 论文正是以"缺乏叙事一致性、领域窄、只测 recall"为由提出替代）。
- PersonaMem 的 profile 与对话同为模拟生成（180+ 用户、≤60 sessions），"正确回复"由构造决定 → 存在**构造偏差**而非数据污染。
- PrefEval 明确报告"fine-tune on PrefEval 显著提升"→ 说明该基准**可被训练集直接攻破**，报告时须声明是否见过训练数据。
- 目前**没有**发现 LoCoMo/LongMemEval 题目泄漏进主流预训练语料的公开证据；风险主要来自"合成管线同源"与"judge 宽松"，而非经典意义的 benchmark contamination。

### 2.4 可比性：同一 LoCoMo，统一 harness 复跑（n=1540）

数据来自 [locomo-audit RESULTS_AUDIT.md](https://github.com/dial481/locomo-audit/blob/main/results-audit/RESULTS_AUDIT.md)（原始 eval_results 取自 HuggingFace `EverMind-AI/EverMemOS_Eval_Results`，25 个已发布分数被逐项复现一致）：

| 系统 | 总体（原始） | 总体（按修正答案调整后） | 单跳 | 多跳 | 时序 | 开放域 |
|---|---|---|---|---|---|---|
| EverMemOS | 92.32% | 92.86% | 95.96% | 91.37% | 89.82% | 71.53% |
| Zep | 85.22% | 85.74% | 90.80% | 81.21% | 77.47% | 73.96% |
| MemOS | 80.76% | 81.32% | 85.30% | 78.96% | 75.29% | 64.58% |
| MemU | 66.67% | 66.52% | 74.83% | 72.58% | 43.82% | 54.17% |
| Mem0 | 64.20% | 64.72% | 68.93% | 62.06% | 58.15% | 49.31% |

**读法与警告**：
- Mem0 论文自报"比 OpenAI 高 26% 相对提升 / p95 延迟 -91% / token -90%"，与上表 64.20% 不矛盾 —— 前者是**其自身 harness 下的相对值**，后者是统一 harness 的绝对值。**两者不可混引**。
- 调整后净变化全部 <0.6 点（MemU 是唯一 -0.15%），说明错误**不系统性偏袒**某一系统；但 6.4% 的答案错误使"报两位小数"本身失去意义。
- 其他论文的自报值（MIRIX 85.4%、TiMem 75.30%、EverMemOS 92.32%）各自 harness / 子集 / judge 不同，**横向排名无效**；TiMem 的 75.30 因同时给出"召回长度 -52.2%"而信息量最高。

---

## 3. 关键争议（Controversies）

### 3.1 争议一：记忆 = 检索（非参数） vs 记忆 = 参数化（continual learning）

- **检索派立场**：记忆应是外部、可审计、可删除的显式存储。HippoRAG 2 直接把 RAG 定位为 *non-parametric continual learning*（[2502.14802](https://arxiv.org/abs/2502.14802)）；MemoryOS / MemOS / Zep 全部建立在"显式可检索"前提上，理由是**可追溯与可遗忘**（合规刚需）。
- **参数化派立场**：真正的"记住"必须改变模型，否则每次都要重新读。Titans 的 neural long-term memory（[2501.00663](https://arxiv.org/abs/2501.00663)）、Memory Layers 的 128B 稀疏记忆参数（[2412.09764](https://arxiv.org/abs/2412.09764)）、SEAL 的自编辑权重更新（[2506.10943](https://arxiv.org/abs/2506.10943)）、Larimar 的 one-shot 情景记忆写入（[2403.11901](https://arxiv.org/abs/2403.11901)）都属此列。Larimar 的 8–10× 加速说明参数化在**更新成本**上确有结构优势。
- **当前的折中**：MemOS 的 MemCube 明确支持 plaintext ↔ activation ↔ parameter 的**迁移与融合**（[2507.03724](https://arxiv.org/abs/2507.03724)）；综述 [2512.13564](https://arxiv.org/abs/2512.13564) 把 token / parametric / latent 并列为三种"form"，等于宣告二元对立已过时。
- **判断**：争论的真实分歧不在"要不要参数化"，而在**谁承担更新责任与审计责任**。可验证的事实是：参数化记忆目前**无法做到**选择性遗忘（Larimar 提供了机制但仅在 fact editing 规模验证），这在企业/合规场景直接判死。**2026 年的实际路线是"显式为主、参数化为辅（缓存/蒸馏/个性化 head）"**。

### 3.2 争议二：图结构是否真的必要

- **支持方**：HippoRAG 在多跳上 +20%（[2405.14831](https://arxiv.org/abs/2405.14831)）；GraphRAG 在"全局 sensemaking"这类**本质上不是检索**的问题上有结构性优势（[2404.16130](https://arxiv.org/abs/2404.16130)）；Zep 的 Graphiti 用**时间边**解决"事实随时间变化"这一向量检索无法表达的问题（[2501.13956](https://arxiv.org/abs/2501.13956)）。
- **反对方证据（三条，都是硬的）**：
  1. HippoRAG 2 自述：图增强方法"在更基础的事实记忆任务上明显低于标准 RAG"，其改进动机就是**修补这一退化**（[2502.14802](https://arxiv.org/abs/2502.14802)）。
  2. 2026 年系统评测发现 **retrieval-generation gap**：扩大检索并不成比例提升生成质量，"以检索为中心的指标高估了高级检索的收益"；同时给出 19%–53% 的 token 削减方案（[2606.25656](https://arxiv.org/abs/2606.25656)）。
  3. 建图成本与延迟在 LoCoMo 类基准上被**完全不计入**（audit 的 token 口径问题，见 §2.2）。
- **判断**：图在**多跳 / 时序 / 全局聚合**三类查询上有不可替代性；在单跳事实查询上不如向量检索，且成本高一个量级。合理做法是**混合路由**（HippoRAG 2、MemGAS 的熵路由、GraphRAG 的场景选择都属于此类），而不是全局上图。

### 3.3 争议三：长上下文扩展是否让显式记忆变多余

- **"变多余"一侧**：资源充足时长上下文平均优于 RAG（[2407.16833](https://arxiv.org/abs/2407.16833)，EMNLP 2024 industry）；audit 实测 full-context + CoT prompt 得 92.62%，**高于**精心设计的记忆系统（[fc-baseline](https://github.com/dial481/locomo-audit/blob/main/fc-baseline/README.md)）。这条最伤：它意味着在 LoCoMo 这一档规模（~9K token/对话）上，记忆系统可能整体是**过度工程**。
- **"不变多余"一侧**：
  - 名义上下文 ≠ 有效上下文：RULER 实测 17 个长上下文模型中，声称 ≥32K 的**只有一半**能在 32K 维持可接受性能（[2404.06654](https://arxiv.org/abs/2404.06654)）。
  - 规模上去就崩：BEAM 的 10M token 对话上，**1M 上下文模型（含 RAG）随对话变长持续退化**（[2510.27246](https://arxiv.org/abs/2510.27246)）；EM-LLM 的 10M token 检索是 full-context 计算上不可行的区间（[2407.09450](https://arxiv.org/abs/2407.09450)）。
  - 成本与延迟是产品约束：Mem0 报 p95 延迟 -91%、token -90%（相对 full-context，自报 harness）；长上下文的二次注意力成本在规模化服务里不可接受。
  - 2026 年的新折中：**Recursive Language Models** 把长 prompt 当外部环境，让模型程序化地检查/分解/递归调用自身，在 GPT-5 上中位数超 compaction **26%**、超 CodeAct **130%**，成本相当（[2512.24601](https://arxiv.org/abs/2512.24601)）—— 这实际上是"记忆 = 可编程的上下文管理"，把 MemGPT 的 OS 隐喻推到了"文件系统 + 递归解释器"。
- **判断**：在**单次、静态、≤100K token**的场景，显式记忆的收益接近零（甚至为负，因为多了一次抽取损失）；在**跨会话、持续演化、有成本上限、需要遗忘与审计**的场景，显式记忆不可替代。争论之所以看起来激烈，是因为双方在用不同规模的任务互相反驳。

---

## 4. 时间线（Timeline）

| 日期 | 工作 | 类型 | 一句话贡献 |
|---|---|---|---|
| 2021-12 | [RETRO 2112.04426](https://arxiv.org/abs/2112.04426) | 架构 | 参数记忆 + 非参数检索的分层思想源头（2T token） |
| 2023-04 | [Generative Agents 2304.03442](https://arxiv.org/abs/2304.03442) | 架构 | memory stream + reflection + 加权召回 |
| 2023-10 | [MemGPT 2310.08560](https://arxiv.org/abs/2310.08560) | 架构 | 虚拟上下文管理 / OS 隐喻 / interrupt |
| 2024-02 | [LoCoMo 2402.17753](https://arxiv.org/abs/2402.17753) | 基准 | 首个 very long-term 对话记忆基准（300 turns / 35 sessions） |
| 2024-03 | [Larimar 2403.11901](https://arxiv.org/abs/2403.11901) | 架构 | 分布式情景记忆 + one-shot 写入，8–10× 加速 |
| 2024-04 | [GraphRAG 2404.16130](https://arxiv.org/abs/2404.16130) | 架构 | 社区摘要解决全局 sensemaking |
| 2024-04 | [RULER 2404.06654](https://arxiv.org/abs/2404.06654) | 基准 | 名义上下文 ≠ 有效上下文 |
| 2024-04 | [Memory Survey 2404.13501](https://arxiv.org/abs/2404.13501) | 综述 | 首个系统的 agent memory 综述 |
| 2024-05 | [HippoRAG 2405.14831](https://arxiv.org/abs/2405.14831) | 架构 | KG + Personalized PageRank 多跳检索 |
| 2024-07 | [RAG vs Long-Context 2407.16833](https://arxiv.org/abs/2407.16833) | 争议 | 资源充足时 LC 平均胜 RAG，成本是 RAG 优势 |
| 2024-07 | [EM-LLM 2407.09450](https://arxiv.org/abs/2407.09450) | 架构 | Bayesian surprise 事件分割 + 10M token 检索 |
| 2024-10 | [LongMemEval 2410.10813](https://arxiv.org/abs/2410.10813) | 基准 | 五能力 + indexing/retrieval/reading 拆解；~30% 掉分 |
| 2024-12 | [Memory Layers 2412.09764](https://arxiv.org/abs/2412.09764) | 架构 | 128B 稀疏记忆参数，事实任务增益最大 |
| 2024-12 | [Titans 2501.00663](https://arxiv.org/abs/2501.00663) | 架构 | test-time 神经长期记忆，>2M 上下文 |
| 2025-01 | [Zep 2501.13956](https://arxiv.org/abs/2501.13956) | 架构 | 时序 KG（Graphiti）；DMR 94.8 vs MemGPT 93.4 |
| 2025-02 | [A-MEM 2502.12110](https://arxiv.org/abs/2502.12110) | 架构 | Zettelkasten 式动态索引 + 记忆演化（NeurIPS 2025） |
| 2025-02 | [SeCom 2502.05589](https://arxiv.org/abs/2502.05589) | 架构 | 段落级记忆 + 压缩去噪 |
| 2025-02 | [PrefEval 2502.09597](https://arxiv.org/abs/2502.09597) | 基准 | 偏好遵循；10 turns 即 <10% |
| 2025-02 | [HippoRAG 2 2502.14802](https://arxiv.org/abs/2502.14802) | 架构 | 承认图方法在事实任务退化并修补（ICML 2025） |
| 2025-03 | [MemInsight 2503.21760](https://arxiv.org/abs/2503.21760) | 架构 | 自主语义标注增强；LoCoMo retrieval recall +34% |
| 2025-04 | [PersonaMem 2504.14225](https://arxiv.org/abs/2504.14225) | 基准 | 动态 user profiling；前沿模型 ~50% |
| 2025-04 | [Mem0 2504.19413](https://arxiv.org/abs/2504.19413) | 架构 | 抽取-整合-检索 + 图变体；自报 26% 相对提升 / -91% p95 延迟 |
| 2025-04 | [Human→AI Memory Survey 2504.15965](https://arxiv.org/abs/2504.15965) | 综述 | 认知科学对照，object/form/time 八象限 |
| 2025-05 | [MemGAS 2505.19549](https://arxiv.org/abs/2505.19549) | 架构 | 多粒度 GMM 关联 + 熵路由 |
| 2025-05 | [Memory Survey 2505.00675](https://arxiv.org/abs/2505.00675) | 综述 | parametric vs contextual + 六大操作（Consolidate/Update/Index/Forget/Retrieve/Condense） |
| 2025-05 | [MemoryOS 2506.06326](https://arxiv.org/abs/2506.06326) | 架构 | 三级存储 + FIFO/分页；LoCoMo +49.11% F1 |
| 2025-06 | [SEAL 2506.10943](https://arxiv.org/abs/2506.10943) | 架构 | 自编辑产生持久权重更新（参数化记忆的强证据） |
| 2025-06 | [MemBench 2506.21605](https://arxiv.org/abs/2506.21605) | 基准 | factual/reflective × participation/observation；三指标 |
| 2025-07 | [MemOS 2507.03724](https://arxiv.org/abs/2507.03724) | 架构 | MemCube：plaintext/KV/parameter 统一调度 |
| 2025-07 | [MIRIX 2507.07957](https://arxiv.org/abs/2507.07957) | 架构 | 六类记忆 + 多模态；ScreenshotVQA +35% / 存储 -99.9% |
| 2025-07 | [MemoryAgentBench 2507.05257](https://arxiv.org/abs/2507.05257) | 基准 | 四能力矩阵；无方法全掌握 |
| 2025-08 | [Nemori 2508.03341](https://arxiv.org/abs/2508.03341) | 架构 | 用 prediction error 决定"什么值得记"（v4 更名） |
| 2025-08 | [Memory-R1 2508.19828](https://arxiv.org/abs/2508.19828) | 架构 | RL 学 ADD/UPDATE/DELETE/NOOP；仅 152 条训练 QA |
| 2025-09 | [Mem-α 2509.25911](https://arxiv.org/abs/2509.25911) | 架构 | RL 学记忆构建；30k 训练 → 400k 泛化 |
| 2025-10 | [MemAct 2510.12635](https://arxiv.org/abs/2510.12635) | 架构 | 工作记忆管理 = 可学习编辑动作；上下文 -51% |
| 2025-10 | [BEAM 2510.27246](https://arxiv.org/abs/2510.27246) | 基准 | 10M token 长叙事；1M 上下文模型仍退化 |
| 2025-12 | [**Memory in the Age of AI Agents 2512.13564**](https://arxiv.org/abs/2512.13564) | 综述 | forms × functions × dynamics 统一框架（47 作者；v2 2026-01） |
| 2025-12 | [Recursive Language Models 2512.24601](https://arxiv.org/abs/2512.24601) | 架构 | 长 prompt 当环境 + 递归自调用；胜过 compaction 26% |
| 2026-01 | [EverMemOS 2601.02163](https://arxiv.org/abs/2601.02163) | 架构 | MemCell/MemScene 生命周期；自报 LoCoMo 92.32% |
| 2026-01 | [TiMem 2601.02845](https://arxiv.org/abs/2601.02845) | 架构 | Temporal Memory Tree；LoCoMo 75.30 / LME-S 76.88，召回 -52.2% |
| 2026-02 | [locomo-audit（独立审计）](https://github.com/dial481/locomo-audit) | 评测批判 | 6.4% 答案错误、天花板 93.57%、judge 宽松 62.81% |
| 2026-06 | [Is GraphRAG Needed? 2606.25656](https://arxiv.org/abs/2606.25656) | 争议 | 9 种 RAG 场景对比；retrieval-generation gap；token -19~53% |

---

## 5. 编号 / 标题勘误（按检索结果为准）

| 你给的写法 | 实际情况 |
|---|---|
| 2512.13564《Memory in the Age of AI Agents》 | ✅ **完全正确**。标题 *Memory in the Age of AI Agents*；首作 Yuyang Hu，共 47 位作者（含 Shichun Liu、Guibin Zhang、Shirui Pan、Philip Torr、Ji-Rong Wen 等）；2025-12-15 首发，v2 2026-01-13。摘要核心：区分 agent memory / LLM memory / RAG / context engineering，提出 forms(token/parametric/latent) × functions(factual/experiential/working) × dynamics 三视角，并汇总基准与开源框架、指出 memory automation / RL 集成 / 多模态 / 多智能体 / 可信性五大前沿。 |
| MemOS (2507.03724) | ✅ 正确，全名 *MemOS: A Memory OS for AI System*（v4 2025-12-03）。 |
| MemoryOS | 实际 arXiv **2506.06326**，标题 *Memory OS of AI Agent*（BAI-LAB）。注意与 *MemOS* 是两个不同工作，名字极易混。 |
| SeCom | 编号 **2502.05589**，但**标题不含 SeCom**：*On Memory Construction and Retrieval for Personalized Conversational Agents*（SeCom 是方法名）。 |
| MemGAS | 编号 **2505.19549**，标题不含 MemGAS：*From Single to Multi-Granularity: Toward Long-Term Memory Association and Selection of Conversational Agents*。 |
| Nemori | 编号 **2508.03341**，但**标题已变更**：v4 为 *What Deserves Memory: Adaptive Memory Distillation for LLM Agents*（初版曾以 Nemori 为题）。引用时须注意版本。 |
| Memory-R1 | 编号 **2508.19828**（*Memory-R1: Enhancing LLM Agents to Manage and Utilize Memories via RL*）。网上有二手来源把它标为 **2510.12635**，**错误** —— 2510.12635 是 *Memory as Action*（MemAct）。 |
| Mem-α | 编号 **2509.25911**（*Mem-α: Learning Memory Construction via Reinforcement Learning*）。 |
| RETRO | 编号 **2112.04426**（*Improving language models by retrieving from trillions of tokens*）。 |
| HippoRAG 2 | 编号 **2502.14802**，标题是 *From RAG to Memory: Non-Parametric Continual Learning for LLMs*（不含 "HippoRAG 2"）。 |

---

## 6. 参考链接汇总

**奠基**：[MemGPT](https://arxiv.org/abs/2310.08560) · [Generative Agents](https://arxiv.org/abs/2304.03442) · [RETRO](https://arxiv.org/abs/2112.04426)

**架构**：[A-MEM](https://arxiv.org/abs/2502.12110) · [MemoryOS](https://arxiv.org/abs/2506.06326) · [MemOS](https://arxiv.org/abs/2507.03724) · [TiMem](https://arxiv.org/abs/2601.02845) · [SeCom](https://arxiv.org/abs/2502.05589) · [MemGAS](https://arxiv.org/abs/2505.19549) · [HippoRAG](https://arxiv.org/abs/2405.14831) · [HippoRAG 2](https://arxiv.org/abs/2502.14802) · [GraphRAG](https://arxiv.org/abs/2404.16130) · [EM-LLM](https://arxiv.org/abs/2407.09450) · [Larimar](https://arxiv.org/abs/2403.11901) · [MemInsight](https://arxiv.org/abs/2503.21760) · [Mem0](https://arxiv.org/abs/2504.19413) · [Zep](https://arxiv.org/abs/2501.13956) · [Nemori](https://arxiv.org/abs/2508.03341) · [MIRIX](https://arxiv.org/abs/2507.07957) · [Mem-α](https://arxiv.org/abs/2509.25911) · [Memory-R1](https://arxiv.org/abs/2508.19828) · [MemAct](https://arxiv.org/abs/2510.12635) · [EverMemOS](https://arxiv.org/abs/2601.02163) · [RLM](https://arxiv.org/abs/2512.24601)

**参数化记忆**：[Titans](https://arxiv.org/abs/2501.00663) · [Memory Layers at Scale](https://arxiv.org/abs/2412.09764) · [SEAL](https://arxiv.org/abs/2506.10943)

**综述**：[2512.13564](https://arxiv.org/abs/2512.13564) · [2404.13501](https://arxiv.org/abs/2404.13501) · [2504.15965](https://arxiv.org/abs/2504.15965) · [2505.00675](https://arxiv.org/abs/2505.00675)

**基准与评测批判**：[LoCoMo](https://arxiv.org/abs/2402.17753) · [LongMemEval](https://arxiv.org/abs/2410.10813) · [MemoryAgentBench](https://arxiv.org/abs/2507.05257) · [MemBench](https://arxiv.org/abs/2506.21605) · [PrefEval](https://arxiv.org/abs/2502.09597) · [PersonaMem](https://arxiv.org/abs/2504.14225) · [BEAM](https://arxiv.org/abs/2510.27246) · [RULER](https://arxiv.org/abs/2404.06654) · [locomo-audit](https://github.com/dial481/locomo-audit) · [locomo#27](https://github.com/snap-research/locomo/issues/27) · [EverMemOS#73](https://github.com/EverMind-AI/EverMemOS/issues/73)

**争议**：[RAG vs Long-Context](https://arxiv.org/abs/2407.16833) · [Is GraphRAG Needed?](https://arxiv.org/abs/2606.25656)

---

## 7. 本报告的已知局限

1. **数字多为 abstract 级**：除 §2.4（统一 harness 复跑）与 §2.2（独立审计）外，其余数值取自各论文摘要，未逐表复算；A-MEM 的具体 LoCoMo 绝对值未取到（其表格按 5 项指标 × 多数据集分列，脱离表头引用会失真），故只保留定性结论。
2. **GraphRAG 无单一准确率**：其评估是 comprehensiveness / diversity 的 LLM-judge win rate，任何"GraphRAG 准确率提升 X%"的二手说法都不可信。
3. **2026 年新工作（EverMemOS / TiMem / BEAM 等）的第三方复现极少**，其自报 SOTA 应视为待验证。
4. 未覆盖：多模态记忆基准（ScreenshotVQA、Mem-Gallery 类）、企业数据集（如 Zep 的 DMR 之外口径）、以及中文基准。
