# Skill Analyzer v4.1 — 分析方法论与专业审查标准

> 目标不是泛泛复述文档，而是按“由浅入深”的三层视角看透一个 Agent Skill：**① 普通使用视角**（它到底帮我做什么、输入/产出是什么、3~5 步白话流程与装前提醒——不带工程黑话）；**② 设计理解视角**（核心解题思路、沉淀了哪些实战技巧与经验、资料如何按需分层加载）；**③ 工程审计视角**（何时被触发、占多少上下文、流程是否可控、边界是否安全、是否真实优于基线）。

## 1. 分析对象与三层证据视角

Skill 是由入口说明书（`SKILL.md`，每次触发常驻路由与铁律）、按需参考手册（`references/`，按阶段读取的领域经验与规范）、确定性脚本/工具（`scripts/`，不占上下文的可靠执行）及契约规范（`schemas/`）构成的可执行知识包。每项结论必须区分三层事实状态：

1. **声明层（Declared）**：Frontmatter 与文档声称的目标、触发场景、约束与能力。
2. **实现层（Implemented）**：源码指令结构、AST 脚本行为、文件引用关系、状态流转与外部副作用。
3. **验证层（Verified）**：在明确环境中经运行记录或对照实验验证后的真实表现。

三者存在不一致时，必须在结论中显式披露差异，不得用作者声明覆盖实现缺陷。

## 2. Skill 架构形态分类 (`skill_archetype`)

为避免强行套用重量级软件工程模板，先依据真实结构将 Skill 分为三类：

- **`instructional`（纯指令型）**：以 `SKILL.md` 及少量参考文档为主，无核心执行脚本或持久化状态机。可合法跳过 `04_system_model.json`，聚焦于触发精度、上下文预算与提示词指令质量。
- **`scripted`（脚本驱动型）**：包含 `.py` / `.sh` / `.js` / `.ts` 等确定性脚本或本地工具封装，需重点审查 AST 安全边界、参数契约、错误兜底与输入校验。
- **`workflow_system`（系统工作流型）**：具备多阶段状态机、结构化产物存储、审批门禁或跨工具/服务集成，须完整建立模块依赖、数据生命周期与 CRUD 矩阵。

## 3. 五大 Skill 原生健康维度（按 Profile 权重侧重）

所有审查先明确两件不同的事：**工程健康体检（本节，反映结构与安全边界）** 与 **实证效果（第 5 节，反映实际跑起来是否比裸模型更好）**。不同类型 Skill 按 `profiles/<id>.json` 的 `dimension_weights` 分配深度，**严禁将五项裸相加成 `X/25` 当作“Skill 总分”**；未验证（`unverified`）或不适用（`not_applicable`）项固定 `score=0` 但**不计入扣分**。

1. **触发准不准（`trigger_routing`）**：Frontmatter `description` 是否同时界定正向适用与负向排除边界；是否存在语义过宽导致误触发，或关键词缺失导致漏触发。
2. **省不省上下文（`context_budget`）**：区分入口常驻开销（`SKILL.md` `entry_tokens` 建议 ≤ 2500）、按需参考开销（`references_tokens`）与非运行时资产（`docs/`、`tests/`）；隔离的前端/静态包体积不与上下文开销重复扣分。
3. **执行稳不稳（`control_flow`）**：阶段顺序与门禁是否由代码硬约束、外部调用是否有超时/降级/重试、长流程是否依赖易忘的纯对话记忆（`llm_memory_only`）而非文件状态机。
4. **边界安不安全（`security_boundary`）**：针对 AST 与正则扫描命中的危险调用（`subprocess(shell=True)`、`eval/exec`、危险删改、`yaml.load`、硬编码密钥）及 Prompt Injection 风险逐一核实真伪；越权或全局改动是否受人工门禁保护。
5. **维护省不省心（`maintainability`）**：模块边界是否清晰、文档与代码实现是否一致、是否存在死链/孤立文件与核心测试缺口。

## 4. 证据分级与问题定性规范

每条证据（`02_evidence.json`）使用统一结构：`evidence_id`、`kind`（`source | static | runtime | external | user_input`）、`locator`（相对路径与行号或运行日志路径）、`excerpt_or_observation`、`collected_at`、`confidence`。

问题定性严格解耦**影响级别（回答“对采用有何影响”）**与**确定程度（回答“证据多扎实”）**：
- **影响级别**：
  - `P0` **阻断采用**：安全漏洞、数据破坏、注入越权或主路径必然失败（仅在 `confirmed_issue` / `high_risk` 时触发暂缓采用）。
  - `P1` **用前留意**：入口明显超标（>2,500t）、关键调用缺超时/兜底或高概率误触发/漏触发（仅在 `confirmed_issue` / `high_risk` 时触发留意采用）。
  - `P2` **维护优化**：不影响当前安全使用，适合维护者后续改善（文档漂移、测试缺口、单体过大）。
  - `P3` **低噪提示**：参考性规范建议或静态扫描误报备忘。
- **确定程度**：`confirmed_issue`（已确认）、`high_risk`（高风险未复现）、`hypothesis`（待验证假设）、`suggestion`（优化建议）。

## 5. 实证与对照评测规范 (`06_evaluation.json`)

- **触发精度测试（`trigger_tests`）**：至少构造正向必触、边界歧义、负向不触三类 Prompt，逐一评估 `expected_trigger` 与实际路由匹配结果。
- **任务基准对比（`task_benchmarks`）**：在相同任务（`happy_path` / `ambiguous_input` / `edge_failure`）下对比 Baseline（无 Skill）与 Target（加载 Skill），显式标注 `testability.tier`（`self_contained | partial_prompt_only | external_gated`）、`evaluation_mode: "simulated" | "partial_executed" | "executed"` 与面向决策的 `value_gain`（`significant_gain | modest_gain | neutral | regression | pending_external | unverified`）。
- **单 Skill 闭环优先**：`ecosystem` 生态冲突排查为可选项，仅当工作区存在同域已分析项目且需要横向对比时填写。
- **运行时验证（`runtime_validation`）**：只有当真实执行日志（`kind=runtime`）与运行环境记录齐全时，才允许标记 `runtime_verified`。

## 6. 终稿报告结构（8 章节强一致规范）

`cli.py report` 确定性汇总各阶段 JSON，生成与本规范一一对应的 8 个章节：

1. 领域归类、形态定位与触发路由审计
2. 静态结构、分层 Token 预算与安全预扫
3. 工作流、状态持久化与工具容错
4. 系统架构、数据流转与外部集成
5. 五维工程审查与分级问题清单
6. 触发测试、实证基准与运行时验证
7. 生态冲突与优化回归对比
8. 证据登记索引与报告完整性边界
