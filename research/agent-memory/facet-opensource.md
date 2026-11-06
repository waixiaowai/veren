# Agent 记忆系统：开源框架选型与工程落地实践（2025–2026）

> **检索时点：2026-11-06（Asia/Shanghai）。** 所有 star / release / 最后 push 时间均为该时点通过 GitHub REST API 实测所得，会随时间变化，引用时请注明"截至 2026-11-06"。
> **证据分级**：本文严格区分三类陈述 —— ① **官方宣称**（README / 官方文档 / 厂商博客）；② **社区实测**（GitHub issue、论坛、HN 讨论、第三方审计）；③ **本文推断**（基于前两者的判断，明确标注）。

---

## 0. 结论速览

**开源三强（按"能上生产"的综合判断，不只是 star）**

| 排名 | 项目 | 一句话理由 |
|---|---|---|
| 1 | **mem0ai/mem0** | 生态与集成最广、抽象最薄（`add`/`search` 两个原语），出问题最容易替换；但 v2 的 ADD-only 架构把冲突消解甩给了你 |
| 2 | **getzep/graphiti** | 唯一把"事实有效期"做成一等公民的开源实现（bi-temporal），冲突靠"失效而非删除"结构性解决；代价是你要自己运维图数据库 |
| 3 | **topoteretes/cognee** | 2026 年迭代最猛的 graph+vector 双层方案，可完全本地无 LLM 跑，ontologies 可插；成熟度略逊于前两者但上升最快 |

**一个反常识结论（本文最重要的一条）**

> 在**编码类 agent** 这个记忆需求最强烈的场景里，2025–2026 的事实标准不是向量库，而是**文件 + 全量注入 + 按需读取**。
> 三大厂商中唯一做成"自动记忆产品"的是 GitHub Copilot（服务端记忆库 + 90 天 TTL + 投票淘汰）；Cursor 则把 Memories 功能**直接删除**，让用户把记忆导出成 `.mdc` 规则文件 —— 官方给出的理由与用户自己的结论一致：*"它们跟 .mdc 文件几乎没区别"*。

**最值得警惕的三个坑**（详见 §5 踩坑清单 P4 / P6 / P10）：mem0 v2 的 ADD-only 无冲突消解、memory bloat 变成"整理税"、benchmark 数字不可信。

---

## 1. 开源项目逐个核实

### 1.1 主表（数据源：GitHub REST API，截至 2026-11-06）

