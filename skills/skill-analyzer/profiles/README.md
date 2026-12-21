# Skill Analyzer Profiles (v4.1)

不同形态的 Agent Skill，**审查权重、跳过规则与读者首屏重点完全不同**。分析阶段 3（`mechanism`）前，先结合 `init` 输出的 `suggested_profile` 与源码特征选定最贴合的 Profile，并在 `03_mechanism.json` 中写入 `profile_id`。

| Profile | 适用形态 | 默认 `skill_archetype` | 可跳过 `system_model` | 首要审查重心 |
|---|---|---|---|---|
| `knowledge` | 纯规范、评审标准、领域清单、提示词技巧手册 | `instructional` | 是 | 触发边界、上下文精简、参考分层 |
| `generator` | 代码/界面/文档/资产生成器，含模板或渲染管线 | `scripted` | 否 | 入口体积、输出约束、模板与资产隔离 |
| `workflow` | 多阶段编排、审批门禁、子代理路由或元技能 | `workflow_system` | 否 | 控制流、人工门禁、反幻觉校验 |
| `adapter` | CLI / MCP / 外部 API / 浏览器等外部工具封装 | `scripted` | 否 | 安全边界、环境变量、超时与降级兜底 |
| `stateful` | 持久化工作区、本地状态机或结构化记录读写 | `workflow_system` | 否 | 原子写入、路径隔离、数据一致性 |
| `orchestrator` | 薄入口、能力地图、分流与子能力委托路由 | `workflow_system` | 否 | 路由边界、交接契约、终止条件、生态冲突 |

- 若一个 Skill 混合多种特征，按**最高风险或最核心驱动机制**选主 Profile（优先顺序：`stateful` > `adapter` > `orchestrator` > `workflow` > `generator` > `knowledge`）。
- 所有 Profile 均通过 `schemas/profile.schema.json` 校验：可运行 `python scripts/cli.py profiles` 查看全部列表，或 `python scripts/cli.py profiles <id>` 查看单项详情。
- 使用 `python scripts/cli.py classify <project_id> --profile <id> --reason "..."` 可将归类结果显式写入项目状态并留下审计事件。
