# 阶段 6 指南：实证评测、运行验证与生态冲突 (`06_evaluation.json`)

1. **触发路由验证 (`trigger_tests`)**：
   - 设计覆盖“正向必触发”、“负向干扰不触发”、“模糊边界”的测试 Prompt，标注 `expected_trigger` 与评估结论（`matched | missed | false_positive | unverified`），并关联静态或实测证据 ID。
2. **任务基准对比 (`task_benchmarks`)**：
   - 尽量覆盖 `happy_path`、`ambiguous_input`、`edge_failure` 三类场景，量化对比 Baseline（无 Skill）与 Target（加载 Skill）的轮次、Token 与工具调用次数。
   - 必须声明 `evaluation_mode`：`simulated`（推演对比，不得伪称实测）或 `executed`（真实执行，每条用例均须包含 `kind=runtime` 证据）。
3. **运行时验证 (`runtime_validation`)**：
   - 若无法隔离运行不可信脚本，诚实填写 `verification_status: "not_assessed"` 或 `"static_supported"` 并说明环境限制。
   - 仅当存在真实执行记录且每条用例均绑定 `kind=runtime` 证据时，方可使用 `"runtime_verified"`。
4. **工作区生态冲突 (`ecosystem`)**：
   - 先运行 `python scripts/cli.py list --domain <domain>` 检查工作区同域项目，排查 `trigger_overlap`、`scope_overlap` 与 `rule_contention` 三类冲突。
