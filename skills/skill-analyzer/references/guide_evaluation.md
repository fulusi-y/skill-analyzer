# 阶段 6 指南：实证评测、可测性分级与生态冲突 (`06_evaluation.json`)

1. **先诚实判定可测性档位 (`testability`)**：
   - `self_contained`（可直接实测）：不依赖外部授权/平台，本地 Agent 可直接完成同题「裸跑 vs 挂载 Skill」真实对照。
   - `partial_prompt_only`（部分可测）：下游需要第三方平台（如生图、部署、发送消息），但前置的**提示词、方案、结构化产出流程**完全可测。先跑通并验证前置提示词产出，再把第三方调用步骤在 `external_blockers` 与用例 `external_step_note` 中明确预留。
   - `external_gated`（依赖外部授权）：强依赖 OAuth、私钥、SaaS 账号或写操作，无法自动闭环。此时不强跑、不伪造，列出所需授权与风险，并在 `manual_checklist` 提供 1~3 条用户连上授权后的最小手动验货步骤。
2. **触发路由验证 (`trigger_tests`)**：
   - 设计覆盖“正向必触发”、“负向干扰不触发”、“模糊边界”的测试 Prompt，标注 `expected_trigger` 与评估结论（`matched | missed | false_positive | unverified`），并关联证据 ID。
3. **任务基准对比 (`task_benchmarks`)**：
   - 尽量覆盖 `happy_path`、`ambiguous_input`、`edge_failure` 场景，对比 Baseline（不用 Skill）与 Target（挂载 Skill）的轮次、Token、工具调用次数与过程差异。
   - 如执行了真实对话或提示词生成，尽量把完整生成结果填入 `baseline.full_output` 与 `target.full_output`（或落盘至 `runs/` 并填写 `run_record` 路径），便于用户在展示页直接审阅和复制。
   - 必须如实声明 `evaluation_mode`：
     - `simulated`：纯静态推演（不得伪称实测）。
     - `partial_executed`：前置提示词/方案层已真实执行，下游第三方调用预留未跑（每条用例均须绑定 `kind=runtime` 证据）。
     - `executed`：端到端完整真实执行（每条用例均须绑定 `kind=runtime` 证据）。
   - 同时诚实填写面向选型决策的 `value_gain`：`significant_gain`（明显提效）/ `modest_gain`（略有帮助）/ `neutral`（与裸跑差不多）/ `regression`（不如裸跑，将直接把采用建议调和为 `hold`）/ `pending_external`（外部步骤待验）/ `unverified`（未实测）。
4. **运行时验证 (`runtime_validation`)**：
   - 无法隔离运行不可信脚本或外部平台时，诚实填写 `verification_status: "not_assessed"` 或 `"static_supported"` 并说明环境限制。
   - 仅当存在真实执行记录且每条用例均绑定 `kind=runtime` 证据时，方可使用 `"runtime_verified"`。
5. **工作区生态冲突 (`ecosystem`，可选)**：
   - 仅当工作区已有同域 Skill 且你需要排查冲突时填写（可先运行 `python scripts/cli.py list --domain <domain>`）；单 Skill 闭环分析可省略此字段。
