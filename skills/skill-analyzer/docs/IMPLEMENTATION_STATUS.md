# v4.0.0 实现状态与边界

## 已实现并测试
- **线性工作区生命周期**：`init / inventory / status / commit / skip / approve / diff / verify / report / list / viewer`，产物统一按 `00_inventory.json` – `07_verify.json` 顺序列盘。
- **分层 Token 预算与文件角色**：自动划分 `skill_entry` / `reference` / `script` / `schema` / `asset` / `docs` / `test` / `other`，精确区分入口常驻 Token 与非运行时文档/测试体量，并检测未被主流程引用的 `orphan_references`。
- **Python AST + 正则混合安全预扫**：对 Python 脚本进行 `ast.parse` 语义识别并标记 `detection_method: "ast" | "regex"`，配合 `frontmatter_audit` 检查触发描述和负向边界完整性。
- **严格 Schema 与证据防篡改**：`validate_json_schema` 支持 `minLength`（含空白拦截）、`additionalProperties`；`evidence_ids` 不可原地修改，悬空引用或未绑定 `kind=runtime` 的实测宣称均被拒绝。
- **跨平台与导入安全**：保留上级 `.skill-analyzer-workspace` 自动发现、Git `core.symlinks=false` 克隆、本地符号链接过滤、Zip Slip/炸弹防护及 Windows UTF-8 BOM 兼容。
- **终稿报告一致性**：`build_final_report` 输出的 8 章节与 `references/methodology.md` 一一对应。

## 边界说明
- JSON Schema 校验器仍是零依赖的 draft-07 实用子集，不宣称支持全部 Draft 2020-12 关键字（如 `allOf` / `oneOf`）。
- 真实执行验证依赖外部隔离运行环境；CLI 自身不内置容器沙箱。
- 语义判断（如架构形态、机制拆解、误报裁定、问题定级）由 Agent 基于源码与静态底座完成，CLI 负责确定性边界守护与汇总。
