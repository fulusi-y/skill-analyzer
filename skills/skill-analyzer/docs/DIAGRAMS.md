# v3 分析图谱示例（历史归档）

> **说明**：以下图形为早期 v3 表达示例；当前 `v4.1` 产物结构与方法论请以 [`../SKILL.md`](../SKILL.md) 与 [`../references/methodology.md`](../references/methodology.md) 为准。

以下图形是分析产物的表达规范示例。实际项目必须根据源码和证据生成，不能照搬示例。

## 1. 分析系统分层

```mermaid
flowchart TD
  A[Source Import] --> B[Immutable Snapshot]
  B --> C[Deterministic Inventory]
  C --> D[Semantic Reconstruction]
  D --> E[Evidence Registry]
  E --> F[Multi-perspective Review]
  F --> G{Runtime Validation Needed?}
  G -->|Yes and approved| H[Isolated Runtime Tests]
  G -->|No / unavailable| I[Record Validation Gap]
  H --> J[Synthesis & Report]
  I --> J
  J --> K{User approves improvement?}
  K -->|Yes| L[Working-copy / Diff / Regression]
  K -->|No| M[Read-only Delivery]
```

## 2. 数据生命周期示意

```mermaid
flowchart LR
  A[User Input] --> B[Parse / Validate]
  B --> C[Intermediate Entity]
  C --> D[Transform / Update]
  D --> E[Final Artifact]
  E --> F[Archive / Retain / Cleanup]
```

## 3. 工具调用时序示意

```mermaid
sequenceDiagram
  participant U as User
  participant A as Agent
  participant S as Skill
  participant T as Tool / MCP
  participant W as Workspace
  U->>A: Task input
  A->>S: Trigger and load instructions
  S->>A: Workflow and constraints
  A->>T: Tool call with arguments
  T-->>A: Result / error
  A->>W: Create or update artifact
  A-->>U: Result with evidence
```

## 4. 分析对象 ER 图示意

```mermaid
erDiagram
  ANALYSIS_PROJECT ||--|| SOURCE_SNAPSHOT : contains
  ANALYSIS_PROJECT ||--o{ ARTIFACT : produces
  ANALYSIS_PROJECT ||--o{ RUN_RECORD : validates
  ARTIFACT ||--o{ EVIDENCE : supported_by
  FINDING }o--o{ EVIDENCE : cites
  WORKFLOW_NODE }o--o{ DATA_OPERATION : performs
  DATA_ENTITY ||--o{ DATA_FIELD : has
  DATA_ENTITY ||--o{ DATA_OPERATION : affected_by
```

## 5. 真实项目图形要求

- 节点 ID 稳定，便于版本差异比较。
- 每条边有关系类型和证据引用。
- 推断关系与运行验证关系必须视觉区分。
- 复杂图允许按模块/流程分层，不要把全部信息挤进一张图。
- 图形源文件与渲染图一起保存，渲染失败时仍保留结构化数据。
