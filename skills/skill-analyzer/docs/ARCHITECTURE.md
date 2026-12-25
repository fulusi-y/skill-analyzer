# Architecture

> **历史文档说明**：以下内容引用了早期的 `v3` 规范，仅作设计演进归档参考。当前 `v4.1` 线性契约（`00_inventory` – `07_verify`）与运行边界请以 [`../SKILL.md`](../SKILL.md)、[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) 及 [`../references/methodology.md`](../references/methodology.md) 为准。

v3 的历史产品架构与边界见 [V3_SPECIFICATION.md](V3_SPECIFICATION.md)，当前分析方法见 [`../references/methodology.md`](../references/methodology.md)。

## Runtime layers

1. Import and immutable snapshot
2. Deterministic inventory and static checks
3. AI-assisted semantic reconstruction
4. Evidence registry and schema-validated artifacts
5. Review and optional external research
6. Sandboxed runtime validation (opt-in)
7. Synthesis, diagrams and report
8. Human-approved working-copy improvement

Python CLI owns deterministic file operations, hashes, schema checks, stage metadata and report assembly. The Agent owns semantic interpretation, source-grounded reasoning, test design and evidence-backed synthesis. The target Skill source is always untrusted input.
