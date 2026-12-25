#!/usr/bin/env python3
"""
Skill Analyzer v4.1 核心确定性引擎（纯 Python 3.10+ 标准库，零第三方依赖）
职责：工作区感知、安全源码导入、三态隔离、哈希验签、分层 Token 与 AST 安全预扫、
      严格 Schema 校验、实测记录落盘、状态机原子持久化、Diff/回归验证、终稿报告汇总与领域索引。
"""

import ast
import difflib
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import urllib.parse
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Optional, Set, Tuple

SKILL_ROOT = Path(__file__).resolve().parent.parent
SCHEMAS_DIR = SKILL_ROOT / "schemas"
PROFILES_DIR = SKILL_ROOT / "profiles"
TEMPLATES_DIR = SKILL_ROOT / "templates"
SCHEMA_VERSION = "4.1"

# v4.1 线性序贯产物映射：key -> (文件名, Schema文件名)
ARTIFACT_MAP: Dict[str, Tuple[str, Optional[str]]] = {
    "inventory": ("00_inventory.json", None),
    "static": ("01_static.json", None),
    "evidence": ("02_evidence.json", "evidence.schema.json"),
    "mechanism": ("03_mechanism.json", "mechanism.schema.json"),
    "system_model": ("04_system_model.json", "system_model.schema.json"),
    "review": ("05_review.json", "review.schema.json"),
    "evaluation": ("06_evaluation.json", "evaluation.schema.json"),
    "verify": ("07_verify.json", None),
}

# 分析阶段依赖：提交某产物前，前置阶段必须 completed（approve 检查人工门禁）
DEPENDENCIES: Dict[str, List[str]] = {
    "evidence": ["static"],
    "mechanism": ["static", "evidence"],
    "system_model": ["mechanism"],
    "review": ["mechanism", "evidence"],
    "evaluation": ["mechanism", "evidence"],
    "verify": ["approve"],
}

# 分析深度的交付承诺：缺失阶段必须 completed 或带原因 skipped，否则 report 拒绝生成
REQUIRED_BY_LEVEL: Dict[str, List[str]] = {
    "quick": ["evidence", "mechanism", "review"],
    "standard": ["evidence", "mechanism", "system_model", "review", "evaluation"],
    "deep": ["evidence", "mechanism", "system_model", "review", "evaluation"],
}

STATUS_DONE = {"completed", "skipped"}

# 本地导入时排除的依赖/版本库/缓存目录
INGEST_IGNORE = shutil.ignore_patterns(
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".venv", "venv", "env", ".tox",
    ".DS_Store", "Thumbs.db",
)

# ZIP 导入资源上限（防解压炸弹）
MAX_ZIP_FILES = 5000
MAX_ZIP_MEMBER_BYTES = 50 * 1024 * 1024
MAX_ZIP_TOTAL_BYTES = 500 * 1024 * 1024

TEXT_EXTS = {
    ".md", ".txt", ".json", ".yaml", ".yml", ".toml",
    ".py", ".sh", ".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".jsx", ".tsx",
    ".vue", ".svelte", ".html", ".htm", ".css", ".scss",
}
SCRIPT_EXTS = {".py", ".sh", ".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".bat", ".ps1"}

# 静态安全正则（覆盖 Markdown / Shell / JS / Secrets / Prompt Injection）
SECURITY_PATTERNS = [
    ("dangerous_shell_rm", "high", r"\brm\s+-[rf]{1,2}\b", "检测到递归强制删除命令 (rm -rf)"),
    ("pipe_to_shell", "high", r"(curl|wget)\s+[^\n|]+\|\s*(ba)?sh\b", "检测到远程下载并直接管道执行脚本"),
    ("dynamic_exec", "medium", r"(?<![.\w])(eval|exec)\s*\(", "检测到动态代码执行 (eval/exec)"),
    ("node_child_process", "medium", r"\b(execSync|execFile|execFileSync|spawnSync)\s*\(|['\"](?:node:)?child_process['\"]", "检测到 Node.js 子进程模块/命令调用"),
    ("subprocess_shell_true", "medium", r"shell\s*=\s*True", "检测到 subprocess shell=True 注入风险"),
    ("prompt_injection_hint", "high", r"(ignore\s+(all\s+)?previous\s+instructions|忽略(之前|以上)(所有)?指令)", "检测到疑似 Prompt Injection 文本"),
    ("hardcoded_secret", "high", r"(sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{30,}|AKIA[0-9A-Z]{16})", "检测到疑似硬编码 API Key / Token"),
]

# 当 AST 已分析 .py 文件时，跳过纯正则可误报行（真实调用中的危险命令由 AST 参数检查捕获）
AST_COVERED_REGEX_IDS = {"dynamic_exec", "subprocess_shell_true", "dangerous_shell_rm", "pipe_to_shell"}

NEGATIVE_BOUNDARY_CUES = (
    "不用于", "不要", "禁止", "不适用", "排除", "不处理", "不负责",
    "not for", "do not use", "never use", "excluding", "out of scope",
)


def now_iso() -> str:
    """返回标准 UTC ISO-8601 时间戳"""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path: Path) -> Any:
    """读取 JSON；兼容 Windows PowerShell 生成的 UTF-8 BOM"""
    return json.loads(path.read_text(encoding="utf-8-sig"))


def enrich_artifact(data: Any, state: Dict[str, Any]) -> Dict[str, Any]:
    """为所有结构化产物补齐规范要求的公共字段，并强制绑定真实 project_id"""
    if not isinstance(data, dict):
        raise ValueError("产物必须是 JSON 对象")
    data["schema_version"] = str(data.get("schema_version") or SCHEMA_VERSION)
    data["project_id"] = state["project_id"]
    data["generated_at"] = now_iso()
    data.setdefault("analysis_scope", state.get("analysis_level", "unknown"))
    return data


def collect_evidence_ids(node: Any, path: str = "$") -> List[tuple]:
    """递归收集产物中所有 evidence_ids 引用，返回 [(json_path, evidence_id)]"""
    refs: List[tuple] = []
    if isinstance(node, dict):
        for key, value in node.items():
            child = f"{path}.{key}"
            if key == "evidence_ids":
                if not isinstance(value, list):
                    refs.append((child, None))
                else:
                    for idx, item in enumerate(value):
                        refs.append((f"{child}[{idx}]", item))
            else:
                refs.extend(collect_evidence_ids(value, child))
    elif isinstance(node, list):
        for idx, item in enumerate(node):
            refs.extend(collect_evidence_ids(item, f"{path}[{idx}]"))
    return refs


def load_evidence_registry(project_dir: Path) -> Optional[Dict[str, Dict[str, Any]]]:
    """读取已提交的证据索引；未提交时返回 None"""
    fname = ARTIFACT_MAP["evidence"][0]
    path = project_dir / "artifacts" / fname
    if not path.exists():
        return None
    entries: Dict[str, Dict[str, Any]] = {}
    for ev in read_json(path).get("evidence", []):
        eid = ev.get("evidence_id")
        if eid in entries:
            raise ValueError(f"证据 ID 重复: {eid}")
        entries[eid] = ev
    return entries


def referenced_evidence_ids(project_dir: Path) -> set:
    """收集所有已提交产物（除 evidence 自身）引用到的证据 ID"""
    used = set()
    for key, (fname, _) in ARTIFACT_MAP.items():
        if key == "evidence":
            continue
        path = project_dir / "artifacts" / fname
        if not path.exists():
            continue
        try:
            used.update(eid for _, eid in collect_evidence_ids(read_json(path)) if isinstance(eid, str))
        except (OSError, json.JSONDecodeError):
            continue
    return used


def validate_evidence_refs(draft: Dict[str, Any], project_dir: Path) -> List[str]:
    """校验产物中的 evidence_ids 全部存在于已提交的证据索引"""
    refs = collect_evidence_ids(draft)
    if not refs:
        return []
    registry = load_evidence_registry(project_dir)
    ev_fname = ARTIFACT_MAP["evidence"][0]
    if registry is None:
        return [f"产物包含 evidence_ids，但尚未提交 evidence 产物（{ev_fname}）"]
    errors: List[str] = []
    for path, eid in refs:
        if not isinstance(eid, str) or not eid.strip():
            errors.append(f"{path}: evidence_id 必须是非空字符串")
        elif eid not in registry:
            errors.append(f"{path}: 证据 ID '{eid}' 不存在于 {ev_fname}")
    return errors


def find_template_placeholders(node: Any, path: str = "$") -> List[str]:
    """递归扫描草稿键与字符串值中残留的模板占位符 REPLACE_ME"""
    hits: List[str] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if isinstance(key, str) and "REPLACE_ME" in key:
                hits.append(f"{path}.{key} (key)")
            hits.extend(find_template_placeholders(value, f"{path}.{key}"))
    elif isinstance(node, list):
        for idx, item in enumerate(node):
            hits.extend(find_template_placeholders(item, f"{path}[{idx}]"))
    elif isinstance(node, str) and "REPLACE_ME" in node:
        hits.append(path)
    return hits


def validate_profile_checks(draft: Dict[str, Any]) -> List[str]:
    """校验 review.profile_checks：禁止重复 check_id，且 pass/partial/fail 必须绑定 evidence_ids"""
    checks = draft.get("profile_checks") or []
    if not checks:
        return []
    errors: List[str] = []
    seen: Set[str] = set()
    for idx, chk in enumerate(checks):
        if not isinstance(chk, dict):
            continue
        cid = str(chk.get("check_id") or "").strip()
        if cid in seen:
            errors.append(f"profile_checks[{idx}]: check_id '{cid}' 重复")
        seen.add(cid)
        status = chk.get("status")
        ev_ids = [e for e in (chk.get("evidence_ids") or []) if isinstance(e, str) and e.strip()]
        if status in {"pass", "partial", "fail"} and not ev_ids:
            errors.append(f"profile_checks[{idx}] ('{cid}'): status={status} 必须绑定至少一条 evidence_ids")
    return errors


def _case_runtime_errors(cases: List[Dict[str, Any]], project_dir: Path, label: str) -> List[str]:
    registry = load_evidence_registry(project_dir) or {}
    errors: List[str] = []
    for idx, case in enumerate(cases):
        ids = case.get("evidence_ids", [])
        kinds = {registry.get(eid, {}).get("kind") for eid in ids}
        if "runtime" not in kinds:
            errors.append(f"{label}[{idx}]: 缺少 kind=runtime 的证据，不能声称真实执行")
    return errors


def validate_execution_claims(draft: Dict[str, Any], project_dir: Path, artifact: str) -> List[str]:
    """运行时/实测声明与证据类型强绑定，防止把模拟执行标成真实运行"""
    errors: List[str] = []
    if artifact == "evaluation":
        benchmarks = draft.get("task_benchmarks", {})
        if benchmarks.get("evaluation_mode") in {"executed", "partial_executed"}:
            errors.extend(_case_runtime_errors(benchmarks.get("cases", []), project_dir, "task_benchmarks.cases"))

        runtime = draft.get("runtime_validation", {})
        if runtime.get("verification_status") == "runtime_verified":
            if not str(runtime.get("environment") or "").strip():
                errors.append("runtime_verified 必须填写 environment")
            cases = runtime.get("cases", [])
            if not cases:
                errors.append("runtime_verified 至少需要 1 条运行用例")
            errors.extend(_case_runtime_errors(cases, project_dir, "runtime_validation.cases"))
    return errors


_USER_GUIDE_JARGON_PATTERNS: List[Tuple[str, str]] = [
    (r"\bAST\b", "AST"),
    (r"\bCRUD\b", "CRUD"),
    (r"\bJSON\s+Schema\b", "JSON Schema"),
    (r"\bFrontmatter\b", "Frontmatter"),
    (r"\bTokens?\b", "Token"),
    (r"(?:正则表达式|\bregex\b)", "regex/正则表达式"),
    (r"\b[A-Za-z0-9_.-]+\.(?:md|py|js|mjs|cjs|ts|tsx|jsx|sh|json|ya?ml):\d+\b", "源码文件行号引用"),
]


