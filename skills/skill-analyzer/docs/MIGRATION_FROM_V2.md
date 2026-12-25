# v2 → v3 迁移说明（历史归档）

> **说明**：本文件记录 v2→v3 历史迁移（`11_verify.json` / `06_verify.json` 等均为旧编号）。当前 `v4.1` 统一使用 `00_inventory.json` – `07_verify.json`。

## 保留
- original / snapshot / working-copy 分层。
- CLI 驱动的状态、提交、跳过、审批、Diff、回归与报告流程。
- JSON Schema 约束、事件日志和工作区索引。
- 原有 mechanism、review、examples_eval、ecosystem 产物。

## 新增
- 完整分析方法论和 v3 产品规范。
- 八个专业分析视角及声明/实现/验证三层区分。
- 确定性 `inventory` 命令与文件引用图。
- architecture、data_model、evidence、integrations、runtime_eval 产物入口。
- 数据模型、集成、运行验证和证据指南。
- Mermaid 图形表达规范。

## 兼容注意
- 新项目状态增加 architecture、data_model、evidence、integrations、runtime_eval 阶段。
- `verify` 产物文件名升级为 `11_verify.json`；报告仍兼容读取旧 `06_verify.json`。
- 旧 v2 工作区可继续读取原有主要产物，但建议在 v3 下重新导入源码并生成新的不可变快照，以避免新旧 Schema 混用。
- v3 CLI 仍是 Agent 协作分析框架，不是自动运行任意 Skill 的沙箱。真实运行环境必须由操作者另行配置。
