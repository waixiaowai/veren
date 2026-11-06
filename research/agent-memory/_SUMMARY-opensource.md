# 摘要：Agent 记忆系统 · 开源选型 facet（≤20 行）

> 交付失败说明：`send_message` 向 `session-b07c6c58-1843-4755-b78e-53bfaa1e8866` 两次返回 `subagent ... is unavailable`，故将摘要落盘于此供 lead 取用。

产出：`C:\Users\imeep\Documents\cursour\research\agent-memory\facet-opensource.md`（51KB / 516 行）

**开源三强（不只是 star）**
1. mem0ai/mem0 — 68,483★ Apache-2.0，2026-11-04 push。集成最广、抽象最薄（add/search），最易替换。
2. getzep/graphiti — 32,573★ Apache-2.0。唯一把 validity window 做成一等公民（bi-temporal），冲突靠"失效不删除"结构性解决。
3. topoteretes/cognee — 33,096★ Apache-2.0，2026 迭代最猛，graph+vector 双层、可本地无 LLM 跑。

**编码 agent 记忆真相：文件即记忆，且是产品主动选择**
- 六家（Claude Code / Cursor / Copilot / Codex / Aider / Cline）无一走向量库；载体是 CLAUDE.md / .cursor/rules / AGENTS.md / CONVENTIONS.md / memory-bank/*.md。
- 最硬证据：**Cursor 在 v2.1.x 直接删除了 Memories 功能**，官方让用户导出成 `.mdc` 规则；用户结论"跟 .mdc 几乎没区别"（forum.cursor.com/t/are-my-memories-gone/144057）。
- 唯一做成自动记忆产品的是 **Copilot Memory**：citation 回查 + 投票淘汰 + 90 天 TTL（可配 7–180；检索不重置、upvote 才重置）+ secret 扫描 + billing entity 租户隔离；配套 **Copilot Dreaming** 做离线去重纠错。
- **Claude Code auto memory** = `MEMORY.md` 索引（前 200 行 / 25KB 注入）+ topic 文件按需 Read；无向量库。

**最值得警惕的三个坑**
1. **mem0 v2 ADD-only 无冲突消解**：#4904 —— "我叫 Alice"再"我叫 Bob"两条永久并存，抽取后唯一去重是 MD5 精确哈希。叠加 #4705：候选池 `limit` 硬编码 5，72 条记忆就导致该 UPDATE 的走 ADD。
2. **memory bloat 变成"整理税"**：anthropics/claude-code#83114 —— 1,200+ 记忆文件 / 26MB，为超 55 字节中断产品任务修剪索引，16 天手工压缩 9 次。配套 #23769 错误固化级联、#24474 孤儿记忆文件。
3. **benchmark 全部作废**：LoCoMo 独立审计 6.4% 标准答案错、分数天花板 93.57%、judge 62.81% 接受错答案、56% 相邻对比统计不可分；Zep 84% 被 Mem0 掀翻、Zep 自认修正 75.14%；mem0 README 自认 92.5 分含闭源优化、OSS 跑不出。

**另需知会（可能影响其他 facet）**
- `letta-ai/letta`（25,360★）已空壳，指向 `letta-ai/letta-code`（3,787★）；V1 server 在 `archive` 分支退役。
- `microsoft/autogen` 已官方归档（README 声明），但 GitHub API `archived` 仍为 false（元数据滞后）；根 `LICENSE` 实为 **CC-BY-4.0**。
- `basic-memory` 是 **AGPL-3.0**；`memobase` 自 2026-01 停更且仍 v0.0.42；`Memary` 自 2024-10 停更。