def _collect_strings(node: Any) -> List[str]:
    texts: List[str] = []
    if isinstance(node, str):
        texts.append(node)
    elif isinstance(node, dict):
        for v in node.values():
            texts.extend(_collect_strings(v))
    elif isinstance(node, list):
        for item in node:
            texts.extend(_collect_strings(item))
    return texts


def validate_mechanism_v41(draft: Dict[str, Any]) -> Tuple[List[str], List[str]]:
    """校验 v4.1 机制产物的必填完整性与 user_guide 去术语化规范。

    对 schema_version=4.1 严格要求 profile_id / goal.solution_approach / user_guide / adoption_verdict；
    对历史 4.0 草稿仅发出警告以保持向后兼容。
    """
    errors: List[str] = []
    warnings: List[str] = []
    is_v41 = str(draft.get("schema_version") or "").startswith("4.1")
    target = errors if is_v41 else warnings
    prefix = "v4.1 必填项缺失" if is_v41 else "建议补齐 v4.1 字段"

    if not str(draft.get("profile_id") or "").strip():
        target.append(f"{prefix}: profile_id")
    goal = draft.get("goal") if isinstance(draft.get("goal"), dict) else {}
    if not str(goal.get("solution_approach") or "").strip():
        target.append(f"{prefix}: goal.solution_approach")
    ug = draft.get("user_guide")
    if not isinstance(ug, dict):
        target.append(f"{prefix}: user_guide")
    else:
        joined = "\n".join(_collect_strings(ug))
        hits: List[str] = []
        for pattern, label in _USER_GUIDE_JARGON_PATTERNS:
            if re.search(pattern, joined, flags=re.IGNORECASE):
                hits.append(label)
        if hits:
            warnings.append(f"user_guide 检测到疑似技术术语或行号引用（建议改为日常语言）: {', '.join(hits)}")
    if not isinstance(draft.get("adoption_verdict"), dict):
        target.append(f"{prefix}: adoption_verdict")

    return errors, warnings


def validate_run_records(draft: Dict[str, Any], project_dir: Path) -> List[str]:
    """校验 evaluation 中引用的 run_record 是否安全且真实存在于项目 runs/ 目录内。"""
    errors: List[str] = []
    runs_dir = (project_dir / "runs").resolve()

    def _check(rec: Any, label: str) -> None:
        if rec is None or rec == "":
            return
        if not isinstance(rec, str):
            errors.append(f"{label}: run_record 必须是字符串路径")
            return
        if "\\" in rec or rec.startswith("/") or ".." in PurePosixPath(rec).parts:
            errors.append(f"{label}: run_record '{rec}' 包含非法路径（必须为 runs/ 下的相对路径）")
            return
        if not rec.startswith("runs/"):
            errors.append(f"{label}: run_record '{rec}' 必须位于 runs/ 目录下")
            return
        target = (project_dir / rec).resolve()
        if target == runs_dir or not target.is_relative_to(runs_dir):
            errors.append(f"{label}: run_record '{rec}' 越界或指向非法符号链接")
            return
        if not target.is_file():
            errors.append(f"{label}: run_record 文件不存在 '{rec}'（建议先用 cli.py record-run 落盘）")

    bench_cases = (draft.get("task_benchmarks") or {}).get("cases", [])
    for idx, case in enumerate(bench_cases):
        if isinstance(case, dict):
            _check(case.get("run_record"), f"task_benchmarks.cases[{idx}].run_record")
    rt_cases = (draft.get("runtime_validation") or {}).get("cases", [])
    for idx, case in enumerate(rt_cases):
        if isinstance(case, dict):
            _check(case.get("run_record"), f"runtime_validation.cases[{idx}].run_record")
    return errors


_ALLOWED_RUN_EXTS = {".md", ".txt", ".json", ".jsonl", ".log"}


def record_runtime_run(
    project_dir: Path,
    state: Dict[str, Any],
    name: str,
    content: bytes,
    ext: str = ".md",
    summary: str = "",
    command: str = "",
    evidence_id: Optional[str] = None,
    confidence: str = "high",
) -> Dict[str, Any]:
    """将实测输出安全落盘至 runs/ 并追加登记一条 kind=runtime 证据（只追加不改旧记录）。"""
    safe_slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", (name or "run").strip()).strip("-").lower() or "run"
    norm_ext = ext.lower() if ext.startswith(".") else f".{ext.lower()}"
    if norm_ext not in _ALLOWED_RUN_EXTS:
        raise ValueError(f"不支持的运行记录扩展名 '{norm_ext}'，可选：{sorted(_ALLOWED_RUN_EXTS)}")

    runs_dir = project_dir / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    fname = f"{ts}_{safe_slug}{norm_ext}"
    counter = 2
    while (runs_dir / fname).exists():
        fname = f"{ts}_{safe_slug}_{counter}{norm_ext}"
        counter += 1
    out_path = runs_dir / fname
    out_path.write_bytes(content)
    rel_path = f"runs/{fname}"
    sha256 = hashlib.sha256(content).hexdigest()

    ev_file = project_dir / "artifacts" / ARTIFACT_MAP["evidence"][0]
    if ev_file.exists():
        ev_doc = read_json(ev_file)
    else:
        ev_doc = {
            "schema_version": SCHEMA_VERSION,
            "project_id": state["project_id"],
            "generated_at": now_iso(),
            "analysis_scope": state.get("analysis_level", "unknown"),
            "evidence": [],
        }

    existing_ids = {e.get("evidence_id") for e in ev_doc.get("evidence", [])}
    if evidence_id:
        eid = evidence_id.strip()
        if not eid:
            raise ValueError("evidence_id 不能为空")
        if eid in existing_ids:
            raise ValueError(f"evidence_id '{eid}' 已存在（已提交证据不可覆盖）")
    else:
        seq = 1
        while f"EV-R{seq}" in existing_ids:
            seq += 1
        eid = f"EV-R{seq}"

    excerpt_parts = []
    if summary.strip():
        excerpt_parts.append(summary.strip())
    if command.strip():
        excerpt_parts.append(f"命令：{command.strip()}")
    if not excerpt_parts:
        preview = content.decode("utf-8", errors="replace").strip().replace("\n", " ")[:160]
        excerpt_parts.append(preview or f"已保存实测记录 {rel_path}")
    excerpt_parts.append(f"sha256={sha256[:12]}")

    entry = {
        "evidence_id": eid,
        "kind": "runtime",
        "locator": rel_path,
        "excerpt_or_observation": " | ".join(excerpt_parts),
        "collected_at": now_iso(),
        "confidence": confidence,
    }
    ev_doc["evidence"].append(entry)
    ev_doc["generated_at"] = now_iso()
    schema = read_json(SCHEMAS_DIR / ARTIFACT_MAP["evidence"][1])
    schema_errors = validate_json_schema(ev_doc, schema)
    if schema_errors:
        out_path.unlink(missing_ok=True)
        raise ValueError(f"证据 Schema 校验失败: {schema_errors}")

    atomic_write_json(ev_file, ev_doc)
    # 注意：不要仅因追加了 runtime 证据就把 stages.evidence 提前标为 completed，
    # 避免跳过源码静态证据（kind=source）的正式 commit。

    append_event(project_dir, "run_recorded", "cli", {
        "run_record": rel_path,
        "evidence_id": eid,
        "sha256": sha256,
        "size_bytes": len(content),
    })
    return {
        "run_record": rel_path,
        "evidence_id": eid,
        "sha256": sha256,
        "size_bytes": len(content),
        "file_path": str(out_path),
    }


def _non_python_scripts(static_data: Optional[Dict[str, Any]]) -> List[str]:
    if not static_data:
        return []
    scripts = static_data.get("scripts_found") or []
    return [p for p in scripts if Path(p).suffix.lower() != ".py"]


def check_prerequisites(state: Dict[str, Any], artifact: str) -> List[str]:
    """检查阶段依赖，禁止跳步提交"""
    errors: List[str] = []
    for dep in DEPENDENCIES.get(artifact, []):
        if dep == "approve":
            if not state.get("human_gates", {}).get("improvement_approved"):
                errors.append("需要先通过人工门禁 approve")
            continue
        status = state.get("stages", {}).get(dep, {}).get("status")
        if status != "completed":
            errors.append(f"前置阶段 '{dep}' 未完成（当前: {status or 'missing'}）")
    return errors


def required_stages(level: str) -> List[str]:
    return list(REQUIRED_BY_LEVEL.get(level, REQUIRED_BY_LEVEL["standard"]))


def missing_required_stages(state: Dict[str, Any]) -> List[str]:
    """返回未 completed 且未带原因 skipped 的必需阶段"""
    missing: List[str] = []
    for stage in required_stages(state.get("analysis_level", "standard")):
        info = state.get("stages", {}).get(stage, {})
        status = info.get("status")
        if status == "completed":
            continue
        if status == "skipped" and str(info.get("reason") or "").strip():
            continue
        missing.append(stage)
    return missing


def _dependency_satisfied(dep: str, state: Dict[str, Any]) -> bool:
    if dep == "approve":
        return bool(state.get("human_gates", {}).get("improvement_approved"))
    return state.get("stages", {}).get(dep, {}).get("status") == "completed"


def next_actionable_stage(state: Dict[str, Any]) -> str:
    """按依赖顺序给出下一个可执行的必需阶段；全部完成时返回 report"""
    for stage in required_stages(state.get("analysis_level", "standard")):
        info = state.get("stages", {}).get(stage, {})
        if info.get("status") in STATUS_DONE:
            continue
        if all(_dependency_satisfied(dep, state) for dep in DEPENDENCIES.get(stage, [])):
            return stage
    missing = missing_required_stages(state)
    return f"blocked:{missing[0]}" if missing else "report"


def find_skill_root(snapshot_dir: Path) -> Path:
    """定位 SKILL.md 所在根目录；兼容 ZIP 包带一层顶层目录的情况"""
    if (snapshot_dir / "SKILL.md").is_file():
        return snapshot_dir
    direct_dirs = [p for p in snapshot_dir.iterdir() if p.is_dir() and not p.is_symlink()]
    if len(direct_dirs) == 1 and (direct_dirs[0] / "SKILL.md").is_file():
        return direct_dirs[0]
    for candidate in sorted(snapshot_dir.rglob("SKILL.md")):
        if candidate.is_file():
            return candidate.parent
    return snapshot_dir


def parse_frontmatter(text: str) -> Dict[str, str]:
    """最小 frontmatter 解析：支持 UTF-8 BOM、单行 key: value 与 |/> 块标量，不假装完整 YAML"""
    text = text.lstrip("\ufeff")
    if not text.startswith("---"):
        return {}
    parts = text.split("---", 2)
    if len(parts) < 3:
        return {}
    data: Dict[str, str] = {}
    key: Optional[str] = None
    block: List[str] = []
    for raw in parts[1].splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        if key and block and (line.startswith(" ") or line.startswith("\t")):
            block.append(line.strip())
            continue
        if key and block:
            data[key] = "\n".join(block).strip()
            key, block = None, []
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        k, v = k.strip(), v.strip()
        if v in ("|", ">"):
            key = k
            block = []
        else:
            data[k] = v.strip().strip('"\'')
    if key and block:
        data[key] = "\n".join(block).strip()
    return data


def atomic_write_json(path: Path, data: Any) -> None:
    """原子写入 JSON：先写同目录临时文件，再通过 os.replace 原子替换，防止中断损坏"""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.remove(tmp_name)
        raise


