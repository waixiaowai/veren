# Agent/LLM 记忆系统调研 · 商业化产品与托管 API 面

> 检索与核对时间：**2026-11-06**（Asia/Shanghai）。所有事实均来自本次实际抓取的页面；抓取失败或仅有页面标题的，一律显式标注，不做推测。
> 数字标注规则：**【厂商自报，未经独立复现】** 指由厂商自己发布、且未找到第三方独立复现的数字；**【第三方复现】** 指外部团队按公开脚本重跑得到的数字；**【有争议】** 指厂商之间互相质疑、且双方都公开了证据的数字。

---

## 0. 方法与可信度说明

- 来源优先级：官方 docs / 官方 pricing 页 / GitHub README / arXiv 论文 > 厂商博客 > 第三方分析。
- 本文中的"厂商"包括：Mem0、Zep、Letta、Memobase、Supermemory、LangChain、Memori、MemTensor(MemOS)、TiMem，以及 OpenAI / Anthropic / Google / AWS / Microsoft / 阿里云 / 智谱 / 火山引擎。
- 三类常见陷阱，本文全程避免：
  1. **基准不可比**：LoCoMo 上一家 92.5、另一家 75.3，往往不是能力差距，而是 judge 模型、检索预算（top_k）、是否单轮检索、是否只算部分类别的差别（详见 §2）。
  2. **"开源"≠"同等能力"**：Mem0 官方明确写托管平台含 OSS SDK 里没有的私有优化（见 §3.1）。
  3. **产品线更名/迁移**：Letta 的 memory blocks → MemFS、Supermemory 的 v3/v4 → v5、百炼"长期记忆"→"记忆库"，2025–2026 之间都有断代，旧教程会误导。

---

## 1. 结构化对比总表

