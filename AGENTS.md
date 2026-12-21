# Project Agent Instructions

This repository is the custom **Skill Analyzer Workbench** (React + Vite frontend paired with a Python API bridge).

## Workspace & Data Source
- All Skill analysis artifacts, snapshots, state machines, and reports live in `./.skill-analyzer-workspace/` at the repository root.
- Never write analysis artifacts to `~/.skill-analyzer-workspace/` when working in this repository.
- Never hand-edit `.skill-analyzer-workspace/workspace.json`, `state.json`, or `artifacts/*.json`; always commit structured drafts via `python3 .agents/skills/skill-analyzer/scripts/cli.py commit`.

## Skill Activation Boundary
- **UI / API Engineering**: When developing the React frontend (`src/`) or Python API bridge (`scripts/`), work as a normal web engineering workspace and do **not** load `skill-analyzer`.
- **Skill Analysis**: Activate `.agents/skills/skill-analyzer/SKILL.md` on demand only when the user asks to analyze, audit, compare, verify, or optimize a target Skill.
- **Skill Source**: Maintain `skill-analyzer` source modifications in `skills/skill-analyzer/` (`.agents/skills/skill-analyzer` points to it as the runtime entry).