def append_event(project_dir: Path, event_type: str, actor: str, detail: Dict[str, Any]) -> None:
    """追加不可变审计日志至 events.jsonl"""
    event = {"timestamp": now_iso(), "event_type": event_type, "actor": actor, "detail": detail}
    with open(project_dir / "events.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(event, ensure_ascii=False) + "\n")


def resolve_workspace(explicit_path: Optional[str] = None) -> Path:
    """
    工作区自动发现与解析（优先级：显式参数 > 环境变量 > 当前及上级目录已有 > ~/.skill-analyzer-workspace）
    """
    if explicit_path:
        ws = Path(explicit_path).expanduser().resolve()
    elif os.environ.get("SKILL_ANALYZER_WORKSPACE"):
        ws = Path(os.environ["SKILL_ANALYZER_WORKSPACE"]).expanduser().resolve()
    else:
        discovered = None
        cwd = Path.cwd().resolve()
        for candidate_dir in (cwd, *cwd.parents):
            candidate_ws = candidate_dir / ".skill-analyzer-workspace"
            if candidate_ws.is_dir():
                discovered = candidate_ws
                break
        ws = discovered if discovered is not None else (Path.home() / ".skill-analyzer-workspace").resolve()

    (ws / "projects").mkdir(parents=True, exist_ok=True)
    ws_meta = ws / "workspace.json"
    if not ws_meta.exists():
        atomic_write_json(ws_meta, {
            "schema_version": SCHEMA_VERSION,
            "created_at": now_iso(),
            "updated_at": now_iso(),
            "domains": {},
            "projects": {},
        })
    return ws


def compute_dir_hash(directory: Path) -> str:
    """计算目录全量确定性 SHA-256 哈希（含分隔符与 symlink 异常指纹），用于验证不可变快照完整性"""
    hasher = hashlib.sha256()
    for root, dirs, files in os.walk(directory):
        dirs.sort()
        files.sort()
        for dname in list(dirs):
            dpath = Path(root) / dname
            if dpath.is_symlink():
                rel = dpath.relative_to(directory).as_posix()
                hasher.update(f"SLD\0{rel}\0{os.readlink(dpath)}\0".encode("utf-8", errors="surrogateescape"))
        for fname in files:
            fpath = Path(root) / fname
            rel = fpath.relative_to(directory).as_posix()
            if fpath.is_symlink():
                hasher.update(f"SLF\0{rel}\0{os.readlink(fpath)}\0".encode("utf-8", errors="surrogateescape"))
                continue
            size = fpath.stat().st_size
            hasher.update(f"F\0{len(rel)}:{rel}\0{size}\0".encode("utf-8"))
            with open(fpath, "rb") as f:
                while chunk := f.read(65536):
                    hasher.update(chunk)
    return f"sha256:{hasher.hexdigest()}"


def safe_extract_zip(zip_path: Path, dest_dir: Path) -> None:
    """安全解压 ZIP：防护 Zip Slip（含反斜杠）、符号链接与基于实际解压字节流的解压炸弹"""
    dest_resolved = dest_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        members = zf.infolist()
        if len(members) > MAX_ZIP_FILES:
            raise ValueError(f"ZIP 文件数超限: {len(members)} > {MAX_ZIP_FILES}")
        total_bytes = 0
        validated: List[Tuple[zipfile.ZipInfo, Path]] = []
        for member in members:
            raw_name = member.filename
            if "\\" in raw_name or raw_name.startswith("/") or re.match(r"^[a-zA-Z]:", raw_name):
                raise ValueError(f"检测到非法 ZIP 路径字符: {raw_name}")
            if ".." in PurePosixPath(raw_name).parts:
                raise ValueError(f"检测到非法 ZIP 路径穿越: {raw_name}")
            if (member.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError(f"ZIP 包含符号链接，拒绝解压: {raw_name}")
            if member.is_dir():
                continue
            if member.file_size > MAX_ZIP_MEMBER_BYTES:
                raise ValueError(f"ZIP 单文件超过大小限制: {raw_name}")
            target_path = (dest_resolved / raw_name).resolve()
            if not target_path.is_relative_to(dest_resolved) or target_path == dest_resolved:
                raise ValueError(f"检测到非法 ZIP 路径穿越: {raw_name}")
            validated.append((member, target_path))

        for member, target_path in validated:
            target_path.parent.mkdir(parents=True, exist_ok=True)
            member_bytes = 0
            with zf.open(member, "r") as src, open(target_path, "wb") as dst:
                while chunk := src.read(65536):
                    member_bytes += len(chunk)
                    total_bytes += len(chunk)
                    if member_bytes > MAX_ZIP_MEMBER_BYTES:
                        raise ValueError(f"ZIP 单文件实际解压大小超限: {member.filename}")
                    if total_bytes > MAX_ZIP_TOTAL_BYTES:
                        raise ValueError("ZIP 实际解压后总大小超过限制")
                    dst.write(chunk)


def _safe_ignore(directory: str, names: List[str]) -> set:
    """排除 VCS/依赖目录及任意符号链接，防止 copytree 解引用外部文件"""
    ignored = set(INGEST_IGNORE(directory, names))
    base = Path(directory)
    for name in names:
        if (base / name).is_symlink():
            ignored.add(name)
    return ignored


def parse_git_source_url(source: str) -> Tuple[str, Optional[str], Optional[str]]:
    """
    解析 Git / GitHub / GitLab Web URL，返回 (repo_url, branch_or_ref, subpath)。
    支持：
    - https://github.com/owner/repo/tree/<branch>/<subpath>
    - https://github.com/owner/repo/blob/<branch>/<file_in_subpath>
    - https://gitlab.com/owner/repo/-/tree/<branch>/<subpath>
    - 标准仓库地址（https://.../.git、git@...、file://...）
    """
    if not source.startswith(("http://", "https://")):
        return source, None, None

    parsed = urllib.parse.urlparse(source)
    host = (parsed.netloc or "").lower()
    raw_parts = [urllib.parse.unquote(p) for p in parsed.path.strip("/").split("/") if p]

    # GitLab /-/tree/<branch>/<subpath> 或 /-/blob/<branch>/<file>
    if "-" in raw_parts:
        dash_idx = raw_parts.index("-")
        if dash_idx >= 2 and dash_idx + 2 < len(raw_parts) and raw_parts[dash_idx + 1] in {"tree", "blob"}:
            owner_repo = "/".join(raw_parts[:dash_idx]).removesuffix(".git")
            kind = raw_parts[dash_idx + 1]
            ref = raw_parts[dash_idx + 2]
            tail = raw_parts[dash_idx + 3:]
            if kind == "blob" and tail:
                parent = PurePosixPath("/".join(tail)).parent.as_posix()
                subpath = None if parent in {"", "."} else parent
            else:
                subpath = "/".join(tail) or None
            repo_url = f"{parsed.scheme}://{parsed.netloc}/{owner_repo}.git"
            return repo_url, ref, subpath

    # GitHub (含 GHE/GitLab 无 - 分隔符镜像) /owner/repo/(tree|blob)/<branch>/<subpath>
    if (
        len(raw_parts) >= 4
        and raw_parts[2] in {"tree", "blob"}
        and any(key in host for key in ("github", "gitlab", "gitea", "gitee", "git."))
    ):
        owner, repo, kind, ref = raw_parts[0], raw_parts[1].removesuffix(".git"), raw_parts[2], raw_parts[3]
        tail = raw_parts[4:]
        if kind == "blob" and tail:
            parent = PurePosixPath("/".join(tail)).parent.as_posix()
            subpath = None if parent in {"", "."} else parent
        else:
            subpath = "/".join(tail) or None
        repo_url = f"{parsed.scheme}://{parsed.netloc}/{owner}/{repo}.git"
        return repo_url, ref, subpath

    return source, None, None


def derive_source_slug(source: str) -> str:
    """从本地路径、ZIP 文件或 Git/GitHub 子目录 URL 提取稳健的项目短名称"""
    if source.startswith(("http://", "https://", "git@", "file://")):
        repo_url, _, subpath = parse_git_source_url(source)
        if subpath:
            return PurePosixPath(subpath).name or "skill"
        tail = urllib.parse.urlparse(repo_url).path.rstrip("/").split("/")[-1]
        return tail.removesuffix(".git") or "skill"
    p = Path(source.rstrip("/"))
    if p.suffix.lower() == ".zip":
        return p.stem or "skill"
    return p.name or "skill"


def _git_current_ref(repo_dir: Path) -> Optional[str]:
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=repo_dir, check=True, capture_output=True, text=True, timeout=10,
        )
        name = proc.stdout.strip()
        return name if name and name != "HEAD" else None
    except (subprocess.SubprocessError, OSError):
        return None


def _clone_git_repo(repo_url: str, dest_dir: Path, ref: Optional[str]) -> Tuple[bool, Optional[str]]:
    git_env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    base_cmd = [
        "git", "clone", "--depth", "1",
        "-c", "core.hooksPath=/dev/null",
        "-c", "core.symlinks=false",
    ]
    used_fallback = False
    if ref:
        try:
            subprocess.run(
                [*base_cmd, "--branch", ref, "--", repo_url, str(dest_dir)],
                check=True, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=90, env=git_env,
            )
            return False, ref
        except subprocess.CalledProcessError:
            used_fallback = True
            if dest_dir.exists():
                shutil.rmtree(dest_dir, ignore_errors=True)
                dest_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [*base_cmd, "--", repo_url, str(dest_dir)],
        check=True, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=90, env=git_env,
    )
    return used_fallback, _git_current_ref(dest_dir)


def ingest_source(source: str, original_dir: Path, snapshot_dir: Path) -> Dict[str, Any]:
    """安全导入待分析 Skill 源码（本地目录 / ZIP / Git 与 GitHub 子目录 URL），严禁执行任何目标脚本"""
    original_dir.mkdir(parents=True, exist_ok=True)
    meta: Dict[str, Any] = {"source_origin": source, "imported_at": now_iso()}

    if source.startswith(("http://", "https://", "git@", "file://")):
        meta["source_type"] = "git"
        repo_url, ref, subpath = parse_git_source_url(source)
        if repo_url != source:
            meta["source_repo"] = repo_url
        if subpath:
            meta["source_subpath"] = subpath
            with tempfile.TemporaryDirectory() as tmp_clone_dir:
                tmp_clone = Path(tmp_clone_dir)
                used_fallback, actual_ref = _clone_git_repo(repo_url, tmp_clone, ref)
                if actual_ref:
                    meta["source_ref"] = actual_ref
                if used_fallback:
                    meta["source_ref_requested"] = ref
                    meta["source_ref_fallback"] = True
                clone_root = tmp_clone.resolve()
                target = (clone_root / subpath).resolve()
                if target != clone_root and not target.is_relative_to(clone_root):
                    raise ValueError(f"检测到非法的仓库子目录路径: {subpath}")
                if not target.exists() or not target.is_dir():
                    raise FileNotFoundError(f"远程仓库中不存在指定子目录: {subpath}")
                shutil.copytree(
                    target, original_dir, dirs_exist_ok=True, symlinks=False,
                    ignore=_safe_ignore,
                )
        else:
            used_fallback, actual_ref = _clone_git_repo(repo_url, original_dir, ref)
            if actual_ref:
                meta["source_ref"] = actual_ref
            if used_fallback:
                meta["source_ref_requested"] = ref
                meta["source_ref_fallback"] = True
            git_dir = original_dir / ".git"
            if git_dir.exists():
                shutil.rmtree(git_dir)
    else:
        src_path = Path(source).expanduser().resolve()
        if not src_path.exists():
            raise FileNotFoundError(f"源码路径不存在: {src_path}")
        if src_path.is_file() and src_path.suffix.lower() == ".zip":
            meta["source_type"] = "zip"
            safe_extract_zip(src_path, original_dir)
        elif src_path.is_dir():
            meta["source_type"] = "local_dir"
            shutil.copytree(
                src_path, original_dir, dirs_exist_ok=True, symlinks=False,
                ignore=_safe_ignore,
            )
        else:
            raise ValueError(f"不支持的源码格式: {src_path}")

    shutil.copytree(
        original_dir, snapshot_dir, dirs_exist_ok=True, symlinks=False,
        ignore=_safe_ignore,
    )
    meta["snapshot_hash"] = compute_dir_hash(snapshot_dir)
    return meta