| 系统 | 一句话定位 | 记忆架构（写/抽/存/检/忘/更） | 开源 + 许可 | 托管 vs 自托管 | 公开基准 | 官方入口 |
|---|---|---|---|---|---|---|
| **Mem0** | 面向 AI 应用的通用记忆层（"memory layer"） | 异步抽取：单轮 LLM 做 **ADD-only** 蒸馏（不 UPDATE/DELETE）→ hash 去重 + 向量化 → **实体链接建图** → 独立 temporal reasoning pass 打时间元数据；三存储：向量库 / 图-实体库 / SQL 历史日志；检索融合 semantic + BM25 + entity + temporal 四路打分；"遗忘"靠不覆盖（旧事实保留）而非删除 | 开源，**Apache 2.0** | 两者都有：pip/npm 库、Docker 自托管 server、Mem0 Platform 托管 | LoCoMo 92.5 / LongMemEval 94.4 / BEAM(1M) 64.1 / BEAM(10M) 48.6，mean ~6.7–7.0K tokens/query **【厂商自报，未经独立复现】** | [平台图记忆](https://docs.mem0.ai/platform/features/graph-memory) · [评测页](https://docs.mem0.ai/core-concepts/memory-evaluation) · [OSS](https://docs.mem0.ai/open-source/overview) |
| **Zep / Graphiti** | 企业级"统一上下文层"，底层是**时序知识图谱** | Graphiti：episode 化增量摄入 → 实体/边抽取 → **bi-temporal** 边（事件发生时间 vs 摄入时间）→ 矛盾即"边失效"而非覆盖；检索 hybrid（向量 + BM25 + 图遍历，**无 LLM rerank**）；Zep 侧再加 Observations（跨实体、证据支撑的长期模式，自动去重/合并/退役）与 Context Lake（Konig 图数据库） | Graphiti 开源（框架层，见 GitHub）；Zep 平台闭源 | 两者都有：Graphiti 本地跑单图；Zep Cloud / BYOK / BYOC | DMR **94.8% vs MemGPT 93.4%**；LongMemEval 准确率最高 **+18.5%**、延迟 **-90%** **【厂商自报，未经独立复现】**；LoCoMo **【有争议】**：厂商原报 84%，Mem0 复现 58.44%，Zep 承认算错并更正为 **75.14%±0.17** | [Zep 文档](https://help.getzep.com/overview) · [Graphiti 概览](https://help.getzep.com/graphiti/getting-started/overview) · [Graphiti 仓库](https://github.com/getzep/graphiti) |
| **Letta**（原 MemGPT） | "有状态 agent"平台：agent 自己拥有并编辑记忆 | 现行：**MemFS** = git 版本化的记忆文件系统（Markdown + YAML frontmatter，`MEMORY.md` 作索引；根目录文件每轮进 system prompt，带索引的子目录不进上下文直到被读；无默认向量索引）；写入靠 agent 用普通文件工具 `/remember`、`/init`，后台 **dreaming** 子 agent 做巩固（原 **sleep-time compute** 的产品化）；legacy：memory blocks（in-context）+ recall/archival memory + **Agent File (.af)** 导入导出 | 开源（agent harness: `letta-ai/letta-code`） | 两者都有：Letta Cloud / 自托管 App Server / 本地 CLI | 未见官方发布的记忆基准分数（**未找到公开资料**） | [文档首页](https://docs.letta.com/) · [MemFS](https://docs.letta.com/concepts/memfs) · [Memory & dreaming](https://docs.letta.com/configuration/memory) · [sleep-time compute](https://www.letta.com/blog/sleep-time-compute) |
| **Memobase** | 以**结构化 user profile** 为核心的用户记忆后端 | 写入先入 buffer，按 `buffer_flush_interval`（默认 3600s）批量"flush"→ LLM 把对话归并进 topic/subtopic 槽位（如 `interests/movies`）；槽位超 token 触发 re-summary，子主题超上限触发重组；事件可向量化（`enable_event_embedding`）；检索返回**预编译 profile**（不在线分析） | 开源（`memodb-io/memobase`），许可证本次未逐字核对 | 两者都有：app.memobase.io 云 + `config.yaml` 自托管 | 仅"比 mem0 便宜约 5×、快约 5×"的自家对比报告 **【厂商自报，未经独立复现】** | [介绍](https://docs.memobase.io/introduction) · [Features](https://docs.memobase.io/features) · [性能与成本](https://docs.memobase.io/cost) |
| **Supermemory** | "Memory API for the AI era"：文档级摄入 + 记忆图 + profile | 自研 learning model 决定"学什么/何时忘/建什么关系"；摄入流水线 queued→extracting→chunking→embedding→indexing→done；再做 **dreaming** 阶段把 chunk 合成图上的 memories（`dynamic` 批量成组 vs `instant` 立即）；输出三件套：chunks（RAG 接地）/ memories（时序图）/ profile（常驻上下文摘要）；`namespace` 硬隔离 + metadata 软过滤 + scoped API key | 未找到开源主仓（**未验证**） | 托管 SaaS（console + api.supermemory.ai） | 未见官方基准分数（**未找到公开资料**） | [How it works](https://supermemory.ai/docs/concepts/how-it-works) · [Graph memory](https://supermemory.ai/docs/concepts/graph-memory) |
| **LangMem + LangGraph BaseStore** | LangChain 生态的**记忆 SDK + 存储抽象**，不是托管服务 | 两层：**hot path** 工具（`create_manage_memory_tool` / `create_search_memory_tool`，agent 在对话中自写自查）+ **background manager**（对话后异步抽取/合并）；持久化落在 LangGraph `BaseStore`（`InMemoryStore` / `AsyncPostgresStore`），语义检索靠 store 的 `index`（embedding 配置）；namespace 即分区；另有 prompt optimizer | 开源（`langchain-ai/langmem`），许可证本次未逐字核对 | 自托管为主；LangGraph Platform 部署自带 store | 未见记忆基准分数（**未找到公开资料**） | [LangMem 文档](https://langchain-ai.github.io/langmem/) · [仓库](https://github.com/langchain-ai/langmem) |
| **Memori**（Memori Labs） | "memory fabric"：**SQL 原生**记忆层，挂在 LLM client 上 | 注册 client 后自动捕获每次调用（sync/async/stream/Responses API），按 `entity_id` + `process_id` 归属；记忆落在关系库（SQLite/Postgres/MySQL/Oracle/CockroachDB/MongoDB）；文档另有 Knowledge Graph 概念页 | 开源（`MemoriLabs/Memori`），许可证本次未逐字核对 | 两者都有：Memori Cloud（无 key 100 条记忆；带免费 key 5,000 条/月）+ OSS | 未见记忆基准分数（**未找到公开资料**） | [OpenAI 集成文档](https://staging.memorilabs.ai/docs/open-source/llm/openai/) |
| **MemOS**（MemTensor） | "Memory OS"：统一 store/retrieve/manage 的记忆操作系统 | 记忆组织为可组合的 **MemCube**（多知识库隔离/共享）；图结构记忆（可读可编辑，非黑盒向量）；**MemScheduler** 异步摄入；多模态 + 工具轨迹 + persona；自然语言反馈纠错；本地版 SQLite + FTS5 + 向量 | 开源，**Apache 2.0** | 两者都有：Cloud API（`memos.memtensor.cn`，`mpg-` key）+ Docker 自托管（Neo4j + Qdrant）+ 本地插件 | LoCoMo 88.83 / LongMemEval 89.20 / BEAM-10M 56.75 / PersonaMem v2 40.58，用自家 **OmniMemEval** 跑 **【厂商自报，未经独立复现】** | [仓库](https://github.com/MemTensor/MemOS) · [文档](https://memos-docs.openmem.net/) · [论文 2507.03724](https://arxiv.org/abs/2507.03724) |
| **OpenAI ChatGPT memory** | 消费端产品内建的个性化记忆 | 多源混合：past chats（Reference chat history）+ saved memories + custom instructions + Library/Space 文件 + 连接应用（如 Gmail）；**improved memory** 维护"持续更新的记忆摘要"，**legacy saved memories** 是显式条目列表；回复下可显示 **Sources** 追溯；temporary chat 不产生记忆；删除的记忆日志最多留 30 天 | 闭源 | 仅托管（产品内） | 无公开基准 | [OpenAI Help: Memory in ChatGPT](https://help.openai.com/en/articles/8590148-memory-in-chatgpt) |
| **Anthropic Claude memory / projects** | 消费端"按话题存记忆"+项目级记忆 + 跨会话检索 | 记忆以**单个 topic 为单位在对话过程中即时写入**（官方明确不是"对话结束后再总结"）；每个 project 独立 memory，另有 "Use account memory" 开关；past chat 检索走 **RAG 并以 tool call 形式出现**；默认不存健康/种族/宗教/政治/性别认同等敏感主题，且**政府证件号、犯罪记录、金融账号、移民身份永不保存**；pause / reset（reset 不可撤销）；支持与其他 AI 工具**导入导出记忆**（实验性） | 闭源（另有 Claude API 侧 memory tool 文档） | 仅托管 | 无公开基准 | [Claude Help: chat search & memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context) · [API memory tool 文档](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool) |
| **Google Gemini 个性化上下文** | 消费端个性化记忆 | **本次未抓到正文**：官方帮助页与 Google 博客均被反爬/JS 拦截（详见 §6） | 闭源 | 仅托管 | 无公开基准 | [帮助页（管理 Gemini 记住的个人信息）](https://support.google.com/gemini/answer/16598625) · [博客（UK 个性化功能）](https://blog.google/company-news/inside-google/around-the-globe/google-europe/united-kingdom/gemini-launches-new-personalisation-features-in-the-uk/) |
| **AWS Bedrock AgentCore Memory** | 托管"短期 + 长期"记忆服务 | 短期：`CreateEvent` 写事件→按 `sessionId` 归组，`ListSessions/ListEvents/GetEvent` 回放，事件可挂 metadata（**不加密，勿放敏感内容**）；长期：异步 **extraction + consolidation** 从原始事件抽 insights，`RetrieveMemoryRecords` 做语义检索；策略三档：**built-in** / **built-in overrides**（可改 prompt、用你账号里的 Bedrock 模型）/ **self-managed**（完全自管 pipeline） | 闭源（托管服务，SDK 开源） | 托管（AWS） | 未见官方记忆基准分数（**未找到公开资料**） | [Memory 总览](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory.html) · [记忆类型](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-types.html) · [策略](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-strategies.html) |
| **Azure AI Foundry Agent Service memory**（preview） | 托管记忆存储 + memory search tool | `MemoryStore` 绑定 chat model + embedding model；开关：`chat_summary_enabled` / `user_profile_enabled` / `procedural_memory_enabled`；`default_ttl_seconds` 全量 TTL（0=不过期，更新会重置 last-updated）；`scope` 分片（`{{$userId}}` / `x-memory-user-id` 头 / Entra TID+OID 兜底）；工具侧 `update_delay`（默认 300s 静默后更新）；支持记忆条目级 CRUD、按 scope 删、删整库 | 闭源（SDK 开源） | 托管（Azure，preview 条款） | 未见官方记忆基准分数（**未找到公开资料**） | [Create and use memory](https://learn.microsoft.com/en-us/azure/ai-foundry/agents/how-to/memory-usage) |
| **阿里云百炼 记忆库** | 国内云厂商的托管长期记忆 | 三类记忆：**事实记忆**（自动抽取的关键事件）/ **用户画像**（按自定义模板抽结构化属性）/ **技能记忆**（从轨迹归纳可复用方法）；记忆规则可配（事实规则、画像规则各最多 50 条/库）、有**有效期**（默认 180 天）、抽取策略分 **Pro / Lite**；检索 `/memory_nodes/search`（`top_k`、`min_score` 默认 0.3，Pro 生效）；控制台含 Playground / 记忆观测 / 记忆审计；接入方式含 REST、MCP Server、CLI、Agent Skill | 闭源 | 托管（阿里云），**2026-08-20 10:00 起正式商业化计费** | 未见官方基准分数（**未找到公开资料**） | [记忆库](https://help.aliyun.com/zh/model-studio/memory-library) · [长期记忆 API](https://help.aliyun.com/zh/model-studio/long-term-memory) |
| **智谱 Managed Agents · 记忆（Memory Store）** | Agent 平台内"记忆即文件"的持久存储 | 创建 Store（可预置条目）→ 挂载到会话（`read_only` / `read_write`）→ 记忆以**文件形式出现在沙箱 `/mnt/memory/`**，agent 用普通文件工具读写；每次写入生成**不可变版本记录**，可回溯、可脱敏、可审计；文档含"冲突与 Multi Agent"专节 | 闭源 | 托管（BigModel Managed Agents，beta） | 未见官方基准分数（**未找到公开资料**） | [记忆（Memory Store）](https://docs.bigmodel.cn/cn/managed-agents/memory-stores) |
| **火山方舟 持久化记忆** | 字节系 Agent 平台的持久记忆 | 文档存在"持久化记忆"、"用 **Dream** 整理长期记忆"、"上下文压缩"三条产品线；**正文未抓取成功**（见 §6） | 闭源 | 托管（火山引擎） | 未见官方基准分数 | [持久化记忆](https://docs.volcengine.com/docs/ark/persistent-memory?lang=zh) · [Dream 整理长期记忆](https://docs.volcengine.com/docs/ark/dream-overview?lang=zh) |
| **TiMem** | 中文团队的"预测式认知调节引擎"，主打**时序层级记忆树** | **5 级 TMT**：L1 事实片段 → L2 会话摘要 → L3 日模式 → L4 周趋势 → L5 稳定 persona；语义引导的跨层巩固（无需微调）；**复杂度感知召回**（按查询难度决定检索层级/范围），宣称召回 token 减少 52.20% | 开源，**双许可**：核心引擎 Apache 2.0，tools/cloud-service/docs 为 MIT | 两者都有：`api.timem.cloud` / `console.timem.cloud`（中国）+ 自托管（`timem setup wizard`，Docker 起库） | LoCoMo **75.30%**、LongMemEval-S **76.88%**、召回 token **-52.20%** **【厂商自报，未经独立复现】**（论文进 ACL 2026 Findings） | [仓库](https://github.com/TiMEM-AI/timem) · [论文 2601.02845](https://arxiv.org/abs/2601.02845) |

---

## 2. 基准数字专章（含可比性警告）

### 2.1 各家自报汇总

| 系统 | LoCoMo | LongMemEval | DMR | BEAM 1M / 10M | 其他 | 出处 |
|---|---|---|---|---|---|---|
| Mem0 | **92.5** | **94.4** | — | **64.1 / 48.6** | mean tokens 6,956 / 6,787 / 6,719 / 6,914 | [评测页](https://docs.mem0.ai/core-concepts/memory-evaluation)、[README](https://github.com/mem0ai/mem0) |
| Zep | **75.14%±0.17**（更正后，10 次均值） | 准确率最高 +18.5%（相对基线） | **94.8%**（vs MemGPT 93.4%） | — | 延迟 -90% | [arXiv 2501.13956](https://arxiv.org/abs/2501.13956)、[争议记录](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md) |
| MemOS | **88.83** | **89.20** | — | **— / 56.75** | PersonaMem v2 40.58、HaluMem 80.91；OpenClaw 任务完成率 36.63%→50.87% | [README](https://github.com/MemTensor/MemOS) |
| TiMem | **75.30%** | **76.88%**（LongMemEval-S） | — | — | 召回 token -52.20% | [README](https://github.com/TiMEM-AI/timem) |
| Mem0（旧算法，用于对比） | 71.4 | 67.8 | — | — | — | [README 表格](https://github.com/mem0ai/mem0) |
| Memobase | — | — | — | — | 自称比 mem0 便宜 5×、快 5×（自家实验报告） | [cost 页](https://docs.memobase.io/cost) |

### 2.2 为什么这些数字**不能横向比较**

1. **检索预算不同**：Mem0 明确写"top_200 retrieval budget、single-pass、无 agentic loop"，而多数论文用较小 top_k 或允许重排；预算越大 LoCoMo/LongMemEval 越容易被"刷高"（Mem0 自己也承认小基准可被激进检索抬高，见[评测页的 Interpreting Results](https://docs.mem0.ai/core-concepts/memory-evaluation)）。
2. **judge 不同**：Mem0 自述分数有 ±1 分置信区间，源于 judge 不一致；TiMem 的 75.30 与 Mem0 的 92.5 大概率不是同一 judge/同一答案解析协议。
3. **分母口径不同**：这正是 Zep/Mem0 争议的根因——Zep 早期把被排除的 adversarial 类别的**正确数**算进分子、分母却不含该类，导致虚高（详见 2.3）。
4. **托管 ≠ 开源**：Mem0 明写"分数来自托管平台，含 OSS SDK 没有的私有优化"。拿 OSS 自建复现不到同样分数是设计使然，不是 bug。
5. **自建 benchmark 有利益冲突**：MemOS 的 10 项分数全部跑在自家 [OmniMemEval](https://github.com/MemTensor/OmniMemEval) 上；BEAM 由 Mem0 主导（[memory-benchmarks](https://github.com/mem0ai/memory-benchmarks)）。**基准作者=被测方**时，只能当"厂商自报"读。

### 2.3 唯一有公开第三方复现记录的一场争议（Zep vs Mem0，2025-05）

- Mem0 CTO 在 `getzep/zep-papers` issue #5 公开复现：把 Zep 的 LoCoMo 评测按其论文协议重跑，得 **58.44% ± 0.20**，而非 Zep 宣称的 84%；指出三处问题：① 准确率分子/分母口径错误（虚高约 25.56 个百分点）；② 改了 `system_prompt` 与检索 `TEMPLATE`，与其他基线不一致；③ 只跑单次，而 Mem0 报 10 次均值。原文：[issue #5 全文存档](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md)。
- Zep CEO 公开回复：**承认算错**，更正为 **75.14% ± 0.17（10 次运行）**，并坚持对 Mem0 方法论的批评（Zep 的时间戳语义、并行 vs 串行检索导致延迟被罚）。
- 这场争论的方法论教训，比任何单个分数都值钱：**报告记忆基准时必须同时给出** judge 模型、top_k、类别分母、运行次数与方差、以及 prompt/template 是否被改。

---

## 3. 分系统详述

### 3.1 Mem0（mem0.ai）

**定位**：通用"记忆层"，把 add/search 两个原语做成一门生意；同时卖 SDK（开源）与 Platform（托管）。

**记忆架构（写入→检索）**，官方六阶段（[评测页 Architecture Overview](https://docs.mem0.ai/core-concepts/memory-evaluation)）：
1. 会话异步进入 pipeline（agent 回复之后再处理）；
2. Context Lookup：找相关旧记忆避免重复；
3. **Distill**：单次 LLM 调用产出 **ADD-only** 事实；
4. hash 去重 + 向量化；
5. **Graph Memory / 实体链接**：抽实体（专有名词、引号文本、复合名词短语）并跨记忆连边；
6. **Temporal Reasoning**：独立 pass 读"新记忆 + 源对话 + 日期"，抽事件发生时间、进行/完成状态、时间精度、记忆类型（event/state/plan/preference/relationship/absence）——可异步，写路径不变慢。

**存储三层**：向量库（文本/embedding/时间戳/hash/类别/attributed_to）、图-实体库（实体+embedding+关联 memory id）、SQL（ADD 历史日志 + 滚动消息窗）。**关键设计取舍是 ADD-only：新事实与旧事实并存，不覆盖不删除**——好处是保留时序、不因过早合并丢信息；代价是 knowledge update 类问题天然吃亏（LongMemEval 的 knowledge update 只有 93.6，官方自认是最难的一类）。

**检索**：semantic + BM25（含动词词形还原）+ entity boost + temporal，四路 rank 融合成单一 `score`；temporal 是**加性微调**，不筛掉候选、不压过强语义匹配。

**Graph Memory 的产品化变化（重要）**：2025 年那套"接外部图库（Neo4j/Memgraph/Kuzu/AGE/Neptune）+ `enable_graph` 开关 + 返回 `relations`"**已被废弃**，改为平台内建、始终开启、无需部署；`relations` 恒为空列表。Graph 影响的是**排序**而非返回结构；可视化 Graph view 仅 Pro/Enterprise 有（[Graph Memory 文档](https://docs.mem0.ai/platform/features/graph-memory)）。做迁移的老项目最容易踩这个坑。

**开源 / 许可**：Apache 2.0（[README](https://github.com/mem0ai/mem0)）。OSS 可作库（`pip install mem0ai`，默认 `gpt-5-mini` + `text-embedding-3-small` + 本地 Qdrant `/tmp/qdrant` + SQLite 历史）或 Docker 自托管 server（Postgres + pgvector，带 dashboard、按用户 API key、请求审计日志）（[OSS 总览](https://docs.mem0.ai/open-source/overview)）。

**定价**（[Pricing FAQ](https://docs.mem0.ai/platform/pricing)）：
- 免费额度：注册前 30 天由 Mem0 付模型调用费，限 **10,000 adds + 1,000 retrievals / 月**；
- 30 天后需接自己的 LLM key（BYOK），额度升到 **50,000 adds + 10,000 retrievals / 月**，Mem0 侧不再收钱；不接 key 则新增报错、检索仍可用 1,000 次/月；
- 超限即报错至下月重置；用量通知在 50%/80%/100% 邮件org owner；
- BYOK 下 provider 成本约 **$3.55–5.34 / 1,000 adds**（GPT-6 Luna / Claude Haiku 5.5 / DeepSeek V4.1 Flash via OpenRouter）；
- 旧的 Starter / Growth / Pro **已不再对新账号售卖**，升级要走销售。
- `https://mem0.ai/pricing` 页面正文未抓到（JS 渲染），以上数字取自官方 docs 的 Pricing FAQ，属一手来源。

**OpenMemory**：官方博客定位为"由 Mem0 驱动的本地记忆基础设施，让你的记忆跨任意 AI 应用携带"（MCP 形态），见 [Introducing OpenMemory MCP](https://mem0.ai/blog/introducing-openmemory-mcp)。⚠️ 该博客正文与 `docs.mem0.ai/openmemory/*` 在本次抓取中均被重定向到 docs 首页，**OpenMemory 当前的产品边界/是否仍独立维护未验证**。

---

### 3.2 Zep / Graphiti（getzep.com, github.com/getzep/graphiti）

**定位**：Zep 自称"企业数据的统一上下文层（unified context layer）"，把业务数据、文档、对话合成共享且受治理的上下文；组织形态是 **temporal Context Graph**，规模化由 **Context Lake**（跑在自研图数据库 **Konig** 上）承担（[Zep 文档首页](https://help.getzep.com/overview)）。这是 2026 年明显的一轮 reposition：从"agent memory"升级为"context infrastructure"，并请了 S&P Global 出分析师报告。

**Graphiti 的架构（记忆机制的技术核心）**（[Graphiti 概览](https://help.getzep.com/graphiti/getting-started/overview)）：
- **三元组**：两个实体节点 + 一条关系边；图是"Context Graph = temporal knowledge graph"。
- **时序性（bi-temporal）**：边带时间元数据，记录关系生命周期，支持 point-in-time 查询；与 GraphRAG 的对比表明确写 Graphiti 是"explicit bi-temporal tracking"，矛盾处理是"**temporal edge invalidation**"（旧边失效）而不是 LLM 重写摘要。
- **episodic processing**：数据按 episode 增量摄入，保留 provenance，支持增量抽实体/关系，批量时可并行 LLM 调用但保持时间顺序。
- **检索**：向量 + BM25 全文 + 图遍历融合成单一排序，**无 LLM-in-the-loop rerank**；可按到中心节点的距离重排。
- **可插拔后端**：Neo4j / FalkorDB / Amazon Neptune；LLM/embedding 支持 OpenAI、Azure OpenAI、Gemini、Anthropic。
- **自定义实体类型**：支持领域 schema。

**Zep 平台在 Graphiti 之上加的**：托管 ingestion/retrieval/governance、BYOC；以及 **Observations**——从图中结构模式自动派生的"跨实体、有证据支撑的持久上下文"（决策、承诺、约束、偏好、状态迁移、复发模式、稳定关系），自动去重合并、被更新证据取代时"退役"，**只读**（不能直接增删改），可用 "observation steering" 引导措辞与自定义类型。注意：Observations **仅 Flex Plus 与 Enterprise 可用**（[Observations 文档](https://help.getzep.com/observations)）。这实际上是"遗忘/更新"机制在 Zep 里的落点：事实靠边失效，模式靠 observation 退役。

**开源 / 许可**：Graphiti 开源（[getzep/graphiti](https://github.com/getzep/graphiti)，README 自述 "Build Real-Time Knowledge Graphs for AI Agents"）；**许可证未在本次抓取中逐字核对**（GitHub 页面被导航栏截断），引用前请以仓库 LICENSE 为准。Zep 平台闭源。

**定价**（[getzep.com/pricing](https://www.getzep.com/pricing)，2026-11）：
- 自助套餐按 **credit** 计费：**Flex $125/月**（含 50,000 credits，超出 $25/10k，30 天滚动，600 req/min，5 projects，5 个 Context MCP 席位，10 个自定义实体/边类型）；**Flex Plus $375/月**（含 200,000 credits，超出 $75/40k，1,000 req/min，10 projects，含 Observations / 自定义抽取指令 / Webhooks / Analytics）；
- 免费额度：**10,000 credits/月**（有额外限制）；
- 计费口径很关键：**1 credit = 1 个 ≤350 bytes 的 Episode**，每多 350 bytes +1；webhook ⅛ credit；**检索、存储、thread、user、图存储全部 0 credit**——即它按"写入的原始文本量"收费，而不是按查询收费；
- 部署三档：Cloud / Cloud + 自带加密密钥（BYOK）/ BYOC（进你 VPC）；SOC 2 Type II、HIPAA BAA。

**基准**：DMR **94.8% vs MemGPT 93.4%**；LongMemEval 准确率最高 **+18.5%**、延迟 **-90%**——均出自 Zep 自家作者的 [arXiv:2501.13956](https://arxiv.org/abs/2501.13956)，**【厂商自报，未经独立复现】**。LoCoMo 一栏见 §2.3：**84% →（Mem0 复现 58.44%）→ 更正 75.14%±0.17**，**【有争议】**。

---

### 3.3 Letta（原 MemGPT, letta.com）

**定位**："有状态 agent"平台——不是卖"记忆 API"，而是卖"一个会自己管理记忆的 agent runtime"。官方首页原话：agent "learn from experience and improve with use"，harness 完全开源。

**架构已经换代（2026 现状，务必注意）**：
- **MemFS（现行）**：agent 的长期记忆是一个**属于 agent 的 git 仓库**，cloud agent 由 Letta 托管，本地 agent 落在本机。MemFS 把仓库**投影**成真实 checkout，agent 用普通文件工具读写；提交并 push 后才"成为它在所有地方的记忆"。文件为 Markdown + YAML frontmatter（`name` / `description`），记忆按**路径寻址**：`persona` 标签 → `persona.md`（[MemFS](https://docs.letta.com/concepts/memfs)）。
  - **上下文加载规则**：根目录文件（`MEMORY.md` 索引除外的记忆文件）每轮进 system prompt；**带自己 `MEMORY.md` 索引的子目录不进上下文**，直到 agent 顺着"路标"去读——这是它做 context 精简的核心手法。
  - **没有默认语义/向量索引**：靠文件搜索与读取；要关键词/语义/混合检索需装 [MemFS Search mod](https://github.com/letta-ai/mods/tree/main/packages/memfs-search)（关键词无需额外依赖，语义需 [QMD](https://github.com/tobi/qmd) 建索引）。会话历史检索是另一套（Cloud 支持 full-text/vector/hybrid，本地目前仅全文）。
  - **更新与并发**：每次记忆编辑都 commit（有版本史与冲突解决）；dreaming / memory doctor 等记忆子 agent 用 **git worktree** 并发改记忆而不阻塞主 agent。
- **写入与巩固**：`/init` bootstrap 或刷新项目记忆；`/remember <事实>` 显式写入（agent 自己决定放哪个文件并 commit）；`/doctor` 审计放置、重复与 system prompt token 占用；**dreaming** 用后台子 agent 复盘近期会话、提炼经验、更新记忆，触发条件可设为"完成 N 个 step 后"或"context 被压缩时"，可选 "Agent reviews before applying"（二次后台评审，更费 token，不问你审批）（[Memory & dreaming](https://docs.letta.com/configuration/memory)）。
- **sleep-time compute（前身/理论）**：2025-04-21 的研究博客 + 论文 [arXiv:2504.13171](https://arxiv.org/abs/2504.13171)。机制是"一个 agent 变两个"：**primary agent** 负责对话与工具，**不给它编辑 core memory 的工具**；**sleep-time agent** 独占 core memory（memory blocks）编辑权，并可管理自己的 in-context memory；两者可用不同模型（对话用快模型，sleep-time 用强模型），频率可调。动机：MemGPT 单 agent 既对话又改记忆 → 慢且不可靠、记忆增量累积会变乱（[Sleep-time Compute 博客](https://www.letta.com/blog/sleep-time-compute)）。**2026 的 "dreaming" 就是这条线在产品里的名字**。
- **legacy（V1 SDK，仍文档在册）**：memory blocks（in-context 核心记忆）、recall memory（对话历史）、**archival memory**（显式收藏 + passages 检索）、以及 **Agent File (.af)** 作为 agent 的导入导出容器（[V1 SDK Context hierarchy](https://docs.letta.com/v1-sdk/memory/context-hierarchy)、API 侧 `export_file` / `import_file`）。新项目不要从这套开始。

**开源 / 许可**：harness 开源（[letta-ai/letta-code](https://github.com/letta-ai/letta-code)，首页写 "fully open source"）；具体 LICENSE 本次未逐字核对。

**托管 vs 自托管**：Letta Cloud（cloud agents、Cloud sandboxes、Teleportation、hosted MCP）／自托管 **App Server**（完整 runtime 自己跑）／本地 CLI + Letta Desktop。

**定价**（[docs.letta.com/pricing](https://docs.letta.com/pricing)）：
- **Free $0**：agent 数受限（免费版限 3 个 stateful agent）、**每个记忆仓库 5 MiB**、Letta Auto 用量受限、可 BYOK（含 ChatGPT/Codex、Kimi、Z.AI 等 coding plan）；
- **Pro $20/月**：Letta Auto 周+月配额、超出按量、**最多 20 个 stateful agent**、**每个记忆仓库 50 MiB**；
- Teams Pro（含 Pro 全部 + 共享资源/权限）、Developer Plan（API key、纯按量、agent 数不限）；
- 计费细节：API 上服务端工具按 **$0.00015/秒** CPU 计；远程 MCP 工具由 MCP 方计费；内置工具免费（web search/fetch 除外）；CLI 的 bash 等客户端工具在你机器上跑，不计费；
- **存储限额的口径**是"每个分支/tag 最新快照里的文件"，不含 git 历史——所以 MemFS 的 git 版本史不吃配额，但大文件会。

**基准**：**未找到公开资料**（Letta 官方文档/定价页均未给记忆基准分数；sleep-time compute 论文的评测是 AIME/GSM 数学推理的 Pareto 改善，不是记忆基准，不能当记忆分数用）。

---

### 3.4 Memobase / Supermemory / LangMem / Memori / MemOS

#### Memobase（memobase.io）
- **定位**：给 AI 应用做"**用户**长期记忆后端"，一句话是 "long-term user memory backend"，愿景是给 AI 应用一个"second brain"（[介绍](https://docs.memobase.io/introduction)）。
- **架构**：**结构化 profile 槽位**（topic/subtopic，如 `interests/movies`）而非"gist 式记忆"。写入路径是 **buffer → 定时/手动 flush → LLM 归并进槽位**；`buffer_flush_interval` 默认 3600s，`max_chat_blob_buffer_token_size` 默认 1024（越大越省 LLM 钱但 profile 更新越滞后）；槽位超 `max_pre_profile_token_size`（默认 128）触发 re-summary，单 topic 子主题超 `max_profile_subtopics`（默认 15）触发重组；`cache_user_profiles_ttl` 默认 1200s（[自托管配置](https://docs.memobase.io/references/local_config)）。
- **检索**：返回**预编译 profile**，因此"查询极快、无需在线分析"；成本可通过槽位数量与单槽 token 上限控制；事件侧可选 embedding（`enable_event_embedding`，provider openai / jina）。
- **多语言**：内置 en / zh / ja 三套 prompt（[介绍页](https://docs.memobase.io/introduction)）——对中文场景是实际优势。
- **开源/许可**：开源（[memodb-io/memobase](https://github.com/memodb-io/memobase)），**许可证本次未逐字核对**。
- **托管/自托管**：云 `app.memobase.io`（dashboard + playground）+ 自托管 `config.yaml`。
- **基准**：无第三方数字；仅自家的"比 mem0 便宜约 5×、快约 5×、mem0 给 gist 而 Memobase 给结构化 profile"对比（[cost 页](https://docs.memobase.io/cost)，指向其 `docs/experiments/900-chats` 技术报告）**【厂商自报，未经独立复现】**。

#### Supermemory（supermemory.ai）
- **定位**："Memory API for the AI era"，把任意原始输入（对话、文本、PDF、图片、音视频、代码、URL、Drive/Notion/Gmail 连接器）变成可搜索的记忆 + profile。
- **架构**：两件自研组件——一个 **learning model**（决定"学什么/怎么学/什么重要/何时忘/建什么关系"）+ 一个 **temporal vector-graph engine**（事实级时序图，内建 vector + FTS + graph）。
  - 摄入流水线：queued → extracting（文本/OCR/转写/取页）→ chunking（按类型）→ embedding → indexing → done；**不做预分块、不选 embedding 模型**，由平台代劳（含 "Contextual Chunking"）。
  - **dreaming**：`done` 只是 chunk 可搜；真"记忆"由第二阶段的 dreaming 把内容过一遍记忆模型，合并/编排进图。`dynamic`（默认，相关文档成组，图质量更高，`done` 之后仍可能继续抽记忆）vs `instant`（本文档立刻单独 dream，每文档多计一次 operation，适合 demo）。
  - 输出三件套：**chunks**（RAG/SuperRAG 接地）、**memories**（图上事实：更新、链接、时间）、**profile**（静态+动态摘要，常驻上下文）。
  - 隔离：`namespace` 硬边界（在 URL 里）、metadata 软维度、**scoped API key 不能跨 namespace**。
  - 同一 `id` 重投会触发 **diff billing**（已见 token 全折扣）。
  - 版本断代：**v3/v4 已弃用，2026-12-31 关停，需迁 v5**。
  - 出处：[How it works](https://supermemory.ai/docs/concepts/how-it-works)、[Graph memory](https://supermemory.ai/docs/concepts/graph-memory)。
- **开源/许可**：**未找到开源主仓的官方说明**（文档站无 self-host 入口，仅 API/SDK/MCP/插件）——按"闭源托管"处理，但标注未验证。
- **基准**：**未找到公开资料**（docs 有 "Comparison" 页但本次未抓到正文，不作为依据）。
- **定价**：**未抓取**（本次未取 billing 页数字）。

#### LangMem / LangGraph BaseStore（LangChain）
- **定位**：SDK 级"让 agent 从交互中学习"的工具箱 + 原生接 LangGraph 的长期记忆 Store；**不是托管记忆服务**。
- **架构**（[LangMem 文档](https://langchain-ai.github.io/langmem/)）：
  - **hot path**：`create_manage_memory_tool(namespace=("memories",))` + `create_search_memory_tool(...)`，agent 在对话中自行增/查，工具把数据写进 LangGraph `BaseStore`；
  - **background**：background memory manager 在对话后自动抽取、合并、更新；
  - 存储：`InMemoryStore`（进程内，重启即失，仅开发）→ 生产用 `AsyncPostgresStore` 等；语义检索由 store 的 `index`（`dims` + `embed`）提供；
  - namespace 即分区（可动态配置）；另有 **prompt optimizer**（优化单 prompt / 复合 system）；
  - 记忆类型覆盖 semantic（事实/画像）、episodic（经历）、procedural（prompt 优化）。
- **开源/许可**：开源（[langchain-ai/langmem](https://github.com/langchain-ai/langmem)），许可证本次未逐字核对。
- **托管/自托管**：自托管为主；LangGraph Platform 部署"默认自带" Long-term Memory Store——即"托管"来自 LangGraph Platform，而非 LangMem 本身。
- **基准**：**未找到公开资料**。

#### Memori（Memori Labs）
- **定位**："memory fabric for enterprise AI" / "agent-native memory infrastructure"。
- **架构**：**SQL 原生**——`Memori(conn=SessionLocal).llm.register(client)` 之后，每次 LLM 调用自动被捕获并落库（支持 sync / async / stream / **Responses API**）；用 `mem.attribution(entity_id=..., process_id=...)` 做归属；同一会话内多轮自动串联。数据库选择面很宽：SQLite / MySQL / Postgres / Oracle / CockroachDB / MongoDB；另有 Knowledge Graph 概念页与 "Advanced Augmentation"。
- **托管/自托管**：两者都有；托管在 `app.memorilabs.ai`，**无 API key 送 100 条记忆，带免费 key 5,000 条/月**（[OpenAI 集成页](https://staging.memorilabs.ai/docs/open-source/llm/openai/)）。
- **开源/许可**：开源（[MemoriLabs/Memori](https://github.com/MemoriLabs/Memori)），**许可证本次未逐字核对**。
- **基准**：**未找到公开资料**。

#### MemOS（MemTensor）
- **定位**："Memory OS for LLM & AI Agents"，把 store / retrieve / manage 统一成一套 API，并声称覆盖 KB、多模态、工具记忆、企业级优化（[README](https://github.com/MemTensor/MemOS)）。
- **架构**：
  - **MemCube**：记忆/知识库作为可组合"立方体"，支持隔离、受控共享、按 user/project/agent 动态组合（多 cube 读写用 `writable_cube_ids` / `readable_cube_ids`）。
  - **图结构记忆**：官方强调"structured as a graph, inspectable and editable by design, **not a black-box embedding store**"。
  - **MemScheduler**：异步摄入，宣称毫秒级延迟、应对高并发。
  - **多模态 + 工具轨迹 + persona** 在同一记忆系统里检索与推理。
  - **记忆反馈与纠错**：用自然语言修正/补充/替换既有记忆。
  - **本地插件**：SQLite + FTS5 + 向量混合检索、智能去重、**分层技能演化（L1 traces / L2 policies / L3 world model）**、多 agent 协作、Memory Viewer；100% 本地。
- **生态**：除 Cloud API 与 Docker 自托管，还出了 **OpenClaw / Hermes / DeepSeek Harness** 的官方插件（cloud 与 local 两种）；DSH 侧以 out-of-tree bundle 方式安装，cloud 插件"fail-open"（云端抖动不打断当前任务）。
- **开源/许可**：**Apache 2.0**（README 明示）。
- **基准**：LoCoMo 88.83、LongMemEval 89.20、PersonaMem v2 40.58、HaluMem 80.91、BEAM-10M 56.75、GDPVal 62.07、LiveCodeBench 64.96、OmniMath 61.00、SWE-Bench 38.46、BrowseComp-Plus 23.85，全部跑在自家 [OmniMemEval](https://github.com/MemTensor/OmniMemEval) **【厂商自报，未经独立复现】**。另有"OpenClaw 接入后平均任务完成率 36.63% → 50.87%"的自家 A/B。

---

### 3.5 大厂内建与云厂商托管

#### OpenAI · ChatGPT memory
- **定位**：产品内个性化记忆，不是 API 产品。
- **架构（按官方 Help）**：Memory 开启后，ChatGPT 可参考**多类来源**：past chats、saved memories、custom instructions、Library/Space 里的文件、连接应用（如 Gmail）内容。它不保留所有细节——"ChatGPT decides which available information is relevant"。
- **两种体验并存**：**improved memory**（持续更新的更广"记忆摘要"）vs **legacy saved memories**（显式条目列表），设置里可切换；摘要"不等于它记得的一切"。
- **可观测性**：回复下方可能出现 **Sources**（过去的 chat / saved memory / 自定义指令 / 文件 / 相关邮件），可点开核对、纠正或删除；分享链接不含 Sources。
- **遗忘/更新**：可在摘要或 saved memory 上改；`Don't mention this again` 只降低未来引用、**不删原始来源**；"Delete and turn off memory" 删摘要里展示的内容并关掉 Memory，**不删聊天**；关掉 "Reference chat history" 后，从历史派生的记忆 30 天内从 OpenAI 系统删除。
- **隔离与例外**：locked chats 可用既有记忆但新消息不个性化；temporary chat 既不读也不写记忆（开始前可选 Unpersonalized，开始后不可改）；Enterprise/Healthcare 的 regulated workspace 里 improved memory **默认关闭**、不在 BAA 覆盖范围、可用 **Project-only memory** 把上下文限制在项目内。
- **保留期**：删除的 saved memory 日志最多保留 30 天（安全/调试）。
- 出处：[Memory in ChatGPT](https://help.openai.com/en/articles/8590148-memory-in-chatgpt)（页面标注 Updated: 5 days ago）。
- **开发者侧**：本次未找到与 ChatGPT memory 对等的"托管记忆 API"官方文档，**未找到公开资料**（不做推断）。

#### Anthropic · Claude memory / projects
- **定位**：消费端"按话题"记忆 + 项目级隔离 + 跨会话 RAG 检索。
- **写入**：**边聊边存 topic**——官方明确对比："Claude saves memory as a set of individual topics as you chat, **rather than summarizing conversations after they end**"；也可直接说 "remember this"。
- **项目**：每个 project 有自己的 memory；项目内同时用"项目记忆 + 项目外聊天记忆"，但**不用其他项目的记忆**；可关 "Use account memory" 让项目记忆完全隔离。
- **检索**：past chat 搜索是 **RAG**，在对话里以 **tool call** 形式出现，结果带引用并可跳到原对话；范围限于"项目外全部聊天"与"各自项目内"。
- **遗忘/更新**：`Pause memory`（保留但不用不写，暂停期间的对话不入记忆）/ `Reset memory`（永久删全部，含项目记忆，不可撤销）；可逐条编辑/删除 topic，改一处对所有后续对话生效。
- **红线（合规亮点）**：默认**不存**健康、种族、族裔、宗教信仰、政治、性别认同等敏感主题（可显式开启，开启后每次保存会提示，且不追溯）；**永不保存**政府证件号、犯罪史、金融账号、移民身份——即使你要求。
- **组织管控**：Team/Enterprise 由 owner 在 Organization settings → Capabilities 开关；**组织级关闭会立即删除全员记忆**；老组织默认关、2026-10-31 后新建组织默认开；HIPAA / 政府平台 / Claude for Teachers 组织**不默认开启**；owner 不能看/改成员的个人记忆。
- **保留**：记忆条目静态加密；删除对话**不会**删除由其产生的记忆条目（需手动删）；若组织设了覆盖 chat 的自定义保留期，除项目记忆外同样适用（超期未更新的条目会被删，可部分删除）。
- **迁移**：支持与其他 AI 服务**导入/导出记忆**（实验性）。
- 出处：[Claude Help: chat search & memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)（页面标注 Updated today）。
- **API 侧**：存在 Claude API 的 **memory tool** 文档页 [platform.claude.com/.../memory-tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)，但本次抓取被跨域重定向拦截，**正文未验证**。

#### Google · Gemini 个性化上下文
- **状态**：**未验证**。官方帮助页（[管理 Gemini 记住的个人信息](https://support.google.com/gemini/answer/16598625)）与 Google 官方博客（[UK 个性化功能上线](https://blog.google/company-news/inside-google/around-the-globe/google-europe/united-kingdom/gemini-launches-new-personalisation-features-in-the-uk/)、[Use past chats to get more personalized responses](https://blog.google/intl/en-ca/feed/use-past-chats-to-get-more-personalized-responses/)）均存在，但正文在本次抓取中被反爬/JS 渲染拦截（`fetch failed` 或仅返回标题）。
- 因此本文**不描述** Gemini 的记忆写入/检索/遗忘机制细节，也不给任何数字。可确认的仅为：Google 把"用过去对话做个性化"作为产品能力对外发布（页面标题与多语言站点均指向 "personalisation"，含 DE/IT/UK 版本）。
- 需要核实时的建议路径：直接浏览器打开上述 help 页（`support.google.com/gemini/answer/16598625`）与 Gemini Apps 设置里的 "Personal context / Memory" 项。

#### AWS · Amazon Bedrock AgentCore Memory
- **定位**：完全托管的记忆服务，解决 agent 无状态问题；同时给短期上下文与长期知识（[Memory 总览](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory.html)）。
- **短期记忆**（[记忆类型](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-types.html)）：单 session 内的原始交互，`CreateEvent` 逐条/批量写事件，事件按 `sessionId` 归组；`ListSessions` / `ListEvents` / `GetEvent` 回放与定位关键时刻；事件可挂 **metadata**（键值），支持按 metadata 过滤检索——但官方明确 "**not meant to store sensitive content, as it is not encrypted with customer managed key**"。
- **长期记忆**：从原始事件**异步**抽取（Extraction）+ 与既有信息**合并**（Consolidation），只保留摘要/事实/偏好这类关键洞察；读取用 `GetMemoryRecord` / `ListMemoryRecords` / **`RetrieveMemoryRecords`（语义检索）**。
- **策略三档**（[Memory strategies](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-strategies.html)）：**built-in**（零配置、预置算法、存储成本更高）/ **built-in overrides**（沿用托管 pipeline 但可改 prompt、可用你账号内的 Bedrock 模型，存储成本更低）/ **self-managed**（抽取合并 pipeline 完全自管，schema/namespace 自定，需自建基础设施，存储成本最低）。**不配策略 = 不产生长期记忆记录**；同一 memory 资源可混用内置与自定义策略。
- **定价**：本次未抓取，**未找到可引用数字**。

#### Microsoft · Azure AI Foundry Agent Service memory（preview）
- **定位**：托管长期记忆 + 可挂到 agent 的 memory search tool（[Create and use memory](https://learn.microsoft.com/en-us/azure/ai-foundry/agents/how-to/memory-usage)）。
- **MemoryStore**：绑一组 **chat model + embedding model**；`MemoryStoreDefaultOptions` 控制抽取行为——`chat_summary_enabled` / `user_profile_enabled` / `procedural_memory_enabled` / `default_ttl_seconds`；`user_profile_details` 是**自然语言的取舍指令**（例："优先航班偏好与饮食禁忌"或"避免年龄、财务、精确位置、凭据"），用来约束"抽什么、汇总什么、写进长期记忆什么"。
- **隔离**：`scope` 分片；挂 tool 时用 `{{$userId}}` 自动解析——优先取 `x-memory-user-id` 请求头（代理/后端代调用场景），否则回落到调用方 Entra 的 **TID + OID**（前端直连场景）。
- **更新节奏**：tool 侧 `update_delay`（秒），默认 **300s** 静默后更新；低层 API 可传 0 立即更新，并可用 `previous_update_id` 串联多次更新（更新是长耗时操作，官方提示**约 1 分钟**）。
- **忘记**：TTL 全量生效（直接命令、抽取合并、item 级 CRUD 都算），记忆被更新并合并时**重置 last-updated**；`default_ttl_seconds=0` 表示不过期；TTL 只对 TTL 能力上线后新建的 store 生效。删除支持 item 级、**按 scope**（应对用户数据删除请求）、整库（不可逆）。
- **形态**：Python/C#/JS/Java SDK + REST；API version 例 `2025-11-15-preview`；受 Azure "Previews" 条款约束。

---

### 3.6 中文生态

#### 阿里云百炼 · 记忆库（Model Studio Memory）
- **定位**：给大模型补"跨会话长期记忆"，自动抽取对话关键信息并持久化，检索后注入上下文（[记忆库](https://help.aliyun.com/zh/model-studio/memory-library)）。
- **三类记忆**：**事实记忆**（自动抽取的关键事件/信息，如"用户每天上午 9 点需要喝水提醒"，适合动态事件）、**用户画像**（按自定义模板抽的结构化属性，如年龄/职业/爱好）、**技能记忆**（从**可复用轨迹**归纳任务方法，含技能名/描述/内容）。
- **记忆规则**：每个记忆库最多 **50 条事实记忆规则 + 50 条用户画像规则**；事实规则可配规则指令、自动更新、**记忆过期时间**、抽取策略版本（**Pro / Lite**）；画像规则逐字段定义名称/描述/初始值/策略版本。
- **默认值**：每个账号自带一个**不可删除**的默认记忆库，预置一条"默认项目"事实记忆规则，**有效期 180 天**。
- **检索**：`/memory_nodes/search`，用 `messages` 传对话、`top_k` 控制召回数、`min_score` 为 **Pro 版本**生效的最小分数阈值（默认 **0.3**）。
- **运维与治理**：控制台有 Playground、**记忆观测**（对照会话消息与记忆变更）、**记忆审计**（筛选变更事件、看前后快照）、用量（库数量/存储/调用）；检索调试可只读挂载以免测试互相污染（这条在智谱文档里也强调，见下）。
- **接入方式**：REST API、**MCP Server**、CLI、**Agent Skill**；多应用可共享同一记忆库。
- **商业化**：**2026-08-20 10:00（北京时间）起正式计费**，Add/Search 分 Pro 与 Lite 策略版本计价（[计费说明](https://help.aliyun.com/zh/model-studio/memory/billing)）。
- **开源/托管**：闭源、纯托管。**基准**：**未找到公开资料**。

#### 智谱 BigModel · Managed Agents 记忆（Memory Store）
- **定位**：Managed Agents 里"记忆即文件"的持久层。官方一句话把边界讲得很清楚：**会话是短暂的**（沙箱与对话历史随会话结束封存），**Memory Store 是持久的**（可挂到任意多个会话，随时审计每次变更）（[记忆](https://docs.bigmodel.cn/cn/managed-agents/memory-stores)）。
- **机制**：
  1. 建 Memory Store（可预置初始内容；`name` 1–255 字符、`description` ≤1024、`metadata` 最多 16 个 string 键值）；
  2. 创建会话/定时任务时把 Store **挂载为资源**，权限 `read_only` 或 `read_write`（官方建议评测时用只读挂载，避免用例互相影响）；
  3. 记忆以**文件**形式出现在沙箱 **`/mnt/memory/`**，agent 用普通文件工具读写——与 Letta MemFS 的"文件即记忆"思路同源，但落点在托管沙箱里；
  4. 每次写入产生**不可变版本记录**，可回溯、可脱敏；控制台可查看/添加/编辑条目并按版本记录查"改了什么、谁改的"。
- **重要边界**：**单次会话历史不会自动变成长期记忆**——必须显式沉淀进 Store。
- **接入**：REST，需带 `zai-version: 2026-05-26` 与 `zai-beta: managed-agents-2026-09-22` 头（Beta）。
- **开源/托管**：闭源、托管。**基准**：**未找到公开资料**。

#### 火山引擎 · 火山方舟（Managed Agents）
- **状态**：文档站导航可确认三条相关产品线——**持久化记忆**、**用 Dream 整理长期记忆**、**配置上下文压缩**；但页面正文在本次抓取中被截断（返回的是整站导航壳），**机制细节未验证**。
- 入口：[持久化记忆](https://docs.volcengine.com/docs/ark/persistent-memory?lang=zh) · [Dream 整理长期记忆](https://docs.volcengine.com/docs/ark/dream-overview?lang=zh) · [配置上下文压缩](https://docs.volcengine.com/docs/ark/context-compaction?lang=zh)。
- 值得注意的行业信号：字节与 Letta/Supermemory 用了同一个词 **Dream / dreaming** 来描述"离线整理记忆"，说明"后台巩固"已成为 2026 年的事实标准配置，而不再是 Letta 的差异点。

#### TiMem（TiMEM-AI）
- **定位**："Predictive Cognitive Regulation Engine"，用 **Temporal-Hierarchical Memory (TMT)** 支撑长程任务（[README](https://github.com/TiMEM-AI/timem)）。
- **架构（5 级 TMT，官方给的例子最直观）**：
  - L1 抽事实 → "User wants to learn Python"
  - L2 会话摘要 → "User started Python learning journey"
  - L3 日模式 → "User is actively learning Python this week"
  - L4 周趋势 → "User's learning schedule is weekday evenings"
  - L5 稳定 profile → "User = Python developer in training"
  - 检索时先做**复杂度分析**，再决定从哪层开始"Hierarchical Recall"，从而"平衡精度与效率"（宣称召回 token -52.20%）；跨层巩固是**语义引导、无需微调**。
- **开源 / 许可**：**双许可**——核心引擎（`timem/`、`storage/`、`services/`、`llm/`、`migration/`）**Apache 2.0**；工具与云服务（`tools/`、`cloud-service/`、`docs/`）**MIT**。
- **托管 vs 自托管**：云服务 `api.timem.cloud`（控制台 `console.timem.cloud`，中国区；国际站 timem.ai 称"即将上线"）+ 自托管（`git clone` + `timem setup wizard`，或手动 `pip install -e .` + `migration/docker-compose up -d`）。
- **基准**：LoCoMo **75.30%**、LongMemEval-S **76.88%**、召回 token **-52.20%** **【厂商自报，未经独立复现】**，论文进 **ACL 2026 Findings**（[arXiv:2601.02845](https://arxiv.org/abs/2601.02845)）。
- **注意**：TiMem 的 75.30 与 Mem0 的 92.5 同时被称作"SOTA"，直接对比会得出相反结论——这正是 §2.2 说的口径问题，**不要拿这两个数排名**。

---

## 4. 横向观察（这一面真正的分水岭）

1. **"记忆"正在从"检索问题"变成"文件系统 / 数据库问题"。** 2026 年最明显的架构共识是**把记忆做成 agent 能用普通工具读写的持久介质**：Letta 的 MemFS（git 仓库投影成 checkout）、智谱的 `/mnt/memory/`、Supermemory 的 documents+graph、Memori 的 SQL 表、MemOS 的 MemCube。相比 2024 年"向量库 + 相似度 top-k"，这批系统的共同点是**可检查、可 diff、可回滚、可审计**——企业采购真正在意的是这个，不是召回率小数点。
2. **"后台巩固"成了标配，名字都趋同。** Letta "dreaming"（源于 sleep-time compute）、Supermemory "dreaming"（dynamic/instant）、火山方舟 "Dream"、Zep "Observations"、Mem0 "temporal reasoning pass"、阿里"技能记忆从轨迹归纳"——本质都是**把写入从请求路径挪到离线路径**，顺带解决"记忆越攒越乱"。
3. **时效性（temporal）是 2025–2026 的主战场。** Zep 的 bi-temporal + 边失效、Mem0 的 temporal reasoning + ADD-only、Supermemory 的 temporal graph、TiMem 的 5 级时间树——四家路线完全不同，但都在解决同一个问题：**"什么时候为真"和"现在是否还为真"**。这也解释了为什么 knowledge update 类指标普遍是各家最弱项（Mem0 自认 93.6 是其最难类别）。
4. **基准已进入"不可信但不可缺"的阶段。** 唯一一次公开、可复现的相互复现（Mem0 vs Zep）就以"一方算错 25 个百分点"收场。选型时**更该看公开的评测脚手架**（Mem0 开源了 [memory-benchmarks](https://github.com/mem0ai/memory-benchmarks)、MemOS 开源了 [OmniMemEval](https://github.com/MemTensor/OmniMemEval)）能不能在你自己的数据上跑，而不是看排行榜。
5. **计费口径差异极大，直接决定成本结构。** Zep 按**写入 episode 的字节数**计费（检索/存储/用户全免费）；Mem0 按 **adds + retrievals 次数**限流（BYOK 后由你的 provider 付钱）；Letta 按**记忆仓库快照体积**（5/50 MiB）+ 模型用量；AWS/Azure/阿里/智谱按各家云资源与调用计。做 TCO 时，"检索免费"和"存储免费"是两种完全不同的曲线。
6. **大厂内建记忆(消费端)与托管记忆 API(开发端)是两条互不相通的产品线。** OpenAI/Anthropic/Google 的记忆是**产品功能**，没有对等的托管记忆 API（至少本次未找到）；真正卖"记忆 API"的是 Mem0/Zep/Supermemory/AWS/Azure/阿里/智谱。这意味着"用大厂模型 + 第三方记忆层"在 2026 仍是最常见组合。
7. **合规红线开始写进文档。** Anthropic 明确列出"永不保存"的数据类型并默认屏蔽敏感主题；Azure 用 `user_profile_details` 让开发者用自然语言排除敏感字段；AWS 提示事件 metadata 不加密；OpenAI 给 regulated workspace 默认关记忆并支持 Project-only。**这是从 demo 走向采购的必要条件**。

---

## 5. 选型速查（按场景）

| 场景 | 首选 | 理由 |
|---|---|---|
| 要最快接进现有 app、接受托管 | Mem0 Platform / Supermemory | add/search 两原语 + 成熟 SDK + 多框架集成（Mem0 自述 22 个集成） |
| 需要"事实随时间演化、可 point-in-time 查询" | Zep / Graphiti | 唯一把 bi-temporal + 边失效做成核心抽象的；Graphiti 可先自建验证 |
| 想让 agent 像程序员一样"维护自己的记忆文件" | Letta MemFS / 智谱 Memory Store | git 版本化 / 不可变版本记录 + 审计；可 diff 可回滚 |
| 必须完全私有化、数据不出内网 | Mem0 OSS / MemOS 自托管 / Memobase / TiMem | Apache 2.0 或双许可；MemOS 需 Neo4j + Qdrant，TiMem 需 Docker 起库 |
| 已有 Postgres、不想引入新存储 | Memori / LangMem + AsyncPostgresStore | 记忆就是表 / 就是 store，运维面最小 |
| 中文用户画像、要结构化槽位而非 gist | Memobase / 阿里百炼记忆库 | 原生 zh prompt / 画像模板 + 技能记忆 |
| 已在 AWS/Azure/阿里/智谱 生态内 | 对应云厂托管记忆 | 鉴权、VPC、计费、合规一体化，省集成成本 |
| 需要"可审计、可脱敏、多 agent 共享" | 智谱 Memory Store / Zep Enterprise | 版本记录 + 审计 / 治理 + BYOC |

---

## 6. 未找到 / 未能验证清单（按"绝不编造"原则显式列出）

**抓取失败、正文未验证**
1. **Google Gemini 个性化上下文**：`support.google.com/gemini/answer/16598625`、`blog.google/.../gemini-launches-new-personalisation-features-in-the-uk/`、`blog.google/intl/en-ca/feed/use-past-chats-...` 全部只返回标题或 `fetch failed`。→ 机制与设置项细节**未验证**，本文未描述。
2. **Anthropic Claude API memory tool**：`platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool` 被跨域重定向拦截。→ 该文档**存在**，内容**未验证**。
3. **火山方舟 持久化记忆 / Dream**：返回整站导航壳，正文被截断。→ 仅确认产品线存在。
4. **Mem0 官网 pricing 页**（`mem0.ai/pricing`）：JS 渲染，正文空。→ 数字改用一手 docs 的 Pricing FAQ。
5. **Mem0 OpenMemory**：博客正文截断、`docs.mem0.ai/openmemory/*` 重定向到 docs 首页。→ 当前产品边界**未验证**。
6. **Supermemory billing/pricing**：未抓取。→ 无价格数字。
7. **Zep / Grafiti LICENSE**：GitHub 页面被导航栏截断，未读到 LICENSE。→ **许可证未逐字核对**（Graphiti 是否 Apache 2.0 需自行确认）。
8. **Memobase / LangMem / Memori 的 LICENSE**：同上，仅确认仓库存在、开源可自托管，**具体许可未逐字核对**。

**确实未找到公开资料**
9. **Letta 的记忆基准分数**：官方 docs/pricing 均无。（sleep-time compute 论文的 AIME/GSM 是推理任务评测，不能当记忆分数。）
10. **Supermemory、LangMem、Memori、Memobase 的第三方基准复现**：均无。
11. **AWS AgentCore Memory、Azure Foundry memory、阿里百炼记忆库、智谱 Memory Store 的记忆基准分数**：均无公开数字。
12. **OpenAI 对等的"托管记忆 API"**：未找到（ChatGPT memory 是产品功能，非 API 产品）。
13. **各家的"第三方独立复现"**：除 Zep 的 LoCoMo 一例外，**没有任何系统存在公开的第三方复现记录**。所有厂商基准数字因此都应读作"厂商自报，未经独立复现"。

---

## 7. 主要来源清单

**Mem0**：[Graph Memory](https://docs.mem0.ai/platform/features/graph-memory) · [Memory Evaluation](https://docs.mem0.ai/core-concepts/memory-evaluation) · [Pricing FAQ](https://docs.mem0.ai/platform/pricing) · [OSS Overview](https://docs.mem0.ai/open-source/overview) · [README (Apache 2.0)](https://github.com/mem0ai/mem0) · [OpenMemory MCP 博客](https://mem0.ai/blog/introducing-openmemory-mcp) · [memory-benchmarks](https://github.com/mem0ai/memory-benchmarks)
**Zep / Graphiti**：[Zep 文档](https://help.getzep.com/overview) · [Graphiti 概览](https://help.getzep.com/graphiti/getting-started/overview) · [Observations](https://help.getzep.com/observations) · [Pricing](https://www.getzep.com/pricing) · [arXiv:2501.13956](https://arxiv.org/abs/2501.13956) · [Graphiti repo](https://github.com/getzep/graphiti) · [Zep/Mem0 争议全文](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md)
**Letta**：[Docs](https://docs.letta.com/) · [MemFS](https://docs.letta.com/concepts/memfs) · [Memory & dreaming](https://docs.letta.com/configuration/memory) · [Pricing](https://docs.letta.com/pricing) · [V1 SDK Context hierarchy](https://docs.letta.com/v1-sdk/memory/context-hierarchy) · [Sleep-time Compute](https://www.letta.com/blog/sleep-time-compute) · [letta-code](https://github.com/letta-ai/letta-code)
**Memobase**：[Intro](https://docs.memobase.io/introduction) · [Features](https://docs.memobase.io/features) · [Cost](https://docs.memobase.io/cost) · [Self-host config](https://docs.memobase.io/references/local_config) · [repo](https://github.com/memodb-io/memobase)
**Supermemory**：[How it works](https://supermemory.ai/docs/concepts/how-it-works) · [Graph memory](https://supermemory.ai/docs/concepts/graph-memory)
**LangMem**：[Docs](https://langchain-ai.github.io/langmem/) · [repo](https://github.com/langchain-ai/langmem)
**Memori**：[OpenAI 集成](https://staging.memorilabs.ai/docs/open-source/llm/openai/) · [repo](https://github.com/MemoriLabs/Memori)
**MemOS**：[README (Apache 2.0)](https://github.com/MemTensor/MemOS) · [文档](https://memos-docs.openmem.net/) · [arXiv:2507.03724](https://arxiv.org/abs/2507.03724) · [OmniMemEval](https://github.com/MemTensor/OmniMemEval)
**OpenAI**：[Memory in ChatGPT](https://help.openai.com/en/articles/8590148-memory-in-chatgpt)
**Anthropic**：[Chat search & memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context) · [API memory tool（未验证）](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
**Google**：[Gemini 记住的个人信息（未验证）](https://support.google.com/gemini/answer/16598625) · [UK 个性化博客（仅标题）](https://blog.google/company-news/inside-google/around-the-globe/google-europe/united-kingdom/gemini-launches-new-personalisation-features-in-the-uk/)
**AWS**：[Memory](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory.html) · [Memory types](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-types.html) · [Memory strategies](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-strategies.html)
**Microsoft**：[Create and use memory in Foundry Agent Service](https://learn.microsoft.com/en-us/azure/ai-foundry/agents/how-to/memory-usage)
**阿里云**：[记忆库](https://help.aliyun.com/zh/model-studio/memory-library) · [长期记忆 API](https://help.aliyun.com/zh/model-studio/long-term-memory)
**智谱**：[记忆（Memory Store）](https://docs.bigmodel.cn/cn/managed-agents/memory-stores)
**火山引擎**：[持久化记忆](https://docs.volcengine.com/docs/ark/persistent-memory?lang=zh) · [Dream](https://docs.volcengine.com/docs/ark/dream-overview?lang=zh)
**TiMem**：[repo（双许可）](https://github.com/TiMEM-AI/timem) · [arXiv:2601.02845](https://arxiv.org/abs/2601.02845)
