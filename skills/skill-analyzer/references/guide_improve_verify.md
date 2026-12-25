# 闭环改进与静态回归验证 (`approve` → `diff` → `verify`)

1. **先方案，后解锁**：仅基于已确认的 `P0`/`P1` 问题向用户提出精简、可验证的修复方案，明确改动文件范围与潜在影响。
2. **严格工作副本隔离**：获得用户明确批准后，执行 `python scripts/cli.py approve <project_id> --note "..."` 解锁 `source/working-copy/`；严禁修改 `original/` 与 `snapshot/`。
3. **生成补丁与回归对比 (`07_verify.json`)**：完成修改后依次运行 `cli.py diff <project_id>` 与 `cli.py verify <project_id> [--run-record runs/xxx.md]`，核验 `entry_tokens_delta`、`total_tokens_delta`、`dead_links_delta` 与 `security_alerts_delta` 是否符合预期；若未关联 `approve` 之后新录制的 `record-run` 记录，`verify` 会诚实标记为 `static_only` 并给出提示，再执行 `cli.py report <project_id>` 刷新终稿报告。
