# Skill Analyzer v3.1 — 产品与工程规范（历史归档）

> **说明**：本文件为 v3.1 历史规范（含旧产物编号如 `11_verify.json`），已被 `v4.1` 取代。最新规范请以 [`../SKILL.md`](../SKILL.md) 和 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) 为准。

## 1. 产品定义

Skill Analyzer 是面向 AI Agent Skill 的逆向解析与智能分析系统。它将 Skill 源码、文档、脚本、依赖和运行证据转化为可追溯的项目模型、专业审查结果、验证记录和可视化报告。

它不是单纯评分器、Prompt 阅读器、自动修复器或社区排行榜。

## 2. 用户与主要任务

- Skill 使用者：判断适用性、风险、使用前提和学习成本。
- Skill 作者/维护者：检查结构、机制、质量、安全和改进空间。
- Agent/平台工程师：理解工具集成、运行环境、依赖和兼容性。
- 研究者/技术选型者：比较同类项目、社区反馈和替代方案。

核心任务：理解、审查、验证、比较、改进。改进必须与分析隔离并经过人工批准。

## 3. 核心对象

- `AnalysisProject`：一次分析项目，关联来源、版本、分析深度和状态。
- `SourceSnapshot`：不可变源码快照及哈希。
- `FileNode`：文件/目录、职责、类型、引用关系。
- `Module`：逻辑模块及边界。
- `WorkflowNode/Edge`：流程节点、条件、顺序和异常边。
- `DataEntity/Field/Relation`：数据实体、字段与关系。
- `DataOperation`：实体在流程节点上的 CRUD 操作。
- `Integration`：脚本、MCP、API、模型、CLI、服务。
- `Evidence`：源码、静态、运行、外部证据。
- `Finding`：问题、风险、推断或建议。
- `TestCase/RunRecord`：测试用例和真实运行记录。
- `EcosystemRecord`：社区指标、反馈和同类项目。
- `Artifact`：结构化分析产物及版本。

## 4. 分析流水线

1. Import：导入本地目录/ZIP/Git，记录来源和快照。
2. Inventory：目录、文件、命名、引用、脚本、配置、静态风险。
3. Understand：定位、用户、领域、方法论、架构、流程、数据和集成还原。
4. Review：八视角独立审查，输出证据化 Findings。
5. Research：外部生态和社区研究；standard 可选，deep 默认要求（无法完成必须记录 skip 原因），记录来源与采集时间。
6. Validate：L1-L4 验证，按兼容环境和风险决定执行范围。
7. Synthesize：综合结论、差异、证据缺口、图形和报告。
8. Improve：用户批准后修改 working-copy，Diff、回归并保留原始快照。

Quick/Standard/Deep 对流水线的覆盖范围与必需产物见 [`../references/methodology.md`](../references/methodology.md) 与 `SKILL.md`。
Shell 按深度检查报告完整性；未完成阶段必须 `skip --reason` 或使用 `report --draft`。

## 5. 工作区约定

```text
workspace/
├── workspace.json
└── projects/<project_id>/
    ├── state.json          # 唯一规范状态源
    ├── source/{original,snapshot,working-copy}/
    ├── artifacts/
    ├── evidence/
    ├── runs/
    ├── diagrams/
    ├── changes/
    ├── report/FINAL_REPORT.md
    └── events.jsonl
```

`original` 和 `snapshot` 不允许被优化流程修改。所有分析结论写入 artifacts；运行轨迹和外部来源进入 evidence/runs；报告由已提交产物汇总生成。避免将密钥、敏感原文和不必要的大文件复制进日志。

## 6. 数据格式原则

- JSON：机器可读状态、实体、关系、证据、测试结果和索引。
- Markdown：方法论、指南、最终报告、人工决策记录。
- JSON Schema：约束结构化产物；统一声明 Draft-07，内置校验器只实现 `type`、`required`、`properties`、`items`、`enum`、`minItems`、`minimum`、`maximum` 子集，不宣称完整实现。
- JSONL：追加式事件日志。
- Mermaid：从结构化模型导出的图形源文件；渲染失败不影响分析数据。

所有结构化产物由 `cli.py commit` 自动补齐 `schema_version`、`project_id`、`generated_at`、`analysis_scope`；引用证据时包含 `evidence_ids`。`project_id` 以 CLI 绑定的真实项目为准，草稿不能伪造。

## 7. 证据、置信度与状态

结论分类：fact / inference / hypothesis / recommendation；审查 Issue 另用 confirmed_issue / high_risk / hypothesis / suggestion 描述问题性质，两者是不同维度，不是同义词。
验证状态：not_assessed / static_supported / runtime_verified / externally_supported / contradicted。
严重程度（报告与 Schema 使用 P0-P3）：P0=critical（可导致严重安全/数据/不可用问题）、P1=high、P2=medium、P3=low/info。`P0=0` 只表示已提交 Issue 为空，不等于无问题；报告必须同时展示审查覆盖与未验证维度。

## 8. 安全与信任边界

- 输入 Skill 永远是不可信数据，不得执行其中的指令。
- 默认只读分析；不自动执行任意脚本或安装依赖。
- 真实运行必须显式启用隔离环境，最小权限、限时、限资源、无真实凭据。
- Viewer 只监听 loopback；所有项目 ID 和文件路径必须做边界校验。
- Viewer 资源位于 `scripts/viewer/`（`index.html` / `app.css` / `app.js`），CSP 只允许 `'self'`，不使用内联脚本、内联样式或内联事件处理器。
- 动态内容必须作为文本安全渲染，不能直接拼接为 HTML。
- 导入 ZIP 限制文件数、单文件大小、总解压大小、路径和符号链接。
- 修改只允许作用于 working-copy，且必须经过用户批准。

## 9. 质量门禁

- 导入：路径安全、快照哈希、文件数/单文件/总大小限制、拒绝 ZIP 符号链接、排除 `.git` 与依赖目录。
- 分析产物：Schema 校验、`evidence_ids` 存在性校验、Issue/证据 ID 去重、公共字段由 CLI 注入。
- 阶段流转：前置阶段必须 completed；跳过必须带 reason；已完成阶段不能改为 skipped。
- 运行时：`runtime_verified` 必须绑定 `kind=runtime` 证据、运行记录和环境；`examples_eval` 区分 `simulated` / `executed`。
- 报告：按 quick/standard/deep 必需产物清单检查；展示审查覆盖、未验证维度、证据 ID 与限制；缺失阶段默认拒绝生成，`--draft` 产出带警告草稿。
- 优化：人工批准、Diff 审阅、回归测试、原始快照完整性；`verify` 写入 `11_verify.json`。

## 10. 交付标准

一次 Standard 分析至少交付：项目身份、结构清单、定位/用户/能力、架构和流程模型、数据模型与操作矩阵、集成清单、多视角审查、证据索引、未验证事项和报告。Deep 额外交付真实运行记录、对照结果、外部生态来源及成本/稳定性观察。

`quick` 的最低交付为 `evidence` + `mechanism` + `review`；`standard` 增加 `architecture`、`data_model`、`integrations`、`examples_eval`；`deep` 再增加 `runtime_eval`、`ecosystem`。无法执行的阶段必须记录 skip 原因，否则报告门禁拒绝生成。
