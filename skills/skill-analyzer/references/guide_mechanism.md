# 阶段 3 指南：机制还原与触发审计 (`03_mechanism.json`)

提交前确保 `02_evidence.json` 已落盘；顶层 `evidence_ids` 至少包含 1 条源码或静态证据。

1. **领域、Profile 与架构形态 (`domain`、`profile_id` & `skill_archetype`)**：
   - 领域从 8 个标准枚举中选择，并用 `sub_domain` 补充细分场景。
   - 结合 `init` 输出的 `suggested_profile` 与 [profiles/README.md](../profiles/README.md) 选定主 `profile_id`（`knowledge` / `generator` / `workflow` / `adapter` / `stateful` / `orchestrator`），并可用 `cli.py classify` 写入项目状态；如实填写 `skill_archetype`：`instructional`（纯指令型）、`scripted`（脚本驱动型）或 `workflow_system`（多阶段系统工作流型）。
2. **面向普通使用者的通俗说明层 (`user_guide`，第一优先级必填)**：
   - 想象读者完全没有编程经验，只想知道“这是什么、怎么用、安不安全”。**严禁**在这里出现函数名、节点 ID、源码行号或未解释的工程缩写（如 AST、CRUD、Token、JSON Schema、Frontmatter）。
   - `one_liner`：一句大白话讲清“它能帮你做什么”，不要写审查裁决（如“结构稳健可采用”），也不要只罗列技术痛点。
   - `best_for` / `not_for`：适合哪些日常需求、哪些事别找它。
   - `inputs` / `outputs`：你需要提供什么（如一段文字、一个文件夹）→ 完成后它会还你什么结果。
   - `simple_flow`：压缩提炼 **3~5 步纯白话核心流程**（每步含 2~6 字短标题 + 一句说明），与工程侧 `workflow.nodes` 解耦。
   - `example_prompts`：2~3 句普通人真的会说、可以直接复制使用的提问示例。
   - `safety_note`：一句大白话说清要不要额外装软件、会不会联网发数据、会不会改动本地文件。
3. **痛点、解法与实战心法 (`goal.solution_approach` & `key_techniques`，面向创作者与学习者)**：
   - 除了填写 `goal.core_problem`，必须用通俗清晰的语言填写 `goal.solution_approach`：说明该 Skill 具体**分几步、用什么抓手**把裸模型的痛点解决掉。
   - 提炼 3~5 条最具借鉴价值的 `key_techniques`（`title`、`category`、`why_it_works`、`implementation`、`source_ref`），正面回答"它提供了哪些技巧、经验与设计思路"，包括提示词技巧（`prompt_craft`）、流程门禁（`workflow_gate`）、上下文编排（`context_trick`）、确定性脚本保障（`deterministic_guard`）或反模式禁令（`anti_pattern`）。
4. **触发路由审计 (`trigger_audit`)**：
   - 审查 Frontmatter `description` 清晰度（`precise | broad | ambiguous | missing`）。
   - 提炼 `positive_triggers`（正向应触发意图）与 `negative_boundaries`（负向不适用边界）。
   - 若缺少负向约束或表述过宽，在 `false_trigger_risks` 说明具体误触发情景。
5. **上下文工程、知识分层与价值象限 (`context_design` & `verdict_quadrant`)**：
   - 评估渐进式加载水平（`good | partial | none`），结合 `01_static.json` 的 `entry_tokens` 与 `references_tokens` 判断入口是否臃肿。
   - 填写 `context_design.loading_layers`，拆解 `SKILL.md` 入口说明（`entrypoint`）、按需参考手册（`reference`）、执行脚本（`script`）、结构契约（`schema`）等各自装了什么经验、以及在什么条件下被读取或执行（`always | on_demand | tool_exec | dev_only`）。
   - 价值象限五选一：`high_value_core` / `stability_moat` / `over_engineered` / `high_risk` / `inconclusive`（证据不足时不得硬选前四项）。
   - 同时填写 `adoption_verdict`（`recommendation`: `adopt | caution | hold`、`headline`、`reasons`）。若 `01_static.json` 已提示入口超标（>2,500t）或存在高风险/全局配置改动，**严禁标为无保留 `adopt`**，须诚实说明 `caution` 原因。
6. **流程节点、状态持久化与工具兜底 (`workflow` / `state_model` / `tools`)**：
   - 还原 `workflow.nodes`（标明 `start | step | decision | tool_call | human_gate | end`）与 `edges`。
   - 核查 `state_model.persistence_mechanism`；复杂任务若仅靠 `llm_memory_only`，必须在 `risk_notes` 写明上下文遗忘风险。
   - 检查每个工具的 `has_error_fallback`，无兜底或仅依赖口头约束时如实标记 `false`。
