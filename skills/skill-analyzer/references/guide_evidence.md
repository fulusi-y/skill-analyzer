# 阶段 2 指南：证据登记索引 (`02_evidence.json`)

先提交 `02_evidence.json`，再提交后续所有引用 `evidence_ids` 的产物；CLI 会校验每个引用 ID 均真实存在，悬空引用将被直接拒绝。

1. **证据类型 (`kind`)**：
   - `source`：源码片段或配置文件观察，`locator` 必须精确到相对路径与行号（例如 `SKILL.md:12-24`）。
   - `static`：来自 `00_inventory.json` 或 `01_static.json` 的确定性扫描事实（Token 分层、AST 安全告警、死链等）。
   - `runtime`：真实环境运行生成的命令行输出、测试报告或 `runs/` 轨迹文件。
   - `external`：外部标准或仓外来源（带 URL 与采集时间）。
   - `user_input`：用户明确补充的约束或需求前提。
2. **最小摘录与置信度**：`excerpt_or_observation` 严禁为空白字符；`confidence` 按真实充分程度标记 `high | medium | low`。
3. **不可变审计规则**：已提交的 `evidence_id` 禁止原地修改内容或被直接删除（若已被引用）。发现误读或更新观察时，请保留旧 ID 并追加新的 `evidence_id`。
