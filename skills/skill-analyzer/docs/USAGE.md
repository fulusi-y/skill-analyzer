# Usage

Python 3.10+; standard library only.

```bash
python scripts/cli.py init ./path-to-skill --level standard
python scripts/cli.py status <project_id>
python scripts/cli.py inventory <project_id>
python scripts/cli.py classify <project_id> --profile <id> --reason "归类依据"
python scripts/cli.py record-run <project_id> --name case1-target --file _out.md --summary "实测摘要"
python scripts/cli.py verify <project_id> [--run-record runs/xxx.md]
python scripts/cli.py report <project_id>
python scripts/cli.py viewer --workspace <workspace>
```

Viewer 从 `scripts/viewer/` 提供（安装包内），默认在 `http://127.0.0.1:8765/` 启动并自动打开浏览器；`--no-open` 只启动服务。它是只读轻量档案查看器（含 `runs/` 安全读取接口）。如在本仓库使用新版 Workbench 前端展示页，请直接启动前端工作台。默认工作区是 `~/.skill-analyzer-workspace`（若当前或上级目录存在 `.skill-analyzer-workspace` 会优先选用），与 `init` 使用同一个 `--workspace`。

请通过 `cli.py viewer` 访问；直接双击 `index.html` 不会加载 API。

`init` copies source into original/snapshot, excludes VCS/dependency directories and symlinks, and performs static pre-scan (`01_static.json` + `00_inventory.json`). Semantic artifacts are produced by the Agent according to `SKILL.md` and `references/`, then submitted through `commit`.

## Required stages (v4.1 linear `00` – `07`)

| Level | Required artifacts |
|---|---|
| quick | `evidence` (`02`), `mechanism` (`03`), `review` (`05`) |
| standard | quick + `system_model` (`04`, `instructional`/`knowledge` 可显式 skip) + `evaluation` (`06`) |
| deep | standard + `evaluation` 必须完成真实运行或半程实测（仅 `testability.tier=external_gated` 可诚实保持 `simulated`/`not_assessed`） |

`commit` enforces stage dependencies, evidence references, `run_record` safety/existence, and `v4.1` required fields in `03_mechanism.json`. `report` refuses to generate a final report while required stages are missing; record `skip --reason` for stages that cannot be executed, or use `report --draft` for a clearly marked draft.

## Runtime safety

Do not run untrusted scripts during static analysis. For real execution, use a separately provisioned disposable sandbox with no production secrets and explicit opt-in. `runtime_verified`, `executed`, and `partial_executed` require `kind=runtime` evidence (use `cli.py record-run` to store outputs safely under `runs/` and append evidence); pure design walkthroughs must be marked `simulated`.

The CLI does not claim to provide an execution sandbox.