| 项目 | Stars | 许可证 | 最后一次 push | 最新 release | 90 天提交数 | 状态判定 |
|---|---:|---|---|---|---:|---|
| [mem0ai/mem0](https://github.com/mem0ai/mem0) | 68,483 | Apache-2.0 | 2026-11-04 | `ts-v3.3.1` (2026-09-25) | ≥100 | 🟢 活跃 |
| [getzep/graphiti](https://github.com/getzep/graphiti) | 32,573 | Apache-2.0 | 2026-11-03 | `v0.31.2` (2026-10-20) | ≥100 | 🟢 活跃 |
| [letta-ai/letta](https://github.com/letta-ai/letta) | 25,360 | Apache-2.0 | 2026-10-18 | `0.16.8` (2026-05-14) | 7 | 🔴 **已迁移，此仓为指针** |
| [topoteretes/cognee](https://github.com/topoteretes/cognee) | 33,096 | Apache-2.0 | 2026-11-06 | `v1.6.6` (2026-10-29) | ≥100 | 🟢 活跃 |
| [kingjulio8238/Memary](https://github.com/kingjulio8238/Memary) | 2,664 | MIT | 2024-10-22 | 无 | 0 | ⚫ **已停更（约 2 年）** |
| [neuml/txtai](https://github.com/neuml/txtai) | 13,065 | Apache-2.0 | 2026-11-05 | `v9.14.0` (2026-10-06) | ≥100 | 🟢 活跃（但非记忆产品） |
| [basicmachines-co/basic-memory](https://github.com/basicmachines-co/basic-memory) | 4,501 | **AGPL-3.0** | 2026-11-05 | `v1.0.0` (2026-10-29) | ≥100 | 🟢 活跃 |
| [memodb-io/memobase](https://github.com/memodb-io/memobase) | 2,948 | Apache-2.0 | 2026-01-11 | 无 GitHub release，tag `v0.0.42` | 0 | 🟠 **事实停更（~10 个月）** |
| [MemTensor/MemOS](https://github.com/MemTensor/MemOS) | 12,285 | Apache-2.0 | 2026-11-04 | `v2.0.34` (2026-09-23) | ≥100 | 🟢 活跃 |
| [openai/openai-agents-python](https://github.com/openai/openai-agents-python) | 30,523 | MIT | 2026-11-06 | `v0.24.0` (2026-10-15) | ≥100 | 🟢 活跃 |
| [langchain-ai/langmem](https://github.com/langchain-ai/langmem) | 1,748 | MIT | 2026-11-03 | 无 GitHub release（走 PyPI） | 13 | 🟡 维护但低强度 |
| [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) | 60,551 | MIT | 2026-11-06 | `1.15.35` (2026-11-03) | ≥100 | 🟢 活跃 |
| [microsoft/autogen](https://github.com/microsoft/autogen) | 61,719 | ⚠️ **CC-BY-4.0**（见 §1.3） | 2026-10-28 | `python-v0.7.5` (2025-09-30) | — | ⚫ **官方归档** |

### 1.2 架构一句话

| 项目 | 架构一句话 | 记忆形态 |
|---|---|---|
| **mem0** | LLM 从对话中抽取"记忆片段"写入向量库，检索时 top-k 召回拼进 prompt；v2（2026-04）把流水线砍成**单次 LLM 调用 + ADD-only 抽取**，不再 UPDATE/DELETE | 抽取式 fact 片段 + 向量（可选 graph / KV 混合） |
| **graphiti** | **时序知识图谱**：Entity（节点）+ Fact/Relationship（边，带 validity window 双时间戳）+ Episode（原始输入，全量溯源）；新旧事实冲突时"失效旧边"而非删除，混合检索 = 语义 + BM25 + 图遍历 | 结构化事实图 + 原始 episode 双写 |
| **letta**（原 MemGPT） | **有状态 agent 运行时**：core memory blocks（占用 context、agent 可自己用工具编辑）+ recall memory（历史消息）+ archival memory（向量）；把"记忆管理"变成 agent 的 tool call | 分层的"操作系统式"记忆（in-context block + 外挂向量） |
| **cognee** | **ECL 管线**（extract → cognify → load）：把文档/代码/对话变成 graph + vector 双层知识图谱，支持自定义 ontology；可完全本地无 LLM 运行（gliner 抽取） | 图谱 + 向量双索引 |
| **Memary** | 仿人记忆（memory stream）+ entity routing，后端接 Neo4j / FalkorDB 知识图谱 | 知识图谱 |
| **txtai** | **通用 embeddings database**：vector / graph / relational 三种索引 + pipeline 编排。**它是记忆的存储底座，不是记忆产品** | 向量库框架 |
| **basic-memory** | **Markdown 文件即真相**（local-first）+ SQLite 索引做语义检索 + MCP server 暴露读写；人和 AI 写同一批文件 | 文件 + 索引（"file-as-memory"） |
| **memobase** | **user-profile 为中心**：异步 buffer 批量抽取 → 结构化 user profile + event timeline，在线用 SQL 直取（宣称 <100ms），系统内刻意"没有 agent"以压成本 | 结构化用户画像 |
| **MemOS** | **记忆操作系统**：以 MemCube 为多租户单元做隔离/组合，MemScheduler 异步写入，记忆存成**可编辑的图**而非黑盒 embedding；分 L1 trace / L2 policy / L3 world model 三层 | 分层 + 图结构 + 可编辑 |
| **openai-agents-python `sessions`** | **会话历史持久化**：SQLite / Redis / SQLAlchemy / MongoDB / Dapr / 加密后端，每轮把完整 history 拼到输入前；**无抽取、无嵌入、无语义检索** | 原始对话流水（append-only log） |
| **langmem** | 函数式原语（memory manager / search tools）+ 后台 manager 自动抽取整合 + prompt optimizer 反向优化 system prompt | 抽取式 + LangGraph store |
| **crewAI** | **统一 `Memory` 类**：保存时 LLM 推断 scope / category / importance，LanceDB 向量存储，召回用**复合打分**（semantic + recency decay + importance），保存时做 consolidation 去重 | 抽取式 + 层级 scope 树 |
| **AutoGen** | `autogen-ext` 的 Memory 协议（ListMemory / VectorMemory 等）——现已归档，由 **Microsoft Agent Framework** 取代 | 抽取式（历史） |

### 1.3 三个"名存实亡"陷阱（选型时最容易踩）

**陷阱 A：25k star 的 letta 已经是空壳。**
[letta-ai/letta](https://github.com/letta-ai/letta) 的 README 现在只做一件事 —— 指向新仓库：

> *"Letta (f.k.a. MemGPT) is actively developed. The current source code lives in `letta-ai/letta-code`"*
> *"The `archive` branch contains the retired Letta V1 API server."*

`archive` 分支确实存在（HEAD `56ba9c25`）。新仓库 [letta-ai/letta-code](https://github.com/letta-ai/letta-code) 创建于 2025-10-25、3,787 star、Apache-2.0、2026-11-06 仍在 push。**含义**：如果你按"MemGPT 论文 + V1 REST server"去找 Letta，你拿到的是被退役的代码；新代码是 TypeScript 的 agent harness（`npm install -g @letta-ai/letta-code`），架构与 V1 不同（V1 文档已被标为 "V1 SDK (legacy)"）。这也是为什么 25k star 的仓库 90 天只有 7 次提交、最新 release 停在 2026-05-14。**star 数在这里完全不能作为健康度信号。**

**陷阱 B：归档不会自动反映在 GitHub 元数据上。**
[microsoft/autogen](https://github.com/microsoft/autogen) 的 README 顶部有醒目警告：

> *"⚠️ Project archived and no longer maintained … Microsoft is not providing bug fixes, security fixes, new features, or support … we continue to advise against production use."*

但 API 返回 `"archived": false`（截至 2026-11-06），而且仓库 2026-10-28 还有 push。**只看 API/star 会得出完全错误的结论**；最新 release `python-v0.7.5` 停在 2025-09-30，也已经一年。迁移目标：Microsoft Agent Framework。
同类：[Memary](https://github.com/kingjulio8238/Memary) 最后提交 2024-10-18（FalkorDB 多图支持 #61），且 README 要求 **Python ≤ 3.11.9** —— 明显的时代化石。[memobase](https://github.com/memodb-io/memobase) 最后提交 2026-01-11，版本仍是 `v0.0.42`（连 1.0 都没到），README 顶部已经在推广团队的**下一个项目** [Acontext](https://github.com/memodb-io/Acontext)（3,698 star，2026-10-24 push）。这是典型的"团队转移阵地"信号。

**陷阱 C：许可证元数据会骗人。**
[basic-memory](https://github.com/basicmachines-co/basic-memory) 是 **AGPL-3.0** —— 对"作为 MCP server 内嵌进商业产品"的场景是硬约束，必须法务过一遍。
[microsoft/autogen](https://github.com/microsoft/autogen) 的仓库根 `LICENSE` 实测是 **Creative Commons Attribution 4.0**（我拉取了原文首行确认），不是常见的 MIT。无论它是否只覆盖文档，这都属于必须澄清的法律风险点，不能靠印象假设。

---

## 2. 编码类 agent 的记忆工程实践：真相是"文件即记忆"

### 2.1 横向对照

| 产品 | 显式记忆载体 | 自动记忆 | 检索/加载方式 | 有向量库吗 |
|---|---|---|---|---|
| **Claude Code** | `CLAUDE.md` / `CLAUDE.local.md` / `.claude/rules/*.md`（可用 `AGENTS.md` 替代） | ✅ **auto memory**（Claude 自写，4 类：`user`/`feedback`/`project`/`reference`） | 全文注入 + `paths:` glob 按需加载 + `@path` 导入（深度 ≤4）+ 子目录按需 | ❌ 无 |
| **Cursor** | `.cursor/rules/*.mdc`（frontmatter: `description`/`globs`/`alwaysApply`）+ User/Team Rules + `AGENTS.md` | ❌ **Memories 功能已于 v2.1.x 移除**（2025-11） | 4 种触发：always / globs 匹配 / description 智能匹配 / `@` 手动 | ❌ 无 |
| **GitHub Copilot** | `.github/copilot-instructions.md`、`.github/instructions/**/*.instructions.md`（path-specific）、`AGENTS.md`、`.github/agents/**`、`.github/skills/**`；另有 personal / organization instructions | ✅ **Copilot Memory**（仓库级 fact + 用户级 preference）+ **Copilot Dreaming** 后台整理 | 指令文件注入；记忆走服务端：citation 校验 + 投票排序 + 90 天 TTL | ✅ 服务端（不开放） |
| **Codex (OpenAI)** | `AGENTS.md`（嵌套，最近的优先） | ❌ 无 | 注入文本 | ❌ 无 |
| **Aider** | `CONVENTIONS.md` + `--read` / `.aider.conf.yml: read:` | ❌ 无 | 只读注入 + **prompt caching** 复用前缀 | ❌ 无（repo map 用 tree-sitter，不是记忆） |
| **Cline** | `memory-bank/*.md`（5 个文件）+ `.clinerules/` | ❌ **不是内置功能**，是"约定 + 自定义指令" | 模型按指令自己去读写文件 | ❌ 无 |

### 2.2 Claude Code：目前最完整、也最诚实的文件式记忆

官方文档 [code.claude.com/docs/en/memory](https://code.claude.com/docs/en/memory) 把两套机制讲得很清楚：

**（a）CLAUDE.md —— 人写给模型的**
- 四级作用域，按"由宽到窄"的加载顺序：Managed policy（`C:\Program Files\ClaudeCode\CLAUDE.md`）→ User（`~/.claude/CLAUDE.md`）→ Project（`./CLAUDE.md` 或 `./.claude/CLAUDE.md`）→ Local（`CLAUDE.local.md`，进 `.gitignore`）
- 目录树**向上**全量拼接（root → cwd），子目录**按需**加载（读到该目录文件时才加载）
- `@path` 导入，递归深度上限 4 跳；**导入不省 context**（导入文件与引用者一起进 context）
- 关键工程约束：单文件建议 <200 行；**>4 MiB 直接跳过不加载**；按需加载的文件有 per-file 字符上限（200K context → 40,000 字符）
- 一个诚实的自我否定：文档明说 *"CLAUDE.md content is delivered as a user message after the system prompt, not as part of the system prompt itself … there's no guarantee of strict compliance"* —— **规则不是约束，是上下文**；要强制执行请用 `PreToolUse` hook

**（b）auto memory —— 模型写给自己的**
- 存储：`~/.claude/projects/<project>/memory/`，其中 `MEMORY.md` 是索引，一个 memory 一个 topic 文件
- 加载：**`MEMORY.md` 的前 200 行或前 25 KB**（先到者为准）每轮注入；topic 文件**不预加载**，靠模型自己用 Read 工具按需读
- 写入：模型自己判断什么值得记；写 `MEMORY.md` 后 harness 会**量尺寸**，接近上限就提醒它压缩，超上限则**报错要求重写索引**（超出部分下次加载直接被丢弃）
- 隔离：machine-local，不跨机器；同一 git repo 的所有 worktree 共享一个记忆目录；主会话的 auto memory **不注入 subagent**
- 可审计：`/memory` 命令可浏览、编辑、删除；文件是纯 Markdown

**这条设计的精髓**（也是 HN 上最被认可的一条观察，见 §5）不是检索算法，而是**索引即过滤器**：每条新事实必须压缩成一行且"配得上占位"才能进 `MEMORY.md`，这天然抑制了 memory bloat。代价是维护税（§5 P6）。

### 2.3 Cursor：产品级记忆功能被主动删除

这条是本次调研**最有信息量**的发现之一。Cursor 官方论坛 staff（Dean Rie）2025-11-25 明确回复：

> *"The Memories feature was **intentionally removed** starting from version 2.1.x. You can export your memories and move them into Rules … Your memories will be saved to an .mdc file."*

提问用户的最终反馈更直接：

> *"I can see the reasoning behind abandoning memories (they are **almost no different than .mdc files**)."*

来源：[forum.cursor.com/t/are-my-memories-gone/144057](https://forum.cursor.com/t/are-my-memories-gone/144057)。同页"相关话题"里还挂着一串同类故障：*Memories not showing*、*Can't clear memories*、*Cursor memory doesn't longer work*、*Memories get deleted when reloading window*、*Agents have lost access to memory capability*。

现行机制（[cursor.com/docs/rules](https://cursor.com/docs/rules)）：`.mdc` 文件 + 三字段（`alwaysApply` / `description` / `globs`）决定注入时机；纯 `.md` 放进 `.cursor/rules` 会被**忽略**（没有 frontmatter），想用纯 Markdown 请改用 `AGENTS.md`。本质仍是"文件 + 规则注入"。

**业界解读（本文推断）**：Cursor 删掉 Memories 不是做不出来，而是**维护成本 > 收益** —— 一个自动生成的扁平事实列表，在真实工程里很快退化成与手写规则重复且更难审计的东西。这和 §5 P7 的"错误固化"是同一问题的两面。

### 2.4 GitHub Copilot：唯一把"自动记忆"做成生产级产品的一家

[GitHub Copilot Memory 概念文档](https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-memory)（下称"官方宣称"，但细节密度极高，值得当作**事实标准参考**）：

- **两类记忆**：repository-level facts（仓库级事实，有 write 权限者可建，协作者可见）vs user-level preferences（个人偏好，跨仓库跟随）
- **创建**：模型自主判断，不是用户手动录入；用户无法直接编辑单条记忆，只能删除或通过明确表达来影响
- **冲突与保鲜**：检索时**用 citation 回查当前分支**判断是否还成立；内部**投票系统**（upvote/downvote），"memories downvoted past a threshold are no longer used and will be deleted after a period of disuse"
- **TTL**：默认 **90 天**，org/enterprise 可配 **7–180 天**；*只检索不重置*，只有 upvote（被验证有效）才重置 —— 这是很讲究的一手设计
- **安全**：写入前扫描 secret（检测到即拒存）；拒绝含 model-control token 的内容（**防 prompt injection**）；指示模型不存敏感个人信息
- **多租户**：user-level preference 归属"billing entity"，跨 org 切换时**只取当前 billing entity 拥有的偏好**；fork 不复制记忆
- **成本**：明确承认 *"Memories included in a model's context count toward token usage"*
- **定位澄清**（很重要）：*"a stored fact should not be relied on as a rule that will always be followed. To provide instructions consistently, use custom instructions instead."* —— **记忆 = 累加细节，指令 = 硬规则**，两者分工

配套的 [Copilot Dreaming](https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-dreaming)（public preview）是**后台整理进程**：分析历史 session 和 PR review 反馈，**加/改/删记忆（无需逐条批准）**、去重、纠正过时指引；对 checked-in 指令文件（`.github/copilot-instructions.md`、`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`REVIEW.md`、`.github/skills/**`）则以**提 PR** 的方式改。

**这是 2026 年最重要的行业信号**：记忆维护从"在线每轮做"迁移到"离线批处理做"。Letta 的 sleeptime agents、mem0 的 consolidation、CrewAI 的 `remember_many` 后台线程，是同一思路的不同实现。

### 2.5 Codex / AGENTS.md：生态事实标准

[agents.md](https://agents.md/) 自述：**60k+ 开源项目**使用（`path:AGENTS.md` 搜索口径），现由 **Agentic AI Foundation（Linux Foundation 下）** 托管，署名共建方包括 OpenAI Codex、Amp、Google Jules、Cursor、Factory。

关键约定：
- 无必填字段，就是标准 Markdown
- **嵌套优先**：*"The closest AGENTS.md to the edited file wins; explicit user chat prompts override everything"*
- 单仓实测规模：*"at time of writing the main OpenAI repo has 88 AGENTS.md files"*
- Aider 接法：`.aider.conf.yml` 里 `read: AGENTS.md`

Claude Code 也原生支持（v2.1.277+）：`AGENTS.md` 默认**只在没有 `CLAUDE.md`/`CLAUDE.local.md` 时**才读；想两者都读要设 `pluginConfigs."cc-plugin-agents-md@builtin".options.instructionFiles = "claude-md-and-agents-md"`。注意差异：经由设置读取的 `AGENTS.md` **不触发 `InstructionsLoaded` hook**。

### 2.6 Aider / Cline：两个"没有记忆系统"的诚实案例

**Aider**：只有 `CONVENTIONS.md` + `/read` / `--read`（[文档](https://aider.chat/docs/usage/conventions.html)）。文档给的关键理由不是"简单"，而是 **prompt caching**：*"It's best to load the conventions file with `/read CONVENTIONS.md` … this way it is marked as read-only, and cached if prompt caching is enabled."* —— 把稳定内容固定在 prompt 前缀以命中缓存，这是成本工程，不是记忆工程。它的"仓库理解"来自 tree-sitter repo map，属于**每次重算的索引**，不是持久记忆。

**Cline**：Memory Bank 在官方文档里被放在 **Best Practices**（[docs.cline.bot/best-practices/memory-bank](https://docs.cline.bot/best-practices/memory-bank)），Quick Setup 第一步是"把下面这段自定义指令复制到 `.clinerules/memory-bank.md`"，第二步"让 Cline 初始化 memory bank"。五个文件：`projectbrief.md` / `productContext.md` / `activeContext.md` / `systemPatterns.md` / `techContext.md`。**它不是产品功能，是社区约定的 prompt 工程** —— 换个 agent 也能用。

### 2.7 小结：为什么编码 agent 不走向量库

综合以上六家（本文推断，但证据链完整）：

1. **代码是唯一真相，且可随时全量读取**。记忆要解决的从来不是"找不到"，而是"不知道去哪找"。文件路径 + globs 就是天然的检索键，语义相似度在这里是劣化信号。
2. **可审计性压倒召回率**。用户能 `git diff` 一条规则、能在 review 里 challenge 它；自动抽取的记忆做不到。
3. **稳定前缀 = prompt cache 命中**。Aider 明确把 conventions 做成只读前缀；Letta 论坛也承认"编辑记忆 = 那一轮 cache miss"（§4.6）。文件式方案天然把"变化"隔离在低频路径上。
4. **自动记忆的真实价值在"人机共写"**，不在"自动检索"。Claude Code 的 `/memory` 允许人直接改模型写的记忆；Cursor 干脆让用户把记忆变成手写规则。

---

## 3. 生产落地关键工程问题

### 3.1 写入策略：写时仲裁 vs 只追加（这是分水岭）

行业在这条线上**来回摇摆过一轮**，值得完整复盘：

| 世代 | 策略 | 代表 | 代价 |
|---|---|---|---|
| v1（2023–2025） | **写时 LLM 仲裁**：抽取后检索候选，让 LLM 决定 ADD / UPDATE / DELETE / NOOP | mem0 v1、LangMem、CrewAI consolidation | 每次写入多 1 次 LLM 调用 + 一次向量检索；候选池小时判错 → 重复 |
| v2（2026-04 起） | **只追加（ADD-only）**：一次 LLM 调用抽出 fact 就存，不覆盖不删除 | mem0 v2 "New Memory Algorithm" | 便宜、快；但**冲突永远不消解**（§5 P4） |
| 结构化解（并行路线） | **失效而非删除**：旧事实打 validity window 的上界，新事实开新窗口 | graphiti / Zep | 保留完整历史可回溯；代价是图数据库运维 + 写入更重 |
| 离线整理（2026 新趋势） | **在线只追加，离线批量 consolidate** | Copilot Dreaming、Letta sleeptime agents、CrewAI `remember_many` 后台线程 | 在线延迟最优；整理质量取决于离线任务调度 |

**mem0 官方对 v2 的自述**（[README](https://github.com/mem0ai/mem0)，"New Memory Algorithm (April 2026)"）：

> *"**Single-pass ADD-only extraction** — one LLM call, no UPDATE/DELETE. Memories accumulate; nothing is overwritten."*

并给出数字（**注意这是官方宣称且明确标注了口径限制**）：

| Benchmark | 旧 | 新 | Tokens | Latency p50 |
|---|---:|---:|---:|---:|
| LoCoMo | 71.4 | **92.5** | 7.0K | 0.88s |
| LongMemEval | 67.8 | **94.4** | 6.8K | 1.09s |
| BEAM (1M) | — | 64.1 | 6.7K | 1.00s |
| BEAM (10M) | — | 48.6 | 6.9K | 1.05s |

> **README 原文的免责声明（极其重要，很多人没读）**：*"Scores reflect Mem0's managed platform, which includes **proprietary optimizations not available in the open-source SDK**; open-source users should expect directionally similar gains but **not identical numbers**."*

**这就是"开源版跑不出 README 数字"的官方承认。** 任何拿 mem0 README 数字做技术选型 PPT 的行为都是错的。

**抽取式 vs 原始保留**：
- 抽取式（mem0 / crewAI / langmem / memobase）：省 token、检索准；但**不可逆地丢失原文**，一旦抽错无法回溯
- 原始保留（openai-agents sessions / graphiti episodes / basic-memory / Claude Code topic 文件）：可重放、可重新抽取、可审计；但存储与检索成本高
- **推荐组合**：**原始层永久保留（append-only，可压缩不可删） + 派生层可重建（抽取结果带 source 指针，随时可全量重抽）**。graphiti 的 "Episodes (provenance) — 每条派生事实都能追回原始 episode" 与 CrewAI 的 `source` 标签是这个方向的正确做法。mem0 v2 的 "agent-generated facts are first-class" 其实也在向"保留原始"靠拢。

### 3.2 去重与冲突消解

**三个层级的机制，成本差一个数量级：**

| 层级 | 机制 | 成本 | 漏检率 |
|---|---|---|---|
| L0 | 精确哈希去重（mem0 v2 用 MD5） | 0 | 只挡 byte-identical |
| L1 | 向量近邻阈值去重（CrewAI `batch_dedup_threshold=0.98`，纯向量数学，无 LLM） | 一次 embedding 比对 | 挡不住"同槽位不同值"的矛盾 |
| L2 | LLM 语义仲裁（CrewAI `consolidation_threshold=0.85` → LLM 输出 keep/update/delete/insert_new） | 每次写入 +1 LLM 调用 | 取决于候选池是否包含正确记录 |
| L3 | 图上"失效旧边"（graphiti validity window） | 图写入 + LLM 抽取 | 依赖正确的实体/关系对齐 |

**必须知道的两个失败模式（都有据可查）**：
- 候选池太小 → 该 UPDATE 的走了 ADD（§5 P5）
- 抽取 prompt 只教"跳过语义等价"，没教"识别矛盾" → 矛盾必然变成两条并存记录（§5 P4）

**推荐取舍**：
1. 写入侧只做 L0 + L1（便宜、确定性强），**不要**在写入路径上做 LLM 仲裁（延迟与成本不可控，且判错会污染）
2. 把 L2 放到**离线/后台**（Copilot Dreaming 模式），并以"生成 diff 供人审"而不是"静默改写"为默认
3. 对"同槽位多值"这类结构性问题，**不要靠相似度**，要靠 schema：给记忆定型（`preference` / `fact` / `decision` + `subject` slot），同 slot 冲突才可比。（CrewAI 的 `categories` + `scope` 树、MemOS 的 L1/L2/L3 分层都是这个方向）
4. **绝不物理删除被替代的事实**，只标 `superseded_by` + 时间窗。graphiti 与 HN 上那条"suppression link: 旧记忆指向新记忆的指针"的建议是一致的。

### 3.3 遗忘与 TTL

产业界已有的三档做法：

| 做法 | 实例 | 触发条件 |
|---|---|---|
| **时间 TTL** | Copilot Memory：默认 90 天，可配 7–180 天；**只有 upvote（被验证）才重置，检索不重置** | 绝对时间 |
| **衰减打分（软遗忘）** | CrewAI：`decay = 0.5^(age_days/half_life_days)`，默认 half-life 30 天；prompt 里可直接调 `recency_half_life_days=7` | 排序时衰减，记录仍在 |
| **投票淘汰** | Copilot Memory：downvote 过阈值 → 不再使用 → 一段时间后删除 | 使用反馈 |
| **分层半衰期** | HN 实践者建议：人格/关系≈永不过期，偏好≈月级，意图≈周级，情绪/事件≈天级 | 记忆类型 |

**强烈推荐"按类型分半衰期"而非单一 TTL。** 依据是一位 HN 实践者的生产经验（[HN 47914367](https://hn.nuxt.dev/item/47914367)）：

> *"What works in production for me is typed memory with very different decay curves. Personality and relationships are essentially permanent. Preferences fade in months. Stated intent fades in weeks. Emotion and events fade in days. Reinforcement (repeated recall) keeps things alive regardless of type."*

同一帖里作者自己承认了 wall-clock decay 的缺陷（**度假回来记忆全过期**），后续改成了 **activity-aware decay**（按"用户活跃天数"而非自然日衰减）—— 这是个很实用的细节修正。

另一个容易被忽略的点（同帖）：

> *"What concerns me more are memory chunks with **errors** in them — they need to be corrected/removed by some other mechanism, **not by decay** (since they might get retrieved often)."*

**错误记忆不会因为时间衰减消失，反而因为被频繁召回而"续命"。** 所以 TTL 不能作为正确性机制，必须有独立的**人工/离线纠错通道**。

### 3.4 隐私与多租户隔离

**四种已被产品化的隔离维度**：

| 维度 | 实例 | 机制 |
|---|---|---|
| **租户/用户** | CrewAI `private=True` + `source` 匹配才可见；`recall(include_private=True)` 需显式提权 | 记录级 ACL |
| **计费主体** | Copilot Memory：preference 归属 billing entity，跨 org 切换只取当前 org 的；fork 不复制记忆 | 归属 + 检索时过滤 |
| **作用域树** | CrewAI `MemoryScope` / `MemorySlice`（跨多 scope 只读视图）；MemOS MemCube 隔离 + 受控共享 | 路径前缀 + 视图 |
| **客户端信任边界** | OpenAI Agents SDK 文档专设 "SQLite storage trust boundary" 一节；加密 session 后端 | 存储层加密 |

**工程上的硬约束（本文推断 + 上游证据支持）**：
1. **租户 ID 必须是检索的强制前置过滤，不能是后置过滤**。向量检索 top-k 之后再按 tenant 过滤 = 召回被别的租户挤掉 + 潜在的跨租户泄漏。所有主流向量库都支持 pre-filter，务必用上。
2. **记忆内容会被送进第三方 LLM 做抽取/判重**。CrewAI 文档对此有明确警告：*"Memory content is sent to the configured LLM for analysis … For sensitive data, use a local LLM (e.g., Ollama) or ensure your provider meets your compliance requirements."* —— 这是很多团队上生产才发现的合规炸弹。
3. **写入前做 secret 扫描**。Copilot 的做法（检测到 token/key/credential 直接拒存 + 拒绝含 model-control token 的内容防注入）值得抄。
4. **`private` 标记不是权限系统**。CrewAI 的 `private` 依赖调用方老实传 `source`，`include_private=True` 是后门。真正的多租户要落在存储层（row-level security / 独立 schema / 独立库）。

### 3.5 成本：每轮到底花多少

**四类固定开销，很多人只算第一类**：

| 开销 | 量级 | 证据 |
|---|---|---|
| **注入 token** | mem0 官方口径 **7.0K tokens/查询**（LoCoMo，含检索上下文）；Copilot 明说记忆 token 计入计费 | mem0 README；Copilot Memory 文档 |
| **写入 LLM 调用** | 抽取 1 次；若做 L2 仲裁再 +1 次；deep recall 再加 1–2 次 | CrewAI `depth="deep"` 默认走 RecallFlow |
| **Embedding** | 每次写入 + 每次查询各 1 次；CrewAI 默认 `text-embedding-3-large`（**3072 维**） | CrewAI 文档 |
| **Prompt cache 失效** | 动态记忆块每改一次，那一轮全量 cache miss | Letta 论坛 #149 |

**Prompt cache 这一项最容易被低估。** Letta 官方论坛的回复（[forum.letta.com/t/breaking-prompt-caching/149](https://forum.letta.com/t/breaking-prompt-caching/149)）：

> *"Letta implements prompt caching, and memory block edits only invalidate the cache for that single turn … Memory edit turn: Cache miss, slightly higher latency/cost. Subsequent turns: Cache hit resumes."*
> 给成本敏感用户的建议：*"Use sleeptime agents — they do memory updates asynchronously during idle periods, so the foreground agent maintains cache hits … Batch memory updates … Use archival memory for less critical info."*

**另一处被低估的成本：embedding 维度迁移。** CrewAI 文档专设警告：默认真值从 1536 维（`text-embedding-3-small`）换成 3072 维（`text-embedding-3-large`），**旧库直接不兼容**，需要 `crewai reset-memories -m` 或显式指定旧模型。生产环境换 embedding 模型 = 全量重建索引，这个迁移成本要提前进预算。

**降本手段排序（按性价比）**：
1. 短查询跳过 LLM 查询改写 —— CrewAI 的 `query_analysis_threshold=200`（<200 字符直接走向量检索）"saves ~1-3s per recall"
2. 记忆注入走"索引 + 按需读"而不是全量注入 —— Claude Code 模式（前 200 行/25KB）
3. 写入异步批处理 + 读屏障 —— CrewAI `remember_many()` 非阻塞 + `recall()` 前 `drain_writes()`；crews 结束时在 `finally` 里 drain 防丢
4. 用 archival / 冷存储承接低价值记忆（不占 context、不影响 cache）

### 3.6 延迟

各家**官方宣称**的延迟基线（口径不同，不可直接横比）：

| 系统 | 宣称 | 口径 |
|---|---|---|
| mem0 | p50 **0.88–1.09s** | 单次检索、单次 LLM 调用、top_200 预算、托管平台 |
| memobase | **<100ms** | 在线只做几次 SQL 读预计算好的 profile，"系统内没有 agent" |
| graphiti / Zep | **sub-200ms** | Zep 托管服务（Konig），非 OSS 自建 |
| CrewAI | shallow ≈**200ms**；deep 默认（LLM 分析） | 官方明确 deep 模式每次召回 +1–3s（除非短查询跳过） |

**工程结论**：
- **在线路径上不要有 LLM**。这是 memobase 和 Claude Code 的共同选择：一个用预计算 profile + SQL，一个用预加载索引 + 按需 Read。
- **"deep recall" 是产品话术，不是默认值**。CrewAI 把 `depth="deep"` 设成默认，代价是每次召回多 1–3s；生产环境应从 `shallow` 起步。
- 延迟和"记忆新鲜度"是一对矛盾：Letta 的解法是把新鲜度推到离线（sleeptime），在线只读旧快照。

### 3.7 可评测性：这一节请务必读完，它会让你的 benchmark 数字全部作废

**LoCoMo 是当前 agent memory 领域的事实基准，而它已经被系统性审计出问题。**

[dial481/locomo-audit](https://github.com/dial481/locomo-audit) 的结论（每条都附可核验的一手来源）：

| 发现 | 数据 |
|---|---|
| **ground truth 错误** | 1,540 题中 **99 题（6.4%）标准答案是错的**；理论分数上限只有 **93.57%** |
| **分类样本严重不均** | 各类样本量 96–841（8.8 倍差）；Wilson 95% CI 下，**56% 的相邻系统分类对比在统计上不可区分**；Open-domain（n=96）需要 **15+ 分差**才能区分两个系统 |
| **Judge 太宽松** | 构造"含糊但切题"的错答案，**62.81% 被 LLM judge 判为正确** |
| **分数超过物理上限** | EverMemOS 的 single-hop（95.96%）与 multi-hop（91.37%）**超过该类别的分数天花板**（95.72% / 90.07%）—— 只能解释为错误标准答案送了分 |
| **Token 成本虚报** | EverMemOS README 称 2,298 tokens/问；其**自己论文 Table 8** 是 6,669（GPT-4.1-mini）。真实节省是 **67%，不是 89%** |
| **不可复现** | 第三方复现 EverMemOS 得 **38.38%**，官方称 92.32% |
| **全上下文基线更强** | GPT-4.1-mini + CoT prompt 走**全量上下文**得 **92.62%**，反超 EverMemOS（92.32%）—— "得分来自 prompt，不是记忆系统" |
| **adversarial 类无人评测** | 446 题（22.5%）测"知不知道自己不知道"，**所有已发表结果都没评**；原版 MCQ formatter 在 444/446 题上引用不存在的字段，等于坏的 |

**再加上厂商互相拆台这一出**（[getzep/zep-papers#5](https://github.com/getzep/zep-papers/issues/5)，Mem0 CTO Deshraj 提交）：

- Mem0 方指控 Zep 的 84% 计算方式错误：**分子含 adversarial 类的正确数，分母却排除了 adversarial 类**，虚高约 **25.56 个百分点**；重跑得 **58.44% ± 0.20**（10 次）
- 同时还指控：改过 `system_prompt` 和检索 `TEMPLATE`（"rig evaluation"）、只跑单次不出方差
- Zep CEO Daniel Chalef 回应：**承认计算错误**，修正为 **75.14% ± 0.17**（10 次），"Zep 领先 Mem0 约 10%"；但反驳其余指控（prompt 差异是合理的、`created_at` 字段 2024-05 就有、搜索被串行执行导致延迟被冤枉）
- Zep 最终建议：*"we encourage you to evaluate Mem0 using the LongMemEval benchmark, which avoids the critical flaws we identified in LoCoMo"*

**结论（本文推断，但证据足够硬）**：
1. **任何单一 benchmark 的单一分数都不能作为选型依据**，尤其不能跨论文横比。
2. 平台数字 ≠ 开源数字（mem0 已官方承认）。
3. 你要的评测不是"跑 LoCoMo"，而是**在自己的业务分布上建一个小而准的集合**（50–200 条，人工标注 ground truth，人工或严格 rubric 判分），跑 3 次看方差。
4. 必须同时测 **成本**（token/查询）和 **延迟**，否则"最强"的系统可能贵 3 倍。

### 3.8 可观测性

**CrewAI 是开源里做得最规范的**（可作为抄作业模板）：所有记忆操作发事件，带 `source_type="unified_memory"`：

| 事件 | 关键字段 |
|---|---|
| `MemoryQueryStartedEvent` / `MemoryQueryCompletedEvent` / `MemoryQueryFailedEvent` | `query`, `limit`, `results`, `query_time_ms`, `error` |
| `MemorySaveStartedEvent` / `MemorySaveCompletedEvent` / `MemorySaveFailedEvent` | `value`, `metadata`, `save_time_ms` |
| `MemoryRetrievalStartedEvent` / `MemoryRetrievalCompletedEvent` | `task_id`, `memory_content`, `retrieval_time_ms` |

**必须埋的 6 个指标（本文建议）**：
1. **注入 token 占比**（memory tokens / total prompt tokens）—— 超过 15–20% 就该报警，这是 memory bloat 的早期信号
2. **recall 命中率与"被采纳率"** —— Copilot 用投票做这件事；自建至少要记录"召回了但模型没用"
3. **写入去重率**（L1 命中 / 总写入）—— 突然升高说明上游在重复灌水
4. **冲突率**（同 slot 多值 / 总记忆）—— 为负值说明你的 schema 太弱
5. **记忆库增长曲线 + 平均记忆寿命** —— 只涨不落 = 没有遗忘机制
6. **p50/p95 检索延迟 + cache 命中率**（尤其记忆写入轮）

**调试友好度对比**：能"看、改、删"记忆的产品/框架，长期可用性显著更高 —— Claude Code 的 `/memory`、MemOS 的 "inspectable and editable by design, not a black-box embedding store"、basic-memory 的纯 Markdown、CrewAI 的 `memory.tree()` / `list_records()` / `crewai memory` TUI。相反，Copilot Memory **不让你直接编辑单条记忆**（只能删或影响），这是可观测性上的一个真实缺口。

---

## 4. 业界推荐的取舍（决策清单）

1. **原始层永久保留，派生层可重建。** append-only 的 episode/message 表 + 带 `source_id` 的抽取结果。任何抽取错误都能全量重跑修好；否则只能删库。
2. **写入路径上不放 LLM 仲裁。** 只做哈希 + 向量阈值去重；冲突用 schema（slot）+ `superseded_by` 指针表达；语义合并放离线。
3. **按类型分半衰期，不要单一 TTL。** 人格/约定≈永久，偏好≈月，任务上下文≈周，事件≈天。TTL 用"活跃天数"而非自然日（避免度假惩罚）。
4. **索引即过滤器。** 维护一个小的"常驻索引"（一行一条 + 硬上限），大内容放 topic 文件按需读。这是控制 token 成本最有效的一招。
5. **记忆与指令分离。** 硬规则写进指令文件（并考虑用 hook/中间件强制），软事实进记忆。Copilot 文档对这条讲得最清楚。
6. **租户过滤前置，不做后置过滤。** 写入前做 secret/PII 扫描；敏感场景用本地 LLM 做抽取。
7. **默认 shallow 检索。** deep/agentic 检索作为可选增强，不进主路径。
8. **可观测性先于功能。** 没有 §3.8 那 6 个指标，你无法判断记忆是在帮忙还是在添乱。
9. **自建小评测集，跑 3 次看方差。** 不要用公开 benchmark 的单次分数做决策。
10. **选"能被替换"的抽象。** mem0 的 `add`/`search` 两原语之所以有价值，不是因为效果最好，而是因为它可以在一个下午被换掉。

---

## 5. 踩坑清单（每条都有据可查）

> 格式：**症状 → 证据 → 对策**

**P1 · 你看中的是 25k star，拿到的是退役代码**
症状：按论文/教程接 Letta V1 server，发现 release 停在半年前、文档标 legacy。
证据：letta README *"The `archive` branch contains the retired Letta V1 API server"*；新代码在 `letta-ai/letta-code`（3,787 star，2025-10 创建）。
对策：选型第一步永远是读 README 第一段 + 看最新 release 日期 + 数 90 天提交，而不是看 star。

**P2 · 归档/停更不体现在任何"自动信号"上**
症状：依赖一个"还在维护"的库，半年后发现作者早已换项目。
证据：autogen README 写 *"Project archived and no longer maintained"*，但 API `archived: false`、2026-10-28 仍有 push、最新 release 停在 2025-09-30。memobase 最后提交 2026-01-11、版本 `v0.0.42`、README 已在推继任项目 Acontext。Memary 最后提交 2024-10-18、要求 Python ≤3.11.9。
对策：健康度看四件事 —— 最新 **release** 日期（不是 push）、90 天提交数、版本号是否到 1.0、README 有没有"next project"。

**P3 · 许可证元数据会骗人**
证据：basic-memory 是 **AGPL-3.0**；autogen 根 `LICENSE` 实测为 **CC-BY-4.0**。
对策：`curl` 一次根 LICENSE 原文，别信 GitHub 侧栏徽章。

**P4 · 只追加 = 冲突永不消解（mem0 v2 的架构性缺陷）**
症状：先说"我叫 Alice"，再说"我叫 Bob"，两条并存，检索随机返回一个。
证据：[mem0ai/mem0#4904](https://github.com/mem0ai/mem0/issues/4904)（2026-04-20，closed）—— 提交者的 root cause 分析：v2 的抽取 prompt *"instructs the LLM to skip memories that are semantically equivalent … but says nothing about contradictions"*，抽取后**唯一的去重是 MD5 精确哈希**，`get_all()` 返回 2 条而期望 1 条。
对策：schema 化 slot + `superseded_by`；离线 consolidate；不要指望"更聪明的抽取 prompt"。

**P5 · 候选池太小 → 召回噪声直接变成错误写入**
症状：记忆库到几十上百条后，本该 UPDATE 的变成重复 ADD。
证据：[mem0ai/mem0#4705](https://github.com/mem0ai/mem0/pull/4705)（2026-04）—— `Memory.add()` 的候选检索 `limit` **硬编码 5**；作者用 Qdrant 装 **72 条**运营记忆就复现："*With `limit=5`, a short status update like 'ticket 118397 is fixed' could not find the correct existing memory in candidates, leading to duplicate ADDs.*" 调成 20 后正常。
对策：候选池按库规模动态放大（或用 ANN + 精确重排）；把 `update_memory_search_limit` 类参数当必调项。

**P6 · memory bloat 会变成"整理税"，且税单落在最贵的时刻**
症状：记忆索引长期顶在上限，每次写入都要中断当前任务去手删旧条目。
证据：[anthropics/claude-code#83114](https://github.com/anthropics/claude-code/issues/83114)（2026-08-01，open）—— 单项目 **1,200+ 记忆文件 / ~26 MB**，`MEMORY.md` 索引"卡在约 17 KB 预算上数周"，峰值每天新增 8–10 条（≈2 KB/天）。作者贴出会话里的原话：*"MEMORY.md went 55 bytes over cap — trimming my own line."* —— **为了 55 个字节中断产品任务**。16 天内手工压缩 9 次。
对策：**索引淘汰必须是 harness 的职责，不是模型的职责**（该 issue 的第 1 条诉求正是"Native index lifecycle: eviction/aging … so the model isn't the garbage collector"）。自建系统请把 TTL/归档做成后台任务。
> 注：官方文档写的是"前 200 行或 25 KB"，报告者观测到的是"约 17 KB"，两者口径略有差异，引用时以官方文档为准、以 issue 为实测量级参考。

**P7 · 错误固化 → 级联污染，且会传染给后续所有会话**
症状：某次会话写了半截错误总结进记忆，之后每个会话都锚定它，越修越歪。
证据：[anthropics/claude-code#23769](https://github.com/anthropics/claude-code/issues/23769)（2026-02-06，closed）—— 完整链条：A 会话只读了 10 个相关文件中的 1 个就写总结 → B 会话开机先读 MEMORY.md 被锚定 → B 给出与项目文档矛盾的答案 → 用户花 token 纠正 → B 又把新的半截理解写回记忆 → 循环。
同帖还记录了三个连带退化：*pattern matching instead of understanding*、*dropping CLAUDE.md rules*、*making up answers instead of reading existing files*。
对策：① 记忆写入要求"引用来源文件"（Copilot 的 citation 机制）；② 读取时校验有效性（Copilot 用 citation 回查当前分支）；③ 保留人工抹除通道。

**P8 · 孤儿记忆：写了很多，从来没被读回来**
证据：[anthropics/claude-code#24474](https://github.com/anthropics/claude-code/issues/24474)（2026-02-09）—— 模型在 memory 目录里建了 `FIRESTORE_INDEXES_HANDOVER.md`、`newtonsoft_migration.md`、`TIMESHEETS_API.md` 等一堆文件，但**只有 `MEMORY.md` 会被自动加载**，这些文件 "have never actually read them back — they're dead weight"。
对策：① 任何"记忆子系统"必须有明确的**加载契约**（什么进 context、什么按需读），并让模型知道；② 定期统计"从未被召回的 memory"占比，超阈值就清理；③ 索引条目必须能被反查（index → file 双向）。

**P9 · 动态记忆会反复打掉 prompt cache**
症状：记忆块一更新，那一轮 token 成本与延迟明显跳升。
证据：[Letta 论坛 #149](https://forum.letta.com/t/breaking-prompt-caching/149)（2025-12）—— 官方回复承认 *"memory block edits only invalidate the cache for that single turn"*，并给出三条缓解：sleeptime agents 异步改、批量改、低价值信息放 archival（不在 context 里）。
对策：把"稳定前缀"（系统提示 + 指令 + 常驻索引）与"易变部分"（本轮召回）分开排列；写入尽量离线。

**P10 · 公开 benchmark 已经不能用了**
证据（见 §3.7）：LoCoMo 6.4% 标准答案错、judge 62.81% 接受错答案、分类样本 8.8 倍差、56% 相邻对比统计不可分；Zep 84% → 自认修正 75.14%；第三方复现 EverMemOS 38.38% vs 宣称 92.32%；全上下文基线反超记忆系统。
对策：自建小评测集；跑多次报方差；同时看成本/延迟；把"memory on vs off"作为唯一的 A/B，而不是"系统 A vs 系统 B"。

**额外一条（社区情绪，值得选型时纳入考量）**
HN 上对"通用记忆"的反对声音相当有代表性（[HN 47914367](https://hn.nuxt.dev/item/47914367)，98 分 29 评论）：

> *"Every time I've used any memory system, the agent gets distracted from the current tasks based on previous conversations … often commingling unrelated projects … I've stopped trying to achieve general 'memory'. I just ask the agent to thoroughly, but concisely, document each project."*
> *"Basically, I think memory makes agents dumber and less useful."*

反驳也很到位（同帖 mtrifonov）：*"You're describing flat memory … every old fact has the same weight as the current one. That's a salience problem."*
**双方其实指向同一结论**：失败的不是"记忆"，是"平权记忆 + 无写入过滤"。**项目级隔离 + 显著性衰减 + 写入门槛**是必需项，不是可选项。

---

## 6. 按场景选型

| 场景 | 推荐 | 理由 |
|---|---|---|
| 编码 agent / IDE 助手 | **不要上记忆框架**。CLAUDE.md / AGENTS.md / `.cursor/rules` + 可选的 auto memory（Claude Code） | §2 六家实践一致；文件可 audit、可 diff、可 cache |
| 需要"事实随时间变化"（合同条款、组织架构、客户状态） | **graphiti** | 唯一把 validity window 做成一等公民；失效不删除，可回溯历史 |
| 通用 SaaS 的个性化（消费级、多租户） | **mem0** 或 **memobase** | mem0 集成最广、抽象最薄易替换；memobase 的 profile + SQL 直取在延迟和多租户上更干净（但注意它已事实停更） |
| 企业知识库 → agent 记忆 | **cognee** | graph+vector 双层 + ontology + 可本地无 LLM 运行；2026 迭代最猛 |
| 想要"本地文件即记忆"、可选题材 | **basic-memory** | 纯 Markdown + MCP + SQLite 索引；**注意 AGPL-3.0** |
| 只要会话连续性，不要语义记忆 | **openai-agents-python `sessions`** | 最省心：SQLite/Redis/Mongo/Dapr 即插即用，多后端 + 加密 + compaction；**别指望它做抽取** |
| Crew/多 agent 协作内建记忆 | **crewAI 的 `Memory`** | 唯一把 consolidation、复合打分、scope 树、私有记忆、事件可观测性全做全的开源实现 |
| 要"可编辑的记忆图" + 分层演进 | **MemOS** | MemCube 隔离 + L1/L2/L3 分层 + 图结构可 inspect/edit；生态 plugin 多（含 DSH） |
| LangGraph 技术栈 | **langmem** | 与 LangGraph long-term store 原生集成；但项目强度偏低（90 天 13 提交、无 GitHub release） |
| 论文复现 / 学术对照 | 可以看 **Memary / AutoGen**，但**不要投产** | 均已停更/归档 |

**一个务实的组合建议（本文推断）**：
`原始层`：openai-agents `sessions` 或自己的 append-only 表 →
`派生层`：mem0（薄抽象，便于替换）或 graphiti（需要时间语义时）→
`常驻层`：手写/半自动维护的 Markdown 索引（Claude Code 模式）→
`维护层`：离线 consolidation 任务（Copilot Dreaming 模式）+ 人工审计入口。

---

## 7. 参考链接

**开源项目**
- mem0 — https://github.com/mem0ai/mem0
- graphiti — https://github.com/getzep/graphiti ；Zep 论文 https://arxiv.org/abs/2501.13956
- letta（指针仓）— https://github.com/letta-ai/letta ；当前源码 https://github.com/letta-ai/letta-code ；文档 https://docs.letta.com
- cognee — https://github.com/topoteretes/cognee ；论文 https://arxiv.org/abs/2505.24478
- Memary — https://github.com/kingjulio8238/Memary
- txtai — https://github.com/neuml/txtai
- basic-memory — https://github.com/basicmachines-co/basic-memory
- memobase — https://github.com/memodb-io/memobase ；继任项目 https://github.com/memodb-io/Acontext
- MemOS — https://github.com/MemTensor/MemOS
- openai-agents-python sessions — https://openai.github.io/openai-agents-python/sessions/
- langmem — https://github.com/langchain-ai/langmem
- crewAI memory — https://docs.crewai.com/en/concepts/memory
- autogen（已归档）— https://github.com/microsoft/autogen → https://github.com/microsoft/agent-framework

**编码 agent 官方文档**
- Claude Code memory — https://code.claude.com/docs/en/memory
- Cursor rules — https://cursor.com/docs/rules
- Copilot custom instructions — https://docs.github.com/en/copilot/concepts/prompting-and-context/custom-instructions
- Copilot Memory — https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-memory
- Copilot Dreaming — https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-dreaming
- AGENTS.md — https://agents.md/
- Aider conventions — https://aider.chat/docs/usage/conventions.html
- Cline Memory Bank — https://docs.cline.bot/best-practices/memory-bank

**社区实测 / 争议 / 审计**
- mem0 #4904（v2 无冲突消解）— https://github.com/mem0ai/mem0/issues/4904
- mem0 #5205（重复记忆 + 召回不按时间加权）— https://github.com/mem0ai/mem0/issues/5205
- mem0 #4705（候选池 limit=5）— https://github.com/mem0ai/mem0/pull/4705
- Claude Code #83114（索引整理税）— https://github.com/anthropics/claude-code/issues/83114
- Claude Code #23769（记忆腐化 → 级联错误）— https://github.com/anthropics/claude-code/issues/23769
- Claude Code #24474（孤儿记忆文件）— https://github.com/anthropics/claude-code/issues/24474
- Letta 论坛 #149（prompt cache 失效）— https://forum.letta.com/t/breaking-prompt-caching/149
- Cursor 论坛（Memories 被移除）— https://forum.cursor.com/t/are-my-memories-gone/144057
- Zep vs Mem0 benchmark 争议 — https://github.com/getzep/zep-papers/issues/5
- LoCoMo 独立审计 — https://github.com/dial481/locomo-audit
- HN 讨论：AI memory with biological decay — https://hn.nuxt.dev/item/47914367

---

*本文由研究助手整理。所有数字截至 2026-11-06 检索时点；"官方宣称"与"社区实测"在正文中已逐条标注，请勿混用。*
