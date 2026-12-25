# Skill Analyzer v4.1

面向 AI Agent Skill 的逆向解析、触发路由审计、工程审查、系统建模与实证验证系统。

核心目标：用可验证的源码与运行证据回答三组问题（默认先服务普通使用者）——**它帮我做什么与怎么用、安不安全、值不值得留**。每条重要结论必须关联 `evidence_ids`；没有证据必须标为未知或未测。

## 核心文档

- [执行规范与路由](SKILL.md)：Agent 激活本 Skill 时的核心执行约束与 6 阶段命令流。
- [分析方法论](references/methodology.md)：三层证据视角、架构形态划分、五大 Skill 原生审查维度与 8 章节报告规范。
- [变更记录](CHANGELOG.md)
- [实现状态与边界](docs/IMPLEMENTATION_STATUS.md)

## 快速开始

```bash
python scripts/cli.py init ./my-skill --level standard
python scripts/cli.py status <project_id>
python scripts/cli.py inventory <project_id>
python scripts/cli.py report <project_id>
```

Python 3.10+，核心 CLI 零第三方依赖。语义分析由 Agent 按 `SKILL.md` 与 `references/` 生成结构化草稿，经 `cli.py commit` 校验 Schema、绑定真实 `project_id` 与校验 `evidence_ids` 后原子落盘。

## 阶段与产物契约 (`00` – `07`)

1. `00_inventory.json` (`init` / `inventory` 自动生成)：角色分层（入口 / 参考手册 / 脚本 / 架构 / 文档 / 测试）、Markdown 与文本引用图、孤立文件检测。
2. `01_static.json` (`init` 自动生成)：分层 Token 预算、Frontmatter 触发边界审计、死链检测、Python AST + 正则安全预扫。
3. `02_evidence.json` (`evidence`)：不可篡改的证据登记索引。
4. `03_mechanism.json` (`mechanism`)：领域、架构形态（`instructional | scripted | workflow_system`）、触发审计、上下文设计与工作流/工具容错。
5. `04_system_model.json` (`system_model`)：模块依赖、实体关系、CRUD 操作矩阵与外部集成边界（纯指令型 Skill 可显式 skip）。
6. `05_review.json` (`review`)：五大 Skill 原生维度评分（`trigger_routing` / `context_budget` / `control_flow` / `security_boundary` / `maintainability`）与分级 Issue。
7. `06_evaluation.json` (`evaluation`)：可测性分级（`self_contained | partial_prompt_only | external_gated`）、触发精度测试、Baseline vs Target 基准对比（支持 `simulated | partial_executed | executed` 与完整提示词输出）、运行时验证与生态冲突。
8. `07_verify.json` (`verify`)：`approve` 后针对 `working-copy` 的静态回归对比（入口/总 Token 变化、死链变化、安全预警变化）。

## 质量与安全门禁

- **证据链**：所有后续产物中的 `evidence_ids` 必须已提交于 `02_evidence.json`；已提交证据禁止原地修改。
- **严格校验**：内置 JSON Schema 校验器支持 `type`、`required`、`properties`、`additionalProperties`、`items`、`enum`、`minItems`、`minLength`（拦截空白占位）、`minimum`、`maximum`。
- **防伪造运行结论**：`runtime_verified`、`executed` 与 `partial_executed` 必须绑定 `kind=runtime` 证据与运行环境；依赖第三方授权的步骤可明确预留，严禁伪称已执行。
- **默认静态只读**：严禁在宿主环境直接运行不可信目标脚本；真实运行必须在单独隔离沙箱中开展。