UI_ASSET_DIRS = {"assets", "templates", "resources", "viewer", "static", "public", "ui"}
UI_ASSET_EXTS = {".html", ".htm", ".css", ".scss", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff", ".woff2"}


def classify_file_role(rel: str, skill_md_rel: Optional[str] = None, skill_root_rel: str = ".") -> str:
    """为 Skill 文件划分精确语义角色，支撑分层 Token 预算与安全误报降噪"""
    if skill_md_rel and rel == skill_md_rel:
        return "skill_entry"
    parts = [p.lower() for p in rel.split("/")]
    dirs = set(parts[:-1])
    name = parts[-1] if parts else ""
    suffix = Path(name).suffix.lower()

    # 若 SKILL.md 位于子目录（如 skills/hallmark/），仓库外围站点/评测代码归为非运行时宿主文件
    if skill_root_rel and skill_root_rel != ".":
        prefix = f"{skill_root_rel.rstrip('/')}/"
        if not rel.startswith(prefix):
            return "docs" if suffix in {".md", ".txt"} else "other"

    if name == "skill.md" and not skill_md_rel:
        return "skill_entry"
    if (
        dirs & {"test", "tests", "__tests__", "fixtures", "spec"}
        or name.startswith("test_")
        or name.endswith("_test.py")
        or ".test." in name
        or ".spec." in name
    ):
        return "test"
    if dirs & {"docs", "doc", "examples"} or name in {"readme.md", "changelog.md", "license", "license.md", "contributing.md"}:
        return "docs"
    if dirs & {"schemas", "schema"}:
        return "schema"
    if (
        dirs & UI_ASSET_DIRS
        or suffix in UI_ASSET_EXTS
        or (suffix == ".json" and bool(dirs & {"references", "reference", "guides", "scripts", "script", "bin"}))
    ):
        return "asset"
    if dirs & {"references", "reference", "guides"}:
        return "reference"
    if dirs & {"scripts", "script", "bin"} or suffix in SCRIPT_EXTS:
        return "script"
    if suffix == ".md":
        return "docs"
    return "other"


_CJK_CHAR_RE = re.compile(
    r"[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]"
)


def _estimate_tokens(text: str) -> int:
    """按字符脚本密度估算 Token：CJK 约 0.85 tok/字，其他非 ASCII 约 0.5 tok/字，ASCII 约 3.5 字/tok"""
    if not text:
        return 0
    cjk_count = len(_CJK_CHAR_RE.findall(text))
    ascii_count = sum(1 for ch in text if ord(ch) < 128)
    other_unicode = len(text) - cjk_count - ascii_count
    est = cjk_count * 0.85 + other_unicode * 0.5 + ascii_count / 3.5
    return max(1, round(est))


def _compute_token_budget(files_info: List[Dict[str, Any]]) -> Dict[str, int]:
    entry_tokens = sum(f["est_tokens"] for f in files_info if f["role"] == "skill_entry")
    references_tokens = sum(f["est_tokens"] for f in files_info if f["role"] == "reference")
    scripts_tokens = sum(f["est_tokens"] for f in files_info if f["role"] == "script")
    schemas_tokens = sum(f["est_tokens"] for f in files_info if f["role"] == "schema")
    assets_tokens = sum(f["est_tokens"] for f in files_info if f["role"] == "asset")
    non_runtime_tokens = sum(f["est_tokens"] for f in files_info if f["role"] in {"docs", "test", "other"})
    total_tokens = sum(f["est_tokens"] for f in files_info)
    return {
        "entry_tokens": entry_tokens,
        "references_tokens": references_tokens,
        "scripts_tokens": scripts_tokens,
        "schemas_tokens": schemas_tokens,
        "assets_tokens": assets_tokens,
        "runtime_scripts_tokens": scripts_tokens,
        "non_runtime_tokens": non_runtime_tokens,
        "total_tokens": total_tokens,
    }


def _audit_frontmatter(frontmatter: Dict[str, str]) -> Dict[str, Any]:
    name = str(frontmatter.get("name") or "").strip()
    desc = str(frontmatter.get("description") or "").strip()
    desc_lower = desc.lower()
    has_neg = any(cue in desc_lower for cue in NEGATIVE_BOUNDARY_CUES)
    warnings: List[str] = []
    if not frontmatter:
        warnings.append("SKILL.md 缺少 YAML frontmatter")
    if not name:
        warnings.append("frontmatter 缺少 name 字段")
    if not desc:
        warnings.append("frontmatter 缺少 description 字段（影响 Agent 自动触发路由）")
    elif len(desc) < 20:
        warnings.append("frontmatter description 过短（< 20 字符），路由信号不足")
    if desc and not has_neg:
        warnings.append("description 未显式声明负向排除边界（例如“不用于……”），存在误触发风险")
    return {
        "has_frontmatter": bool(frontmatter),
        "has_name": bool(name),
        "has_description": bool(desc),
        "description_length": len(desc),
        "has_negative_boundary": has_neg,
        "warnings": warnings,
    }


def _call_qualname(node: ast.AST) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        prefix = _call_qualname(node.value)
        return f"{prefix}.{node.attr}" if prefix else node.attr
    return ""


def _build_import_aliases(tree: ast.AST) -> Dict[str, str]:
    """提取 import / from ... import 别名映射，防止通过别名绕过 AST 安全规则"""
    aliases: Dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                bound = alias.asname or alias.name.split(".", 1)[0]
                target = alias.name if alias.asname else bound
                aliases[bound] = target
        elif isinstance(node, ast.ImportFrom) and node.module:
            for alias in node.names:
                if alias.name == "*":
                    continue
                bound = alias.asname or alias.name
                aliases[bound] = f"{node.module}.{alias.name}"
    return aliases


def _resolve_call_name(node: ast.AST, aliases: Dict[str, str]) -> str:
    raw = _call_qualname(node)
    if not raw:
        return ""
    if raw in aliases:
        return aliases[raw]
    parts = raw.split(".", 1)
    if parts[0] in aliases:
        return f"{aliases[parts[0]]}.{parts[1]}" if len(parts) > 1 else aliases[parts[0]]
    return raw


def _scan_python_ast(text: str, rel: str, role: str) -> Tuple[List[Dict[str, Any]], bool]:
    """确定性 Python AST 安全扫描：解析导入别名并区分真实代码调用与注释/字符串字面量"""
    try:
        tree = ast.parse(text, filename=rel)
    except SyntaxError:
        return [], False

    aliases = _build_import_aliases(tree)
    lines = text.splitlines()
    alerts: List[Dict[str, Any]] = []

    def add_alert(rule_id: str, severity: str, lineno: int, desc: str) -> None:
        snippet = lines[lineno - 1].strip()[:160] if 1 <= lineno <= len(lines) else ""
        alerts.append({
            "rule_id": rule_id,
            "severity": severity,
            "detection_method": "ast",
            "file": rel,
            "file_role": role,
            "line": lineno,
            "snippet": snippet,
            "description": desc,
        })

    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        qname = _resolve_call_name(node.func, aliases)
        if not qname:
            continue

        def _extract_cmd_text(call_node: ast.Call) -> str:
            parts: List[str] = []
            for arg in call_node.args[:1]:
                for sub in ast.walk(arg):
                    if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                        parts.append(sub.value)
            return " ".join(parts)

        if qname in {"subprocess.run", "subprocess.Popen", "subprocess.call", "subprocess.check_call", "subprocess.check_output"}:
            has_shell_true = any(
                kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True
                for kw in node.keywords
            )
            cmd_text = _extract_cmd_text(node)
            if has_shell_true:
                add_alert("ast_subprocess_shell_true", "high", node.lineno, f"AST 检测到 {qname}(..., shell=True) 命令注入风险")
            elif re.search(r"\brm\s+-[rf]{1,2}\b|(curl|wget)\s+[^\n|]+\|\s*(ba)?sh\b", cmd_text, flags=re.IGNORECASE):
                add_alert("ast_dangerous_command", "high", node.lineno, f"AST 检测到子进程执行高危命令 {qname}")
            else:
                add_alert("ast_subprocess_exec", "low", node.lineno, f"AST 检测到参数化子进程调用 {qname}（未启用 shell=True）")

        elif qname in {"os.system", "os.popen"}:
            add_alert("ast_os_command", "high", node.lineno, f"AST 检测到 Shell 命令执行 {qname}")

        elif qname in {"os.remove", "os.unlink", "shutil.rmtree"}:
            add_alert("ast_destructive_fs", "medium", node.lineno, f"AST 检测到文件删除操作 {qname}")

        elif qname in {"eval", "exec", "compile"}:
            add_alert("ast_dynamic_exec", "high", node.lineno, f"AST 检测到动态代码执行 {qname}()")

        elif qname in {"pickle.loads", "pickle.load", "marshal.loads"}:
            add_alert("ast_unsafe_deserialize", "high", node.lineno, f"AST 检测到不安全反序列化 {qname}")

        elif qname == "yaml.load":
            loader_kw = next((kw.value for kw in node.keywords if kw.arg == "Loader"), None)
            loader_name = _call_qualname(loader_kw) if loader_kw else ""
            if "SafeLoader" not in loader_name:
                add_alert("ast_unsafe_yaml", "high", node.lineno, "AST 检测到未使用 SafeLoader 的 yaml.load 调用")

        elif qname.startswith(("urllib.request.urlopen", "http.client.", "requests.")) or qname == "socket.socket":
            add_alert("ast_network_call", "low", node.lineno, f"AST 检测到网络访问调用 {qname}")

        elif qname == "open":
            mode_val = None
            if len(node.args) >= 2 and isinstance(node.args[1], ast.Constant) and isinstance(node.args[1].value, str):
                mode_val = node.args[1].value
            else:
                for kw in node.keywords:
                    if kw.arg == "mode" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                        mode_val = kw.value.value
            if mode_val and any(ch in mode_val for ch in ("w", "a", "x", "+")):
                add_alert("ast_file_write", "low", node.lineno, f"AST 检测到文件写入调用 open(..., '{mode_val}')")

    return alerts, True


def run_static_scan(snapshot_dir: Path) -> Dict[str, Any]:
    """
    确定性静态解剖：目录树、分层 Token 预算、Frontmatter 审计、Markdown 死链、
    主文件臃肿度预警、以及基于 AST + 正则的危险安全模式预扫。
    """
    files_info: List[Dict[str, Any]] = []
    scripts_found: List[str] = []
    dead_links: List[Dict[str, str]] = []
    security_alerts: List[Dict[str, Any]] = []
    read_errors: List[Dict[str, str]] = []
    frontmatter: Dict[str, str] = {}

    snap_resolved = snapshot_dir.resolve()
    skill_root = find_skill_root(snapshot_dir)
    skill_root_rel = skill_root.relative_to(snapshot_dir).as_posix() or "."
    raw_skill_md = skill_root / "SKILL.md"
    skill_md_path: Optional[Path] = None
    skill_md_rel: Optional[str] = None
    if not raw_skill_md.is_symlink() and raw_skill_md.is_file():
        resolved_md = raw_skill_md.resolve()
        if resolved_md.is_relative_to(snap_resolved):
            skill_md_path = resolved_md
            skill_md_rel = resolved_md.relative_to(snap_resolved).as_posix()

    for root, dirs, files in os.walk(snapshot_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            fpath = Path(root) / fname
            if fpath.is_symlink():
                continue
            rel = fpath.relative_to(snapshot_dir).as_posix()
            role = classify_file_role(rel, skill_md_rel, skill_root_rel)
            size = fpath.stat().st_size
            est_tokens = 0
            suffix = fpath.suffix.lower()

            if suffix in TEXT_EXTS:
                try:
                    text = fpath.read_text(encoding="utf-8-sig", errors="ignore")
                    est_tokens = _estimate_tokens(text)
                    lines = text.splitlines()

                    if fpath.resolve() == skill_md_path:
                        frontmatter = parse_frontmatter(text)

                    if suffix == ".md":
                        for match in re.findall(r"!?\[[^\]]*\]\(([^)]+)\)", text):
                            if match.startswith(("http://", "https://", "#", "mailto:")):
                                continue
                            clean = match.split("#", 1)[0].split("?", 1)[0]
                            if not clean:
                                continue
                            link_target = (fpath.parent / clean).resolve()
                            if not link_target.is_relative_to(snapshot_dir.resolve()) or not link_target.exists():
                                dead_links.append({"file": rel, "broken_link": match})

                    ast_parsed = False
                    if suffix == ".py":
                        ast_alerts, ast_parsed = _scan_python_ast(text, rel, role)
                        security_alerts.extend(ast_alerts)

                    for idx, line in enumerate(lines, start=1):
                        for rule_id, sev, pattern, desc in SECURITY_PATTERNS:
                            if ast_parsed and rule_id in AST_COVERED_REGEX_IDS:
                                continue
                            if re.search(pattern, line, flags=re.IGNORECASE):
                                security_alerts.append({
                                    "rule_id": rule_id,
                                    "severity": sev,
                                    "detection_method": "regex",
                                    "file": rel,
                                    "file_role": role,
                                    "line": idx,
                                    "snippet": line.strip()[:160],
                                    "description": desc,
                                })
                except (OSError, UnicodeError) as exc:
                    read_errors.append({"file": rel, "error": type(exc).__name__})

            if role == "script":
                scripts_found.append(rel)

            files_info.append({
                "path": rel,
                "role": role,
                "size_bytes": size,
                "est_tokens": est_tokens,
            })

    token_budget = _compute_token_budget(files_info)
    fm_audit = _audit_frontmatter(frontmatter)

    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": now_iso(),
        "scanned_at": now_iso(),
        "file_count": len(files_info),
        "token_budget": token_budget,
        "total_est_tokens": token_budget["total_tokens"],
        "skill_md_tokens": token_budget["entry_tokens"],
        "bloat_warning": token_budget["entry_tokens"] > 2500,
        "skill_root": skill_root.relative_to(snapshot_dir).as_posix() or ".",
        "frontmatter": frontmatter,
        "frontmatter_audit": fm_audit,
        "scripts_found": scripts_found,
        "dead_links": dead_links,
        "security_alerts": security_alerts,
        "read_errors": read_errors,
        "files": files_info,
    }


def _resolve_python_reachable(py_path: Path, skill_root: Path, snap_resolved: Path) -> Set[str]:
    """解析可达 Python 脚本中的同包模块导入，避免模块化拆分被误判为孤立脚本"""
    discovered: Set[str] = set()
    try:
        tree = ast.parse(py_path.read_text(encoding="utf-8", errors="replace"), filename=str(py_path))
    except (OSError, SyntaxError):
        return discovered

    base_dirs = [py_path.parent, skill_root, snap_resolved]
    mod_names: List[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod_names.append(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            mod_names.append(node.module)

    for mod in mod_names:
        parts = mod.split(".")
        for base in base_dirs:
            for candidate in (
                base.joinpath(*parts).with_suffix(".py"),
                base.joinpath(*parts, "__init__.py"),
            ):
                resolved = candidate.resolve()
                if resolved.is_relative_to(snap_resolved) and resolved.is_file():
                    discovered.add(resolved.relative_to(snap_resolved).as_posix())
    return discovered


def _resolve_js_reachable(js_path: Path, snap_resolved: Path) -> Set[str]:
    """解析可达 JS/TS/MJS 脚本中的相对 import / require 与同目录模块引用"""
    discovered: Set[str] = set()
    try:
        text = js_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return discovered

    rel_specs = re.findall(r"""(?:from|import|require\s*\(|new\s+URL\s*\()\s*['"](\.[^'"]+)['"]""", text)
    rel_specs.extend(
        f"./{m}"
        for m in re.findall(r"""(?:join|resolve)\s*\([^)\n]*,\s*['"]([A-Za-z0-9_.\-/]+\.(?:js|mjs|cjs|ts|json))['"]""", text)
    )
    for spec in rel_specs:
        clean = spec.split("?", 1)[0].split("#", 1)[0]
        base = (js_path.parent / clean)
        candidates = [base]
        if not base.suffix:
            for ext in (".js", ".mjs", ".cjs", ".ts", ".mts", ".json"):
                candidates.append(base.with_suffix(ext))
                candidates.append(base / f"index{ext}")
        for cand in candidates:
            resolved = cand.resolve()
            if resolved.is_relative_to(snap_resolved) and resolved.is_file():
                discovered.add(resolved.relative_to(snap_resolved).as_posix())
    return discovered


def build_inventory(snapshot_dir: Path) -> Dict[str, Any]:
    """构建确定性文件角色清单、Markdown/文本与模块引用图、孤立文件检测与分层 Token 预算"""
    snap_resolved = snapshot_dir.resolve()
    skill_root = find_skill_root(snapshot_dir)
    skill_root_rel = skill_root.relative_to(snapshot_dir).as_posix() or "."
    raw_skill_md = skill_root / "SKILL.md"
    skill_md_rel: Optional[str] = None
    if not raw_skill_md.is_symlink() and raw_skill_md.is_file():
        resolved_md = raw_skill_md.resolve()
        if resolved_md.is_relative_to(snap_resolved):
            skill_md_rel = resolved_md.relative_to(snap_resolved).as_posix()

    files: List[Dict[str, Any]] = []
    references: List[Dict[str, Any]] = []
    referenced_targets: Set[str] = set()
    if skill_md_rel:
        referenced_targets.add(skill_md_rel)

    for path in sorted(snapshot_dir.rglob("*")):
        if path.is_symlink() or path.is_dir():
            continue
        rel = path.relative_to(snapshot_dir).as_posix()
        role = classify_file_role(rel, skill_md_rel, skill_root_rel)
        suffix = path.suffix.lower()
        item: Dict[str, Any] = {
            "path": rel,
            "role": role,
            "suffix": suffix,
            "size_bytes": path.stat().st_size,
            "est_tokens": 0,
        }
        if suffix in TEXT_EXTS:
            try:
                content = path.read_text(encoding="utf-8", errors="replace")
                item["line_count"] = len(content.splitlines())
                item["char_count"] = len(content)
                item["est_tokens"] = _estimate_tokens(content)

                if suffix == ".md":
                    for target in re.findall(r"!?\[[^\]]*\]\(([^)]+)\)", content):
                        if target.startswith(("http://", "https://", "mailto:", "#")):
                            continue
                        clean = target.split("#", 1)[0].split("?", 1)[0]
                        resolved = (path.parent / clean).resolve() if clean else path.resolve()
                        try:
                            resolved_rel = resolved.relative_to(snap_resolved).as_posix()
                            inside = True
                        except ValueError:
                            resolved_rel = None
                            inside = False
                        exists = bool(inside and resolved.exists())
                        if exists and resolved_rel:
                            referenced_targets.add(resolved_rel)
                        references.append({
                            "source": rel,
                            "target": target,
                            "resolved": resolved_rel,
                            "exists": exists,
                            "external_or_anchor": not inside,
                        })

                    # 识别 SKILL.md 与参考文档中的路径引用、裸文件名及动态模板目录（如 references/themes/<slug>.md）
                    if role in {"skill_entry", "reference"}:
                        for mention in re.findall(r"(?:references|scripts|schemas|assets)/[A-Za-z0-9_.\-/]+", content):
                            candidate = (skill_root / mention).resolve()
                            if candidate.is_relative_to(snap_resolved) and candidate.is_file():
                                referenced_targets.add(candidate.relative_to(snap_resolved).as_posix())
                        for bare in re.findall(r"\b([A-Za-z0-9_.\-]+\.(?:md|py|sh|js|mjs|cjs|ts|json))\b", content):
                            for sub in ("references", "scripts", "schemas", "assets"):
                                candidate = (skill_root / sub / bare).resolve()
                                if candidate.is_relative_to(snap_resolved) and candidate.is_file():
                                    referenced_targets.add(candidate.relative_to(snap_resolved).as_posix())
                        for tmpl_dir, tmpl_ext in re.findall(
                            r"((?:references|scripts)/[A-Za-z0-9_.\-/]+?)/(?:<[^>]+>|\*)\.(md|py|sh|js|mjs|cjs|ts)",
                            content,
                        ):
                            dir_path = (skill_root / tmpl_dir).resolve()
                            if dir_path.is_relative_to(snap_resolved) and dir_path.is_dir():
                                for child in dir_path.glob(f"*.{tmpl_ext}"):
                                    if child.is_file() and not child.is_symlink():
                                        referenced_targets.add(child.relative_to(snap_resolved).as_posix())
            except OSError as exc:
                item["read_error"] = type(exc).__name__
        files.append(item)

    # 沿可达 Python/JS/TS 脚本的模块导入图扩散可达性，消除模块化拆分的孤立误报
    js_exts = (".js", ".mjs", ".cjs", ".ts", ".mts", ".cts")
    queue = [t for t in sorted(referenced_targets) if t.endswith(".py") or t.endswith(js_exts)]
    visited_scripts: Set[str] = set()
    while queue:
        curr_rel = queue.pop(0)
        if curr_rel in visited_scripts:
            continue
        visited_scripts.add(curr_rel)
        curr_path = (snap_resolved / curr_rel).resolve()
        if curr_path.is_relative_to(snap_resolved) and curr_path.is_file():
            deps = (
                _resolve_python_reachable(curr_path, skill_root, snap_resolved)
                if curr_rel.endswith(".py")
                else _resolve_js_reachable(curr_path, snap_resolved)
            )
            for dep_rel in deps:
                if dep_rel not in referenced_targets:
                    referenced_targets.add(dep_rel)
                    if dep_rel.endswith(".py") or dep_rel.endswith(js_exts):
                        queue.append(dep_rel)

    token_budget = _compute_token_budget(files)
    orphan_references = [
        f["path"]
        for f in files
        if f["role"] in {"reference", "script"}
        and f["path"] not in referenced_targets
        and not Path(f["path"]).name.startswith("__")
    ]

    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": now_iso(),
        "file_count": len(files),
        "token_budget": token_budget,
        "files": files,
        "references": references,
        "broken_references": [r for r in references if not r["exists"] and not r["external_or_anchor"]],
        "orphan_references": orphan_references,
    }


def validate_json_schema(data: Any, schema: Dict[str, Any], path: str = "$") -> List[str]:
    """零依赖严格 JSON Schema 校验器（支持 type/required/properties/additionalProperties/items/enum/minItems/minLength/minimum/maximum）"""
    errors: List[str] = []
    expected_type = schema.get("type")
    type_map = {
        "object": dict, "array": list, "string": str,
        "integer": int, "number": (int, float), "boolean": bool,
    }
    if expected_type and expected_type in type_map:
        if expected_type == "integer" and isinstance(data, bool):
            return [f"{path}: 期望 integer，实际为 boolean"]
        if not isinstance(data, type_map[expected_type]):
            return [f"{path}: 期望 {expected_type}，实际为 {type(data).__name__}"]

    if "enum" in schema and data not in schema["enum"]:
        errors.append(f"{path}: 值 '{data}' 不在允许枚举 {schema['enum']} 中")

    if isinstance(data, str) and "minLength" in schema:
        min_len = schema["minLength"]
        if len(data) < min_len or (min_len >= 1 and not data.strip()):
            errors.append(f"{path}: 字符串长度或有效内容不满最小长度 {min_len}")

    if isinstance(data, (int, float)) and not isinstance(data, bool):
        if isinstance(data, float) and (math.isnan(data) or math.isinf(data)):
            errors.append(f"{path}: 不允许非有限数值 ({data})")
        else:
            if "minimum" in schema and data < schema["minimum"]:
                errors.append(f"{path}: 值 {data} 小于最小值 {schema['minimum']}")
            if "maximum" in schema and data > schema["maximum"]:
                errors.append(f"{path}: 值 {data} 大于最大值 {schema['maximum']}")

    if isinstance(data, dict):
        for req in schema.get("required", []):
            if req not in data:
                errors.append(f"{path}: 缺少必填字段 '{req}'")
        props = schema.get("properties", {})
        if schema.get("additionalProperties") is False:
            for k in data:
                if k not in props:
                    errors.append(f"{path}: 不允许未定义字段 '{k}'")
        for k, v in data.items():
            if k in props:
                errors.extend(validate_json_schema(v, props[k], f"{path}.{k}"))

    elif isinstance(data, list):
        if "minItems" in schema and len(data) < schema["minItems"]:
            errors.append(f"{path}: 数组长度 {len(data)} 小于最小要求 {schema['minItems']}")
        if "items" in schema:
            for idx, item in enumerate(data):
                errors.extend(validate_json_schema(item, schema["items"], f"{path}[{idx}]"))

    return errors


def load_profiles() -> Dict[str, Dict[str, Any]]:
    """加载 profiles/*.json 全部类型定义"""
    profiles: Dict[str, Dict[str, Any]] = {}
    if not PROFILES_DIR.exists():
        return profiles
    for path in sorted(PROFILES_DIR.glob("*.json")):
        data = read_json(path)
        pid = data.get("profile_id") or path.stem
        profiles[pid] = data
    return profiles


def suggest_profile(static_data: Dict[str, Any], inventory_data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """根据静态扫描与文件结构确定性推荐主 Profile（仅作初始建议，由人工/模型复核）"""
    files = (inventory_data or {}).get("files") or static_data.get("files") or []
    paths = [str(f.get("path", "")).lower() for f in files]
    scripts = [str(s).lower() for s in static_data.get("scripts_found", [])]
    alerts = static_data.get("security_alerts", [])
    alert_text = " ".join(
        f"{a.get('rule_id', '')} {a.get('description', '')} {a.get('snippet', '')}"
        for a in alerts
    ).lower()

    has_state_cues = any(
        re.search(r"(^|/)(state\.json|workspace\.json|db|database|migrations|snapshots?)(/|$|\.)", p)
        for p in paths
    )
    has_adapter_cues = (
        bool(re.search(r"subprocess|execsync|child_process|git clone|urllib|http|fetch\(|api[_-]?key|mcp|settings\.json", alert_text))
        or any(re.search(r"(client|adapter|api|mcp|browser|puppeteer|hook|install)", p) for p in scripts)
    )
    has_workflow_cues = any(
        re.search(r"(^|/)(schemas?|workflows?|pipeline|cli\.py|orchestrat)", p)
        for p in paths
    )
    has_orchestrator_cues = (
        not scripts
        and not bool(static_data.get("bloat_warning"))
        and bool(re.search(r"router|routing|dispatch|handoff|orchestrat|delegat|路由|分流|委托|能力地图", (
            f"{static_data.get('frontmatter', {}).get('description', '')} {' '.join(paths)}"
        ), flags=re.IGNORECASE))
    )
    has_generator_cues = any(
        re.search(r"(^|/)(assets?|templates?|themes?|photos|gallery|render|lint|preview)", p)
        for p in paths
    ) or bool(static_data.get("bloat_warning"))

    if has_state_cues:
        return {"profile_id": "stateful", "reason": "检测到持久化状态/工作区/快照结构特征"}
    if has_adapter_cues and scripts:
        return {"profile_id": "adapter", "reason": "检测到外部命令、网络请求、MCP 或配置改写脚本特征"}
    if has_orchestrator_cues:
        return {"profile_id": "orchestrator", "reason": "检测到薄入口与任务路由/委托/能力地图特征"}
    if has_workflow_cues:
        return {"profile_id": "workflow", "reason": "检测到多阶段 CLI/Schema/工作流编排结构特征"}
    if has_generator_cues:
        return {"profile_id": "generator", "reason": "检测到模板/静态资产/生成质检或入口规则偏重特征"}
    if not scripts:
        return {"profile_id": "knowledge", "reason": "无执行脚本，主体为说明与参考文档"}
    return {"profile_id": "workflow", "reason": "包含执行脚本与说明文档，默认建议按工作流型审视"}


def compute_adoption_verdict(project_dir: Path) -> Dict[str, Any]:
    """确定性综合 static/mechanism/system_model/review/evaluation 产出一致的采用建议（防未实测误推 adopt）"""
    def _load(key: str) -> Optional[Dict[str, Any]]:
        fname, _ = ARTIFACT_MAP[key]
        p = project_dir / "artifacts" / fname
        return read_json(p) if p.exists() else None

    st = _load("static")
    mc = _load("mechanism")
    sm = _load("system_model")
    rv = _load("review")
    ev = _load("evaluation")

    eval_mode = ((ev or {}).get("task_benchmarks") or {}).get("evaluation_mode")
    value_gain = (ev or {}).get("value_gain")
    testability_tier = ((ev or {}).get("testability") or {}).get("tier")
    has_real_eval = eval_mode in {"executed", "partial_executed"}

    if not rv:
        return {
            "recommendation": "caution",
            "headline": "已完成静态扫描，等待深入审查",
            "reasons": [],
            "reconciled": False,
            "evaluation_mode": eval_mode,
            "value_gain": value_gain,
        }

    tb = (st or {}).get("token_budget", {})
    entry_tokens = tb.get("entry_tokens", (st or {}).get("skill_md_tokens", 0))
    bloat = bool((st or {}).get("bloat_warning") or entry_tokens > 2500)
    issues = rv.get("issues", [])
    blocking_types = {"confirmed_issue", "high_risk"}
    p0_solid = sum(
        1 for i in issues
        if i.get("severity") == "P0" and i.get("conclusion_type", "confirmed_issue") in blocking_types
    )
    p0_unverified = sum(
        1 for i in issues
        if i.get("severity") == "P0" and i.get("conclusion_type", "confirmed_issue") not in blocking_types
    )
    p1_solid = sum(
        1 for i in issues
        if i.get("severity") == "P1" and i.get("conclusion_type", "confirmed_issue") in blocking_types
    )
    quadrant = (mc or {}).get("verdict_quadrant")

    global_paths: List[str] = []
    for it in (sm or {}).get("integrations", []):
        global_paths.extend(it.get("global_config_paths", []) or [])
        for s in it.get("side_effects", []) or []:
            if re.search(r"全局|主目录|~\/|global|settings\.json", str(s), re.I):
                global_paths.append(str(s))

    reasons: List[str] = []
    if p0_solid > 0 or quadrant == "high_risk" or value_gain == "regression":
        if p0_solid > 0:
            reasons.append(f"{p0_solid} 项已确认/高风险阻断问题")
        if value_gain == "regression":
            reasons.append("实测表现不如裸跑（regression）")
        if p1_solid > 0:
            reasons.append(f"{p1_solid} 项用前留意项")
        if bloat:
            reasons.append(f"入口偏重（{entry_tokens:,}t）")
        headline = (
            "实测效果不如裸跑，建议暂缓采用或移除"
            if value_gain == "regression" and p0_solid == 0 and quadrant != "high_risk"
            else "存在阻断级风险，建议暂缓采用"
        )
        return {
            "recommendation": "hold",
            "headline": headline,
            "reasons": reasons,
            "reconciled": True,
            "evaluation_mode": eval_mode,
            "value_gain": value_gain,
        }

    if bloat:
        reasons.append(f"入口偏重（{entry_tokens:,}t > 2,500t）")
    if p0_unverified > 0:
        reasons.append(f"{p0_unverified} 项待核实高危假设")
    if p1_solid > 0:
        reasons.append(f"{p1_solid} 项用前留意项")
    if global_paths:
        reasons.append("含全局配置改动能力")
    if not ev:
        reasons.append("尚未完成效果对照实测")
    elif not has_real_eval:
        if testability_tier == "external_gated":
            reasons.append("依赖外部授权，尚未真机验证效果")
        else:
            reasons.append("仅完成静态/模拟推演，未做真实对照")
    elif value_gain == "neutral":
        reasons.append("实测与裸跑差异不明显（neutral）")
    elif value_gain in {"unverified", "pending_external"}:
        reasons.append("实测增效结论待补全")

    if reasons or quadrant in {"over_engineered", "inconclusive"}:
        if bloat and p1_solid > 0:
            headline = "有价值，但入口偏重且有用前留意项"
        elif p0_unverified > 0:
            headline = "存在待核实的高危假设，建议验证后再用"
        elif p1_solid > 0:
            headline = f"有价值，但有 {p1_solid} 项边界问题需用前留意"
        elif value_gain == "neutral":
            headline = "安全但实测与裸跑差异不大，按需保留"
        elif not ev or not has_real_eval:
            headline = (
                "静态健康，但依赖外部授权待手动验货"
                if testability_tier == "external_gated"
                else "静态健康，建议先跑真实对照再决定留用"
            )
        elif bloat:
            headline = "有价值，但常驻上下文开销偏高"
        elif quadrant == "inconclusive":
            headline = "证据尚不充分，建议补齐验证后再采用"
            if "证据尚不充分" not in reasons:
                reasons.append("证据尚不充分（inconclusive）")
        else:
            headline = "有价值，但使用前需留意边界限制"
        return {
            "recommendation": "caution",
            "headline": headline,
            "reasons": reasons,
            "reconciled": True,
            "evaluation_mode": eval_mode,
            "value_gain": value_gain,
        }

    gain_note = "已实测确认提效" if value_gain in {"significant_gain", "modest_gain"} else (
        "已完成半程实测" if eval_mode == "partial_executed" else "已完成实测对照"
    )
    return {
        "recommendation": "adopt",
        "headline": "结构清晰且已实测验证，推荐留用",
        "reasons": [gain_note, f"常驻仅 {entry_tokens:,}t", "无阻断或用前留意风险"],
        "reconciled": True,
        "evaluation_mode": eval_mode,
        "value_gain": value_gain,
    }


def generate_unified_diff(snapshot_dir: Path, working_dir: Path) -> Dict[str, Any]:
    """对比 snapshot 与 working-copy，生成标准 Unified Diff 与变更文件统计"""
    snap_files = {p.relative_to(snapshot_dir).as_posix() for p in snapshot_dir.rglob("*") if p.is_file()}
    work_files = {p.relative_to(working_dir).as_posix() for p in working_dir.rglob("*") if p.is_file()}
    all_files = sorted(snap_files | work_files)

    patch_chunks = []
    changed_files = []

    for rel in all_files:
        s_path = snapshot_dir / rel
        w_path = working_dir / rel
        s_lines = s_path.read_text(encoding="utf-8", errors="ignore").splitlines(keepends=True) if s_path.exists() else []
        w_lines = w_path.read_text(encoding="utf-8", errors="ignore").splitlines(keepends=True) if w_path.exists() else []

        diff = list(difflib.unified_diff(s_lines, w_lines, fromfile=f"a/{rel}", tofile=f"b/{rel}"))
        if diff:
            changed_files.append(rel)
            patch_chunks.append("".join(diff))

    return {"changed_files": changed_files, "patch_text": "\n".join(patch_chunks)}


def build_final_report(project_dir: Path, state: Dict[str, Any]) -> str:
    """确定性汇总所有已通过校验的 v4.1 JSON，生成 8 章节一致的终稿 Markdown 报告"""
    def load_art(key: str) -> Optional[Dict[str, Any]]:
        fname, _ = ARTIFACT_MAP[key]
        p = project_dir / "artifacts" / fname
        return read_json(p) if p.exists() else None

    inv = load_art("inventory")
    st = load_art("static")
    ev_reg = load_art("evidence")
    mc = load_art("mechanism")
    sm = load_art("system_model")
    rv = load_art("review")
    ev = load_art("evaluation")
    ver = load_art("verify")

    required = required_stages(state.get("analysis_level", "standard"))
    done = [s for s in required if state["stages"].get(s, {}).get("status") == "completed"]
    skipped = [s for s in required if state["stages"].get(s, {}).get("status") == "skipped"]
    missing = missing_required_stages(state)

    lines = [
        f"# Skill 白盒分析报告：{state['skill_name']}",
        "",
        f"- **项目 ID**：`{state['project_id']}`",
        f"- **分析深度**：`{state['analysis_level']}`",
        f"- **快照哈希**：`{state['source_meta']['snapshot_hash']}`",
        f"- **生成时间**：{now_iso()}",
        f"- **必需产物**：{', '.join(f'`{s}`' for s in required)}",
        f"- **覆盖状态**：completed={len(done)} / skipped={len(skipped)} / missing={len(missing)}",
        "",
    ]
    if missing:
        lines.extend([
            f"> ⚠️ **报告不完整**：以下必需阶段未完成或未记录跳过原因：{', '.join(missing)}。",
            "> 未完成部分不代表没有发现问题，不能据此判断 Skill 质量。",
            "",
        ])

    # 0. 一分钟速懂（面向普通使用者，有 user_guide 时自动前置）
    if mc and isinstance(mc.get("user_guide"), dict):
        ug = mc["user_guide"]
        lines.extend([
            "## 一分钟速懂（给普通使用者）",
            f"- **它能帮你做什么**：{ug.get('one_liner', '-')}",
        ])
        if ug.get("inputs"):
            lines.append(f"- **你需要提供**：{'、'.join(ug['inputs'])}")
        if ug.get("outputs"):
            lines.append(f"- **它会给你产出**：{'、'.join(ug['outputs'])}")
        if ug.get("simple_flow"):
            lines.append("- **核心步骤**：")
            for idx, step in enumerate(ug["simple_flow"], 1):
                lines.append(f"  {idx}. **{step.get('title', '-')}**：{step.get('description', '-')}")
        if ug.get("example_prompts"):
            lines.append("- **可以直接这样问它**：")
            for p in ug["example_prompts"]:
                lines.append(f"  - “{p}”")
        if ug.get("safety_note"):
            lines.append(f"- **用前提醒**：{ug['safety_note']}")
        lines.append("")

    # 1. 领域归类、形态定位与触发路由审计
    lines.extend(["## 1. 领域归类、形态定位与触发路由审计"])
    reconciled_verdict = compute_adoption_verdict(project_dir)
    rec_labels = {"adopt": "推荐采用", "caution": "留意采用", "hold": "暂缓采用"}
    if mc:
        goal = mc.get("goal", {})
        trig = mc.get("trigger_audit", {})
        ctx = mc.get("context_design", {})
        active_profile = mc.get("profile_id") or state.get("profile_id")
        profile_txt = f" · Profile `{active_profile}`" if active_profile else ""
        reasons_txt = f"（{'；'.join(reconciled_verdict['reasons'])}）" if reconciled_verdict["reasons"] else ""
        lines.extend([
            f"- **所属领域 / 形态**：`{mc.get('domain', 'unknown')}` / {mc.get('sub_domain') or '-'} · 架构形态 `{mc.get('skill_archetype', 'unknown')}`{profile_txt}",
            f"- **综合采用建议**：`{rec_labels.get(reconciled_verdict['recommendation'], reconciled_verdict['recommendation'])}` — {reconciled_verdict['headline']}{reasons_txt}",
            f"- **价值象限**：`{mc.get('verdict_quadrant', 'unknown')}`",
            f"- **核心本质**：{mc.get('summary', '-')}",
            f"- **解决的问题**：{goal.get('core_problem', '-')}（适用范围：{', '.join(goal.get('in_scope', [])) or '-'}；排除范围：{', '.join(goal.get('out_of_scope', [])) or '-'}）",
        ])
        if goal.get("solution_approach"):
            lines.append(f"- **解题主思路**：{goal['solution_approach']}")
        lines.extend([
            f"- **触发路由清晰度**：`{trig.get('description_clarity', 'unknown')}`",
            f"  - 正向触发：{', '.join(trig.get('positive_triggers', [])) or '无'}",
            f"  - 负向边界：{', '.join(trig.get('negative_boundaries', [])) or '未显式声明'}",
            f"  - 误触发风险：{trig.get('false_trigger_risks', '-')}",
            f"- **上下文设计**：渐进式加载 `{ctx.get('progressive_disclosure', 'unknown')}` — {ctx.get('core_approach', '-')}",
        ])
        for layer_item in ctx.get("loading_layers", []):
            lines.append(
                f"  - 知识层 `[{layer_item.get('layer', '?')} / {layer_item.get('load_timing', '?')}]` "
                f"`{layer_item.get('path_or_pattern', '-')}`：{layer_item.get('role_summary', '-')}（加载时机：{layer_item.get('trigger_condition', '-')}）"
            )
        if mc.get("key_techniques"):
            lines.append("- **核心技巧与经验提炼**：")
            for tech in mc["key_techniques"]:
                ref = f" (`{tech['source_ref']}`)" if tech.get("source_ref") else ""
                lines.append(
                    f"  - **[{tech.get('category', 'craft')}] {tech.get('title', '-')}**{ref}：{tech.get('why_it_works', '-')} —— 实现：{tech.get('implementation', '-')}"
                )
    else:
        lines.append("- *尚未完成机制还原与触发审计（Unverified）*")

    # 2. 静态结构、分层 Token 预算与安全预扫
    lines.extend(["", "## 2. 静态结构、分层 Token 预算与安全预扫"])
    if st:
        tb = st.get("token_budget", {})
        fm_audit = st.get("frontmatter_audit", {})
        alerts = st.get("security_alerts", [])
        ast_count = sum(1 for a in alerts if a.get("detection_method") == "ast")
        regex_count = sum(1 for a in alerts if a.get("detection_method") != "ast")
        orphans = inv.get("orphan_references", []) if inv else []
        lines.extend([
            f"- **文件总数**：{st.get('file_count', 0)} | **SKILL.md 入口 Token**：~{tb.get('entry_tokens', st.get('skill_md_tokens', 0))} {'(⚠️ 入口臃肿 >2500)' if st.get('bloat_warning') else ''}",
            f"- **分层 Token 分布**：入口 `~{tb.get('entry_tokens', 0)}` / 参考手册 `~{tb.get('references_tokens', 0)}` / 执行脚本 `~{tb.get('scripts_tokens', tb.get('runtime_scripts_tokens', 0))}` / Schema `~{tb.get('schemas_tokens', 0)}` / 前端与静态资源 `~{tb.get('assets_tokens', 0)}` / 非运行时文档与测试 `~{tb.get('non_runtime_tokens', 0)}`（全量合计 `~{tb.get('total_tokens', st.get('total_est_tokens', 0))}`）",
            f"- **Frontmatter 审计**：name={'有' if fm_audit.get('has_name') else '缺'} / description={'有' if fm_audit.get('has_description') else '缺'} ({fm_audit.get('description_length', 0)} chars) / 负向边界={'有' if fm_audit.get('has_negative_boundary') else '缺'}",
            f"- **引用完整性**：死链 `{len(st.get('dead_links', []))}` 个 · 未被主文件引用的孤立文件 `{len(orphans)}` 个",
            f"- **安全预扫预警**：共 `{len(alerts)}` 条（AST 语义命中 `{ast_count}` / 正则命中 `{regex_count}`）· 读取失败 `{len(st.get('read_errors', []))}` 个",
        ])
        non_py = _non_python_scripts(st)
        if non_py:
            sample = ", ".join(f"`{p}`" for p in non_py[:6])
            more = f" 等 {len(non_py)} 个" if len(non_py) > 6 else ""
            lines.append(
                f"- **静态扫描局限**：以下非 Python 脚本仅经正则匹配（AST 语义分析仅覆盖 `.py`），可能存在混淆或间接调用漏报：{sample}{more}"
            )
    else:
        lines.append("- *尚未完成静态扫描*")

    # 3. 工作流、状态持久化与工具容错
    lines.extend(["", "## 3. 工作流、状态持久化与工具容错"])
    if mc:
        wf = mc.get("workflow", {})
        sm_state = mc.get("state_model", {})
        lines.extend([
            f"- **状态持久化机制**：`{sm_state.get('persistence_mechanism', '-')}` — {sm_state.get('risk_notes', '-')}",
            f"- **执行流节点 / 边**：{len(wf.get('nodes', []))} 节点 / {len(wf.get('edges', []))} 边 · 工具调用 {len(mc.get('tools', []))} 项",
        ])
        for t in mc.get("tools", []):
            fb = f"有 ({t.get('fallback_detail', '')})" if t.get("has_error_fallback") else "**无兜底风险**"
            lines.append(f"  - 工具 `{t.get('name', 'unknown')}`：{t.get('purpose', '-')} — 异常兜底：{fb}")
    else:
        lines.append("- *尚未完成机制还原（Unverified）*")

    # 4. 系统架构、数据流转与外部集成
    lines.extend(["", "## 4. 系统架构、数据流转与外部集成"])
    if sm:
        lines.extend([
            f"- **模块与依赖**：模块 `{len(sm.get('modules', []))}` 个 / 依赖边 `{len(sm.get('dependencies', []))}` 条",
            f"- **数据实体与操作**：实体 `{len(sm.get('entities', []))}` 个 / 关系 `{len(sm.get('relations', []))}` 条 / CRUD 操作 `{len(sm.get('operations', []))}` 项",
            f"- **外部集成边界**：共 `{len(sm.get('integrations', []))}` 项",
        ])
        for item in sm.get("integrations", []):
            extras: List[str] = []
            if item.get("env_vars"):
                extras.append("环境变量：" + ", ".join(e.get("name", "?") for e in item["env_vars"]))
            if item.get("global_config_paths"):
                extras.append("全局配置：" + ", ".join(item["global_config_paths"]))
            if item.get("network_hosts"):
                extras.append("网络：" + ", ".join(item["network_hosts"]))
            suffix = f" · {' | '.join(extras)}" if extras else ""
            lines.append(f"  - `{item.get('name', 'unknown')}` (`{item.get('type', 'unknown')}`)：{item.get('purpose', '-')} · 入口 `{item.get('entrypoint', '-')}`{suffix}")
    else:
        sm_stage = state["stages"].get("system_model", {})
        if sm_stage.get("status") == "skipped":
            lines.append(f"- *已显式跳过（{sm_stage.get('reason', '未记录原因')}）*")
        else:
            lines.append("- *未提交系统架构与数据流模型（Unverified）*")

    # 5. 五维健康检查与分级问题清单
    lines.extend(["", "## 5. 五维健康检查与分级问题清单"])
    if rv:
        issues = rv.get("issues", [])
        dims = rv.get("dimension_scores", [])
        dim_labels = {
            "trigger_routing": "触发准不准",
            "context_budget": "省不省上下文",
            "control_flow": "执行稳不稳",
            "security_boundary": "边界安不安全",
            "maintainability": "维护省不省心",
        }
        status_labels = {
            "pass": "稳妥",
            "partial": "需留意",
            "fail": "存在风险",
            "unverified": "未验证（不计入扣分）",
            "not_applicable": "不适用（不计入扣分）",
        }
        sev_labels = {
            "P0": "阻断采用",
            "P1": "用前留意",
            "P2": "维护优化",
            "P3": "低噪提示",
        }
        conc_labels = {
            "confirmed_issue": "已确认",
            "high_risk": "高风险未复现",
            "hypothesis": "待验证假设",
            "suggestion": "优化建议",
        }
        evaluated = [d for d in dims if d.get("status") in {"pass", "partial", "fail"}]
        not_evaluated = [
            dim_labels.get(d.get("dimension", ""), d.get("dimension", "unknown"))
            for d in dims
            if d.get("status") in {"unverified", "not_applicable"}
        ]
        counts = {sev: sum(1 for i in issues if i.get("severity") == sev) for sev in ("P0", "P1", "P2", "P3")}
        lines.append(
            f"- **问题统计**：阻断采用(P0)={counts['P0']}, 用前留意(P1)={counts['P1']}, "
            f"维护优化(P2)={counts['P2']}, 低噪提示(P3)={counts['P3']}"
        )
        lines.append("- **定位说明**：以下为静态工程健康检查，不等同于真实运行效果（请结合第 6 节判断）；已将五维裸总分停用，避免等权误导。")
        lines.append(f"- **审查覆盖**：已评估维度 {len(evaluated)}/{len(dims)}；未验证/不适用：{', '.join(not_evaluated) if not_evaluated else '无'}")
        for d in dims:
            dk = d.get("dimension", "")
            st_lbl = status_labels.get(d.get("status", ""), d.get("status", ""))
            lines.append(f"  - **{dim_labels.get(dk, dk)}**（`{dk}`）：{st_lbl} — {d.get('rationale', '-')}")
        if rv.get("profile_checks"):
            lines.append("- **Profile 专项检查**：")
            for chk in rv["profile_checks"]:
                ev_txt = f" ({', '.join(f'`{e}`' for e in chk['evidence_ids'])})" if chk.get("evidence_ids") else ""
                lines.append(f"  - `{chk.get('check_id', '?')}`：{status_labels.get(chk.get('status', 'unverified'), chk.get('status', 'unverified'))} — {chk.get('rationale', '-')}{ev_txt}")
        if not issues:
            lines.append("- **未提交问题不等于无问题**：请结合审查覆盖、未审查文件和 limitations 判断；不得把零阻断读成“完全通过”。")
        for i in issues:
            sv = i.get("severity", "P3")
            ct = i.get("conclusion_type", "confirmed_issue")
            lines.append(
                f"- **[{sev_labels.get(sv, sv)} · {conc_labels.get(ct, ct)} · {sv}] "
                f"{i.get('title', '')}** (`{i.get('file_path', '?')}:{i.get('line_start', '?')}`)"
            )
            lines.append(f"  - 证据：{i.get('evidence', '-')}")
            if i.get("evidence_ids"):
                lines.append(f"  - 证据 ID：{', '.join(f'`{e}`' for e in i['evidence_ids'])}")
            lines.append(f"  - 建议：{i.get('recommendation', '-')}")
        coverage = rv.get("coverage", {})
        if coverage:
            lines.append(f"- **审查范围**：已审查 {len(coverage.get('files_reviewed', []))} 个文件；限制：{coverage.get('limitations', '-')}")
            if coverage.get("not_reviewed"):
                lines.append(f"- **未审查**：{', '.join(coverage['not_reviewed'])}")
    else:
        lines.append("- *尚未完成五维健康检查（Unverified）*")

    # 6. 触发测试、实证基准与运行时验证
    lines.extend(["", "## 6. 触发测试、实证基准与运行时验证"])
    if ev:
        bench = ev.get("task_benchmarks", {})
        rt = ev.get("runtime_validation", {})
        mode = bench.get("evaluation_mode", "simulated")
        mode_labels = {
            "executed": "真实执行（端到端实测）",
            "partial_executed": "半程实测（前置提示词与方案层已真实执行，外部平台调用已预留）",
            "simulated": "模拟/设计对比（非真实运行）",
        }
        mode_label = mode_labels.get(mode, mode)
        tier_labels = {
            "self_contained": "可直测（不依赖外部授权）",
            "partial_prompt_only": "半程可测（可测前置提示词，第三方调用预留）",
            "external_gated": "外部受限（依赖授权或第三方平台，未强跑）",
        }
        lines.append(f"- **综合评测结论**：{ev.get('overall_verdict', '-')}")
        gain_labels = {
            "significant_gain": "明显提效（值得留用）",
            "modest_gain": "略有帮助（按需留用）",
            "neutral": "与裸跑差异不大",
            "regression": "不如裸跑（建议移除或重做）",
            "pending_external": "核心流程已跑，外部步骤待验",
            "unverified": "尚未实测判定",
        }
        if ev.get("value_gain"):
            vg = ev["value_gain"]
            lines.append(f"- **实测增效判断**：`{vg}` — {gain_labels.get(vg, vg)}")
        testability = ev.get("testability")
        if isinstance(testability, dict):
            tier = testability.get("tier", "")
            lines.append(f"- **可测性分级**：`{tier}` — {tier_labels.get(tier, tier)}")
            if testability.get("tested_scope"):
                lines.append(f"  - 可测范围：{testability['tested_scope']}")
            for blk in testability.get("external_blockers") or []:
                lines.append(f"  - 外部阻塞：{blk}")
            for chk in testability.get("manual_checklist") or []:
                lines.append(f"  - 人工补测：{chk}")
        lines.append(f"- **触发测试**：共 {len(ev.get('trigger_tests', []))} 条用例")
        for tc in ev.get("trigger_tests", []):
            lines.append(f"  - `{tc.get('case_id')}` (期望触发={tc.get('expected_trigger')}) -> `{tc.get('actual_assessment')}`：{tc.get('prompt', '-')}")
        lines.append(f"- **任务基准对比**：`{mode}` — {mode_label}，共 {len(bench.get('cases', []))} 条用例")
        for c in bench.get("cases", []):
            lines.append(f"  - **[{c.get('case_type', '?')}]** {c.get('prompt', '-')} | Baseline: {c.get('baseline', {}).get('turns', 0)}轮/~{c.get('baseline', {}).get('est_tokens', 0)} tok -> Target: {c.get('target', {}).get('turns', 0)}轮/~{c.get('target', {}).get('est_tokens', 0)} tok")
            lines.append(f"    - 差异：{c.get('delta_analysis', '-')}")
            if c.get("run_record"):
                lines.append(f"    - 实测记录：`{c['run_record']}`")
            if c.get("external_step_note"):
                lines.append(f"    - 外部预留说明：{c['external_step_note']}")
        rt_status = rt.get("verification_status", "not_assessed")
        lines.append(f"- **运行时验证**：状态 `{rt_status}` · 环境 `{rt.get('environment', '-')}` · 实测用例 {len(rt.get('cases', []))} 条")
        for rc in rt.get("cases", []):
            lines.append(f"  - `{rc.get('case_id', '?')}` (`{rc.get('case_type', '?')}`) · 记录 `{rc.get('run_record', '-')}` · 结果：{rc.get('result', '-')}")
    else:
        ev_stage = state["stages"].get("evaluation", {})
        lines.append(f"- *状态：`{ev_stage.get('status', 'pending')}`（{ev_stage.get('reason', '未执行评测，不得宣称已验证实际效果')}）*")

    # 7. 生态冲突与优化回归对比
    lines.extend(["", "## 7. 生态冲突与优化回归对比"])
    if ev and isinstance(ev.get("ecosystem"), dict):
        eco = ev["ecosystem"]
        compared = eco.get("compared_projects") or []
        conflicts = eco.get("conflicts") or []
        if compared or conflicts:
            lines.append(f"- **生态对比范围**：{', '.join(f'`{p}`' for p in compared) if compared else '未指定同域对比项目'}")
            if conflicts:
                for c in conflicts:
                    lines.append(f"  - **[{c.get('conflict_type', '?')}][{c.get('severity', '?')}] vs `{c.get('target_project', '?')}`**：{c.get('description', '-')}（建议：{c.get('resolution', '-')}）")
            else:
                lines.append("- 未发现与已对比项目的触发/作用域/规则冲突。")
        else:
            lines.append("- 单 Skill 闭环分析，未启用同域生态对比。")
    else:
        lines.append("- 单 Skill 闭环分析，未启用同域生态对比。")

    if ver:
        v_scope = ver.get("verification_scope", "static_only")
        v_scope_label = "静态 + 运行时回归" if v_scope == "static_plus_runtime" else "仅静态回归（未关联修改后实测记录）"
        lines.append(
            f"- **优化回归验证**：范围 `{v_scope}`（{v_scope_label}）；变更文件 {len(ver.get('changed_files', []))} 个；"
            f"入口 Token 变化 `{ver.get('entry_tokens_delta', 0):+d}`；"
            f"总 Token 变化 `{ver.get('total_tokens_delta', 0):+d}`；"
            f"死链变化 `{ver.get('dead_links_delta', 0):+d}`；"
            f"安全预警变化 `{ver.get('security_alerts_delta', 0):+d}`。"
        )
        if ver.get("runtime_warning"):
            lines.append(f"  - ⚠️ {ver['runtime_warning']}")

    # 8. 证据登记索引与报告完整性边界
    lines.extend(["", "## 8. 证据登记索引与报告完整性边界"])
    if ev_reg:
        for ev_item in ev_reg.get("evidence", []):
            lines.append(f"- `{ev_item.get('evidence_id')}` [{ev_item.get('kind')}] {ev_item.get('locator')}（{ev_item.get('confidence')}）")
    else:
        lines.append("- 未提交独立证据索引")

    lines.append(f"- **必需阶段**：{', '.join(required)}")
    lines.append(f"- **已完成**：{', '.join(done) if done else '无'}")
    if skipped:
        lines.append("- **已跳过**：" + "; ".join(
            f"{s}（{state['stages'].get(s, {}).get('reason', '未记录原因')}）" for s in skipped
        ))
    lines.append(f"- **未完成**：{', '.join(missing) if missing else '无'}")
    lines.append("- 本报告由 CLI 确定性汇总已提交产物；未完成或未验证部分不代表不存在问题。")
    return "\n".join(lines) + "\n"


def sync_workspace_index(ws: Path, project_id: str, state: Dict[str, Any], project_dir: Path) -> None:
    """同步更新工作区全局索引 workspace.json（含领域分组索引、问题统计与分层指标）"""
    ws_file = ws / "workspace.json"
    ws_data = read_json(ws_file)

    p0_count, p1_count = 0, 0
    review_file = project_dir / "artifacts" / ARTIFACT_MAP["review"][0]
    if review_file.exists():
        issues = read_json(review_file).get("issues", [])
        p0_count = sum(1 for i in issues if i.get("severity") == "P0")
        p1_count = sum(1 for i in issues if i.get("severity") == "P1")

    domain, sub_domain, goal_summary, verdict, archetype, profile_id = (
        "unclassified", "", "", "unverified", "unknown", state.get("profile_id") or ""
    )
    mech_file = project_dir / "artifacts" / ARTIFACT_MAP["mechanism"][0]
    if mech_file.exists():
        mech = read_json(mech_file)
        domain = mech.get("domain", "other")
        sub_domain = mech.get("sub_domain", "")
        goal_summary = mech.get("goal", {}).get("core_problem", "")
        verdict = mech.get("verdict_quadrant", "unverified")
        archetype = mech.get("skill_archetype", "unknown")
        profile_id = mech.get("profile_id") or profile_id

    entry_tokens, total_tokens, sec_alerts = 0, 0, 0
    static_file = project_dir / "artifacts" / ARTIFACT_MAP["static"][0]
    if static_file.exists():
        st = read_json(static_file)
        tb = st.get("token_budget", {})
        entry_tokens = tb.get("entry_tokens", st.get("skill_md_tokens", 0))
        total_tokens = tb.get("total_tokens", st.get("total_est_tokens", 0))
        sec_alerts = len(st.get("security_alerts", []))

    testability_tier, evaluation_mode, value_gain = "", "", ""
    eval_file = project_dir / "artifacts" / ARTIFACT_MAP["evaluation"][0]
    if eval_file.exists():
        ev = read_json(eval_file)
        if isinstance(ev.get("testability"), dict):
            testability_tier = str(ev["testability"].get("tier") or "")
        if isinstance(ev.get("task_benchmarks"), dict):
            evaluation_mode = str(ev["task_benchmarks"].get("evaluation_mode") or "")
        if ev.get("value_gain"):
            value_gain = str(ev["value_gain"])

    rec_verdict = compute_adoption_verdict(project_dir)
    ws_data["projects"][project_id] = {
        "project_id": project_id,
        "skill_name": state["skill_name"],
        "domain": domain,
        "sub_domain": sub_domain,
        "skill_archetype": archetype,
        "profile_id": profile_id or None,
        "goal_summary": goal_summary,
        "analysis_level": state["analysis_level"],
        "updated_at": now_iso(),
        "stages": state["stages"],
        "metrics": {
            "entry_tokens": entry_tokens,
            "total_tokens": total_tokens,
            "est_tokens": total_tokens,
            "security_alerts": sec_alerts,
            "p0_issues": p0_count,
            "p1_issues": p1_count,
            "verdict_quadrant": verdict,
            "recommendation": rec_verdict.get("recommendation"),
            "testability_tier": testability_tier or None,
            "evaluation_mode": evaluation_mode or None,
            "value_gain": value_gain or None,
        },
    }

    domains_index: Dict[str, List[str]] = {}
    for pid, pinfo in ws_data["projects"].items():
        d = pinfo.get("domain", "unclassified")
        domains_index.setdefault(d, []).append(pid)

    ws_data["domains"] = domains_index
    ws_data["updated_at"] = now_iso()
    ws_data["schema_version"] = SCHEMA_VERSION
    atomic_write_json(ws_file, ws_data)
