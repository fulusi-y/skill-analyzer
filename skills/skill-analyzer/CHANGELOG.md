# Changelog

## 4.1.0
- **面向普通使用者的通俗层 (`user_guide`)**：在 `03_mechanism.json` 中新增白话速懂层（一句话功能、输入与产出、核心步骤、提问示例、用前提醒），并自动前置到终稿报告顶部；`cli.py commit` 对 `schema_version=4.1` 强制要求补齐 `profile_id`、`goal.solution_approach`、`user_guide`、`adoption_verdict`，并对疑似技术黑话与源码行号引用输出警告。
- **6 大类型 Profile 与调和采用建议**：内置 `knowledge` / `generator` / `workflow` / `adapter` / `stateful` / `orchestrator` 六类 Profile 及 `cli.py profiles` / `classify` 命令；引入 `compute_adoption_verdict` 自动调和静态风险与机制结论，避免自相矛盾。
- **三档可测性模型与半程实测闭环**：`06_evaluation.json` 支持 `testability`（`self_contained` / `partial_prompt_only` / `external_gated`）、`evaluation_mode: "partial_executed"`、`full_output` 与 `external_step_note`；`executed` 与 `partial_executed` 均强制绑定 `kind=runtime` 证据；终稿报告完整渲染三档状态、外部阻塞与人工补测清单。
- **实测记录一键落盘 (`record-run`) 与路径校验**：新增 `cli.py record-run` 将运行输出安全写入 `runs/`、计算 SHA-256 并追加登记 `kind=runtime` 证据；`commit` 校验 `run_record` 必须在 `runs/` 内且文件真实存在，防止越界与死链。
- **诚实回归范围与扫描局限说明**：`cli.py verify` 区分 `static_only` / `static_plus_runtime` 并支持 `--run-record` 显式关联修改后实测记录；静态报告自动标注非 Python 脚本仅覆盖正则匹配的扫描局限。
- **独立 Viewer 升级**：`viewer_server.py` 同步至 `v4.1.0`，新增只读 `runs/` 记录列表与安全读取接口，并提示与新版 Workbench 前端的分工。

## 4.0.0
- **工程重构与线性产物收敛 (`00` – `07`)**：将原本编号混乱的 12 个分散产物重组为 `00_inventory` → `01_static` → `02_evidence` → `03_mechanism` → `04_system_model` → `05_review` → `06_evaluation` → `07_verify` 的 8 阶段线性契约。
- **按 Skill 形态建模 (`skill_archetype`)**：引入 `instructional | scripted | workflow_system` 分类，纯指令型 Skill 可合法跳过 `system_model`，消除强制编造 ER 图与模块的模板化失真。
- **Skill 原生审核维度**：新增 `trigger_audit`（触发路由清晰度与负向边界审计）、`trigger_tests`（正/负/边界触发精度测试），并将审查维度重构为 `trigger_routing`、`context_budget`、`control_flow`、`security_boundary`、`maintainability`。
- **分层 Token 预算与孤立文件检测**：区分 `entry_tokens`（入口常驻开销）、`references_tokens`、`runtime_scripts_tokens` 与 `non_runtime_tokens`，并在 `00_inventory.json` 中自动识别未被引用的 `orphan_references`。
- **Python AST 安全扫描**：对 `.py` 脚本启用 `ast.parse` 语义分析，精准捕获 `subprocess(..., shell=True)`、`os.system/popen`、`eval/exec/compile`、`pickle.loads`、不安全 `yaml.load`、网络请求及写入操作，并区分注释/字符串字面量以降低误报。
- **严格校验与统一文档**：JSON Schema 校验器新增 `minLength`（拒绝空白字符串占位）与 `additionalProperties` 支持；全部指南统一为中文，移除不存在的外部 Skill 引用，终稿报告对齐 8 章节规范。

## 3.1.2
- Viewer 模型页新增实体关系图（SVG）与 CRUD 矩阵；实测页改为运行用例时间线。
- 报告页新增 `.md` 下载与源码抽屉焦点恢复。

## 3.1.1
- Viewer 重做为白盒工作台；CSP 只允许 `'self'` 资源，移除内联脚本与样式。

## 3.1.0
- 证据链强制、运行时防伪造校验、阶段依赖与报告门禁、ZIP 安全校验与 Windows BOM 兼容。

## 3.0.0
- 升级为白盒分析与工作区生命周期引擎。
