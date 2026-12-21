# 阶段 4 指南：系统架构、数据流与外部集成 (`04_system_model.json`)

本阶段整合系统模块依赖、数据生命周期与外部集成边界，面向 `scripted` 与 `workflow_system` 型 Skill；若目标在 `03_mechanism.json` 中判定为纯指令型（`instructional`），可执行 `cli.py skip <project_id> --artifact system_model --reason "..."`，严禁编造虚假实体或服务。

1. **模块与依赖 (`modules` & `dependencies`)**：
   - 按真实目录或脚本职责划分模块，记录各模块职责与相互调用/数据依赖。
2. **数据实体、关系与 CRUD (`entities` / `relations` / `operations`)**：
   - 追踪真实落盘文件、状态对象或内存传递实体（`entities`），列明字段名、类型与必填性。
   - 映射 `workflow_node` 对 `entity` 的 `create / read / update / delete` 操作，并诚实标记 `verification_status`（`static_supported | runtime_verified | not_assessed`）。
3. **外部集成边界 (`integrations`)**：
   - 为每项 CLI、MCP、API、外部模型、本地写入脚本建立档案：`type`、`entrypoint`、`side_effects`、`permissions`、`config_or_secrets`、`error_handling` 及支撑 `evidence_ids`。
   - **v4.1 结构化权限字段（推荐填写）**：
     - `env_vars`：真实读取的环境变量数组（`{ name, required, purpose }`），无则填 `[]`，不要写入 `"无外部密钥"` 等占位文字。
     - `network_hosts`：实际访问的域名/接口主机名（如 `api.together.xyz`）。
     - `global_config_paths`：可能改写的宿主机/全局路径（如 `~/.claude/settings.json`）。
     - `exec_commands`：调用的外部命令/可执行程序（如 `git`、`chrome`）。
     - `fs_write_paths`：实际创建或修改的本地目录/文件模式（如 `.hallmark/shots/*.png`）。
