# Architecture

v3 的完整产品架构与边界见 [V3_SPECIFICATION.md](V3_SPECIFICATION.md)，分析方法见 [`../references/methodology.md`](../references/methodology.md)。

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
