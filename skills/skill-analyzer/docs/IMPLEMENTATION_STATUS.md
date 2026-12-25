# v4.1.0 实现状态与边界

## 已实现并测试
- **线性工作区生命周期**：`init / inventory / status / record-run / commit / skip / approve / diff / verify / report / list / profiles / classify / template / viewer`，产物统一按 `00_inventory.json` – `07_verify.json` 顺序列盘。
- **分层 Token 预算与文件角色**：自动划分 `skill_entry` / `reference` / `script` / `schema` / `asset` / `docs` / `test` / `other`，精确区分入口常驻 Token 与非运行时文档/测试体量，并检测未被主流程引用的 `orphan_references`。
- **Python AST + 正则混合安全预扫**：对 Python 脚本进行 `ast.parse` 语义识别并标记 `detection_method: "ast" | "regex"`，配合 `frontmatter_audit` 检查触发描述和负向边界完整性；对非 Python 脚本在报告中显式提示仅覆盖正则匹配。
- **严格 Schema、v4.1 必填与证据防篡改**：`validate_json_schema` 支持 `minLength`（含空白拦截）、`additionalProperties`；对 `schema_version=4.1` 的 `03_mechanism.json` 强制要求 `profile_id`、`goal.solution_approach`、`user_guide` 与 `adoption_verdict`，并对 `user_guide` 中的疑似技术术语或行号引用给出警告。`evidence_ids` 不可原地修改，悬空引用或未绑定 `kind=runtime` 的实测宣称均被拒绝。
- **三档可测性与实测记录闭环**：支持 `self_contained` / `partial_prompt_only` / `external_gated` 与 `partial_executed`；`cli.py record-run` 一键落盘 `runs/` 并追加 `kind=runtime` 证据；`commit` 校验 `run_record` 路径安全且真实存在；`verify` 显式区分 `static_only` 与 `static_plus_runtime`。
- **跨平台与导入安全**：保留上级 `.skill-analyzer-workspace` 自动发现、Git `core.symlinks=false` 克隆、本地符号链接过滤、Zip Slip/炸弹防护及 Windows UTF-8 BOM 兼容。
- **终稿报告一致性**：`build_final_report` 前置「一分钟速懂」，输出的 8 章节与 `references/methodology.md` 一一对应，并完整渲染 `partial_executed`、`testability`、`external_step_note`、`run_record` 及 `verify` 回归范围。

## 边界说明
- JSON Schema 校验器仍是零依赖的 draft-07 实用子集，不宣称支持全部 Draft 2020-12 关键字（如 `allOf` / `oneOf`）。
- AST 语义安全扫描目前仅覆盖 `.py` 文件；Shell、JS/TS 等脚本依赖正则匹配，报告会自动标注此局限。
- 真实执行验证依赖外部隔离运行环境；CLI 自身不内置容器沙箱，外部授权类 Skill 走 `partial_prompt_only` / `external_gated` 分级预留。
- 语义判断（如架构形态、机制拆解、误报裁定、问题定级）由 Agent 基于源码与静态底座完成，CLI 负责确定性边界守护与汇总。
