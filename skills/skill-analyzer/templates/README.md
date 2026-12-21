# 草稿模板（templates/）

每个可提交产物提供一份与 `schemas/*.schema.json` 对齐的最小起步骨架，减少模型对着 Schema 手写整份 JSON 的字段遗漏与格式错误。

## 使用流程

```bash
# 1. 生成草稿骨架（省略 --out 则输出到 stdout）
python scripts/cli.py template review --out _draft_review.json

# 2. 查看选定 Profile 的关注点、权重与必查项
python scripts/cli.py profiles workflow

# 3. 删除 __template__ 并替换全部 REPLACE_ME 后提交
python scripts/cli.py commit <project_id> --artifact review --file _draft_review.json
```

## 防呆规则

- **占位符硬拒绝**：任何键或字符串值中仍残留 `REPLACE_ME` 的草稿，都会被 `cli.py commit` 以 `template_error` 拒绝。
- **保守默认值**：模板默认使用 `kind: "source"`、`verdict_quadrant: "inconclusive"`、`evaluation_mode: "simulated"`、`verification_status: "not_assessed"`、`status: "unverified"`，必须依据真实证据逐项改写。
- **模板清单**：`evidence.json`、`mechanism.json`、`system_model.json`、`review.json`、`evaluation.json`（`inventory`、`static`、`verify` 由 CLI 自动生成，无需草稿模板）。
