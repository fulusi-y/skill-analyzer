# Usage

Python 3.10+; standard library only.

```bash
python scripts/cli.py init ./path-to-skill --level standard
python scripts/cli.py status <project_id>
python scripts/cli.py inventory <project_id>
python scripts/cli.py report <project_id>
python scripts/cli.py viewer --workspace <workspace>
```

Viewer 从 `scripts/viewer/` 提供（安装包内），默认在 `http://127.0.0.1:8765/` 启动并自动打开浏览器；`--no-open` 只启动服务。它是只读工作台，包含总览、机制、模型、审查、证据、实测、报告和源码检查抽屉。默认工作区是 `~/.skill-analyzer-workspace`，与 `init` 使用同一个 `--workspace`。

请通过 `cli.py viewer` 访问；直接双击 `index.html` 不会加载 API。

`init` copies source into original/snapshot, excludes VCS/dependency directories, and performs static pre-scan. `inventory` creates deterministic project structure and reference inventory. Semantic artifacts are produced by the Agent according to `SKILL.md` and `references/`, then submitted through `commit`.

## Required stages

| Level | Required artifacts |
|---|---|
| quick | evidence, mechanism, review |
| standard | quick + architecture, data_model, integrations, examples_eval |
| deep | standard + runtime_eval, ecosystem |

`commit` enforces stage dependencies and evidence references. `report` refuses to generate a final report while required stages are missing; record `skip --reason` for stages that cannot be executed, or use `report --draft` for a clearly marked draft.

## Runtime safety

Do not run untrusted scripts during static analysis. For real execution, use a separately provisioned disposable sandbox with no production secrets and explicit opt-in. `runtime_verified` requires `kind=runtime` evidence and a run record; simulation must be marked `simulated`.

The CLI does not claim to provide an execution sandbox.
