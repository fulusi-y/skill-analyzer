#!/usr/bin/env python3
"""
Skill Analyzer v4.1 统一命令行入口
涵盖完整生命周期：init / inventory / status / record-run / commit / skip / approve / diff / verify / report / list / profiles / classify / template / viewer
"""

import argparse
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

from core import (
    ARTIFACT_MAP,
    SCHEMAS_DIR,
    SCHEMA_VERSION,
    TEMPLATES_DIR,
    append_event,
    atomic_write_json,
    build_final_report,
    build_inventory,
    check_prerequisites,
    collect_evidence_ids,
    compute_adoption_verdict,
    compute_dir_hash,
    derive_source_slug,
    enrich_artifact,
    find_template_placeholders,
    generate_unified_diff,
    ingest_source,
    load_profiles,
    missing_required_stages,
    next_actionable_stage,
    now_iso,
    read_json,
    record_runtime_run,
    referenced_evidence_ids,
    required_stages,
    resolve_workspace,
    run_static_scan,
    suggest_profile,
    sync_workspace_index,
    validate_evidence_refs,
    validate_execution_claims,
    validate_json_schema,
    validate_mechanism_v41,
    validate_profile_checks,
    validate_run_records,
)
from viewer_server import start_viewer_server

COMMITTABLE_ARTIFACTS = ("evidence", "mechanism", "system_model", "review", "evaluation")
SKIPPABLE_ARTIFACTS = ("evidence", "mechanism", "system_model", "review", "evaluation", "verify")


def _load_project(ws: Path, project_id: str):
    pdir = ws / "projects" / project_id
    state_file = pdir / "state.json"
    if not state_file.exists():
        sys.exit(f"错误：项目不存在 {project_id}")
    return pdir, state_file, read_json(state_file)


def cmd_init(args):
    ws = resolve_workspace(args.workspace)
    raw_name = derive_source_slug(args.source)
    clean_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw_name).strip("-") or "skill"
    base_id = f"{clean_name}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
    project_id = base_id
    suffix = 2
    while (ws / "projects" / project_id).exists():
        project_id = f"{base_id}_{suffix}"
        suffix += 1
    pdir = ws / "projects" / project_id

    meta = ingest_source(args.source, pdir / "source" / "original", pdir / "source" / "snapshot")
    static_data = run_static_scan(pdir / "source" / "snapshot")
    static_data["project_id"] = project_id
    static_data["analysis_scope"] = args.level
    atomic_write_json(pdir / "artifacts" / ARTIFACT_MAP["static"][0], static_data)

    inventory_data = build_inventory(pdir / "source" / "snapshot")
    inventory_data["project_id"] = project_id
    inventory_data["analysis_scope"] = args.level
    atomic_write_json(pdir / "artifacts" / ARTIFACT_MAP["inventory"][0], inventory_data)

    profiles = load_profiles()
    explicit_profile = getattr(args, "profile", None)
    if explicit_profile and explicit_profile not in profiles:
        sys.exit(f"错误：未知 profile '{explicit_profile}'，可选值：{sorted(profiles.keys())}")

    state = {
        "schema_version": SCHEMA_VERSION,
        "project_id": project_id,
        "skill_name": static_data["frontmatter"].get("name", clean_name),
        "analysis_level": args.level,
        "source_meta": meta,
        "stages": {
            "static": {"status": "completed", "updated_at": now_iso()},
            "evidence": {"status": "pending"},
            "mechanism": {"status": "pending"},
            "system_model": {"status": "pending"},
            "review": {"status": "pending"},
            "evaluation": {"status": "pending"},
            "verify": {"status": "pending"},
        },
        "human_gates": {"improvement_approved": False},
    }
    if explicit_profile:
        state["profile_id"] = explicit_profile
        state["profile_reason"] = "init --profile 显式指定"
    atomic_write_json(pdir / "state.json", state)
    append_event(pdir, "project_initialized", "cli", {"source": args.source, "level": args.level})
    if explicit_profile:
        append_event(pdir, "profile_classified", "cli", {"profile_id": explicit_profile, "reason": "init --profile 显式指定"})
    sync_workspace_index(ws, project_id, state, pdir)

    tb = static_data.get("token_budget", {})
    print(json.dumps({
        "status": "ok",
        "project_id": project_id,
        "workspace": str(ws),
        "required_stages": required_stages(args.level),
        "suggested_profile": suggest_profile(static_data, inventory_data),
        "static_summary": {
            "files": static_data["file_count"],
            "skill_root": static_data.get("skill_root", "."),
            "entry_tokens": tb.get("entry_tokens", 0),
            "references_tokens": tb.get("references_tokens", 0),
            "total_tokens": tb.get("total_tokens", 0),
            "bloat_warning": static_data["bloat_warning"],
            "dead_links": len(static_data["dead_links"]),
            "orphan_references": len(inventory_data.get("orphan_references", [])),
            "security_alerts": len(static_data["security_alerts"]),
            "read_errors": len(static_data.get("read_errors", [])),
        },
    }, ensure_ascii=False, indent=2))


def cmd_inventory(args):
    ws = resolve_workspace(args.workspace)
    pdir, _, state = _load_project(ws, args.project_id)
    result = build_inventory(pdir / "source" / "snapshot")
    result["project_id"] = state["project_id"]
    result["analysis_scope"] = state["analysis_level"]
    atomic_write_json(pdir / "artifacts" / ARTIFACT_MAP["inventory"][0], result)
    print(json.dumps({
        "status": "ok",
        "file_count": result["file_count"],
        "broken_references": len(result["broken_references"]),
        "orphan_references": len(result["orphan_references"]),
    }, ensure_ascii=False, indent=2))


def cmd_status(args):
    """查看项目状态、校验快照完整性并给出断点恢复建议"""
    ws = resolve_workspace(args.workspace)
    pdir, _, state = _load_project(ws, args.project_id)
    current_hash = compute_dir_hash(pdir / "source" / "snapshot")
    snapshot_intact = (current_hash == state["source_meta"]["snapshot_hash"])
    missing = missing_required_stages(state)
    static_file = pdir / "artifacts" / ARTIFACT_MAP["static"][0]
    inv_file = pdir / "artifacts" / ARTIFACT_MAP["inventory"][0]
    suggested = suggest_profile(
        read_json(static_file) if static_file.exists() else {},
        read_json(inv_file) if inv_file.exists() else None,
    )
    print(json.dumps({
        "project_id": state["project_id"],
        "skill_name": state["skill_name"],
        "analysis_level": state["analysis_level"],
        "snapshot_intact": snapshot_intact,
        "required_stages": required_stages(state["analysis_level"]),
        "missing_required": missing,
        "profile_id": state.get("profile_id"),
        "suggested_profile": suggested,
        "adoption_verdict": compute_adoption_verdict(pdir),
        "stages": state["stages"],
        "human_gates": state["human_gates"],
        "next_recommended_stage": next_actionable_stage(state),
    }, ensure_ascii=False, indent=2))


def cmd_commit(args):
    ws = resolve_workspace(args.workspace)
    pdir, state_file, state = _load_project(ws, args.project_id)

    if compute_dir_hash(pdir / "source" / "snapshot") != state["source_meta"]["snapshot_hash"]:
        sys.exit("致命错误：source/snapshot 哈希校验失败，源码已被篡改，拒绝提交！")

    prereq_errors = check_prerequisites(state, args.artifact)
    if prereq_errors:
        print(json.dumps({"status": "prerequisite_error", "errors": prereq_errors}, ensure_ascii=False, indent=2))
        sys.exit(1)

    fname, schema_name = ARTIFACT_MAP[args.artifact]
    try:
        raw_draft = read_json(Path(args.file))
    except (json.JSONDecodeError, ValueError, OSError) as exc:
        print(json.dumps({"status": "draft_error", "errors": [str(exc)]}, ensure_ascii=False, indent=2))
        sys.exit(1)

    placeholders = find_template_placeholders(raw_draft)
    if placeholders:
        print(json.dumps({
            "status": "template_error",
            "errors": [f"草稿仍包含未替换的 REPLACE_ME 占位符：{p}" for p in placeholders],
            "hint": "请删除 __template__ 字段并替换所有 REPLACE_ME 后重新提交",
        }, ensure_ascii=False, indent=2))
        sys.exit(1)

    try:
        draft_data = enrich_artifact(raw_draft, state)
    except ValueError as exc:
        print(json.dumps({"status": "draft_error", "errors": [str(exc)]}, ensure_ascii=False, indent=2))
        sys.exit(1)

    if schema_name:
        schema = read_json(SCHEMAS_DIR / schema_name)
        errors = validate_json_schema(draft_data, schema)
        if errors:
            print(json.dumps({"status": "schema_error", "errors": errors}, ensure_ascii=False, indent=2))
            sys.exit(1)

    warnings = []
    if args.artifact == "mechanism":
        mech_errors, mech_warnings = validate_mechanism_v41(draft_data)
        if mech_errors:
            print(json.dumps({"status": "schema_error", "errors": mech_errors}, ensure_ascii=False, indent=2))
            sys.exit(1)
        warnings.extend(mech_warnings)

    if args.artifact == "review":
        issue_ids = [i.get("id") for i in draft_data.get("issues", [])]
        duplicates = sorted({x for x in issue_ids if issue_ids.count(x) > 1})
        if duplicates:
            print(json.dumps({"status": "evidence_error", "errors": [f"issue id 重复: {duplicates}"]}, ensure_ascii=False, indent=2))
            sys.exit(1)
        pcheck_errors = validate_profile_checks(draft_data)
        if pcheck_errors:
            print(json.dumps({"status": "evidence_error", "errors": pcheck_errors}, ensure_ascii=False, indent=2))
            sys.exit(1)

    if args.artifact == "evidence":
        evidence_ids = [e.get("evidence_id") for e in draft_data.get("evidence", [])]
        duplicates = sorted({x for x in evidence_ids if evidence_ids.count(x) > 1})
        if duplicates:
            print(json.dumps({"status": "evidence_error", "errors": [f"evidence_id 重复: {duplicates}"]}, ensure_ascii=False, indent=2))
            sys.exit(1)

        previous_file = pdir / "artifacts" / fname
        if previous_file.exists():
            previous = {e.get("evidence_id"): e for e in read_json(previous_file).get("evidence", [])}
            current = {e.get("evidence_id"): e for e in draft_data.get("evidence", [])}
            removed = set(previous) - set(current)
            changed = [eid for eid in set(previous) & set(current) if previous[eid] != current[eid]]
            used = referenced_evidence_ids(pdir)
            errors = []
            if removed & used:
                errors.append(f"不能删除仍被产物引用的证据: {sorted(removed & used)}")
            if changed:
                errors.append(f"已提交证据不可原地修改，请新增 evidence_id 并保留旧记录: {sorted(changed)}")
            if errors:
                print(json.dumps({"status": "evidence_error", "errors": errors}, ensure_ascii=False, indent=2))
                sys.exit(1)

    evidence_errors = [] if args.artifact == "evidence" else validate_evidence_refs(draft_data, pdir)
    execution_errors = validate_execution_claims(draft_data, pdir, args.artifact)
    run_record_errors = validate_run_records(draft_data, pdir) if args.artifact == "evaluation" else []
    deep_errors = []
    if args.artifact == "evaluation" and state.get("analysis_level") == "deep":
        tier = (draft_data.get("testability") or {}).get("tier")
        eval_mode = (draft_data.get("task_benchmarks") or {}).get("evaluation_mode")
        rt_status = (draft_data.get("runtime_validation") or {}).get("verification_status")
        if tier != "external_gated" and eval_mode == "simulated" and rt_status == "not_assessed":
            deep_errors.append(
                "analysis_level=deep 要求完成真实运行或半程实测；如确因外部授权受限无法执行，请将 testability.tier 显式标为 external_gated 并填写 external_blockers"
            )
    if evidence_errors or execution_errors or run_record_errors or deep_errors:
        print(json.dumps({
            "status": "evidence_error",
            "errors": evidence_errors + execution_errors + run_record_errors + deep_errors,
        }, ensure_ascii=False, indent=2))
        sys.exit(1)

    atomic_write_json(pdir / "artifacts" / fname, draft_data)
    state["stages"][args.artifact] = {"status": "completed", "updated_at": now_iso()}
    atomic_write_json(state_file, state)
    append_event(pdir, "artifact_committed", "ai_via_cli", {
        "artifact": args.artifact,
        "file": fname,
        "evidence_refs": len(collect_evidence_ids(draft_data)),
    })
    sync_workspace_index(ws, args.project_id, state, pdir)
    if args.artifact == "review":
        mech_file = pdir / "artifacts" / ARTIFACT_MAP["mechanism"][0]
        if mech_file.exists():
            mech_verdict = read_json(mech_file).get("adoption_verdict", {})
            reconciled = compute_adoption_verdict(pdir)
            if (
                mech_verdict.get("recommendation") == "adopt"
                and reconciled.get("recommendation") in {"caution", "hold"}
            ):
                warnings.append(
                    f"03_mechanism.json 建议为 adopt，但综合审查与静态扫描建议为 {reconciled['recommendation']}（{'；'.join(reconciled['reasons'])}）"
                )
    payload = {
        "status": "ok",
        "committed": fname,
        "project_id": args.project_id,
        "next_recommended_stage": next_actionable_stage(state),
    }
    if warnings:
        payload["warnings"] = warnings
    print(json.dumps(payload, ensure_ascii=False))


def cmd_record_run(args):
    """安全保存实测输出到 runs/ 并自动追加登记一条 kind=runtime 证据"""
    ws = resolve_workspace(args.workspace)
    pdir, _, state = _load_project(ws, args.project_id)
    if compute_dir_hash(pdir / "source" / "snapshot") != state["source_meta"]["snapshot_hash"]:
        sys.exit("致命错误：source/snapshot 哈希校验失败，拒绝录入实测记录！")

    if bool(args.file) == bool(args.stdin):
        sys.exit("错误：必须二选一指定 --file <路径> 或 --stdin")

    if args.file:
        src = Path(args.file).expanduser().resolve()
        if not src.is_file():
            sys.exit(f"错误：找不到运行输出文件 {src}")
        content = src.read_bytes()
        ext = args.ext or (src.suffix if src.suffix else ".md")
    else:
        content = sys.stdin.buffer.read()
        ext = args.ext or ".md"

    if not content:
        sys.exit("错误：运行记录内容为空")

    try:
        res = record_runtime_run(
            pdir,
            state,
            name=args.name,
            content=content,
            ext=ext,
            summary=args.summary or "",
            command=args.command or "",
            evidence_id=args.evidence_id,
            confidence=args.confidence,
        )
    except ValueError as exc:
        print(json.dumps({"status": "record_error", "error": str(exc)}, ensure_ascii=False, indent=2))
        sys.exit(1)

    sync_workspace_index(ws, args.project_id, state, pdir)
    print(json.dumps({"status": "ok", "project_id": args.project_id, **res}, ensure_ascii=False, indent=2))


def cmd_skip(args):
    ws = resolve_workspace(args.workspace)
    pdir, state_file, state = _load_project(ws, args.project_id)
    current = state["stages"].get(args.artifact, {}).get("status")
    if current == "completed":
        sys.exit(f"错误：阶段 '{args.artifact}' 已完成，不能再标记跳过")
    if not str(args.reason or "").strip():
        sys.exit("错误：skip 必须给出 reason")
    state["stages"][args.artifact] = {"status": "skipped", "reason": args.reason, "updated_at": now_iso()}
    atomic_write_json(state_file, state)
    append_event(pdir, "stage_skipped", "cli", {"artifact": args.artifact, "reason": args.reason})
    sync_workspace_index(ws, args.project_id, state, pdir)
    print(json.dumps({
        "status": "ok",
        "skipped": args.artifact,
        "reason": args.reason,
        "next_recommended_stage": next_actionable_stage(state),
    }, ensure_ascii=False))


def cmd_approve(args):
    ws = resolve_workspace(args.workspace)
    pdir, state_file, state = _load_project(ws, args.project_id)
    if compute_dir_hash(pdir / "source" / "snapshot") != state["source_meta"]["snapshot_hash"]:
        sys.exit("致命错误：source/snapshot 哈希校验失败，拒绝基于被篡改的源码创建 working-copy")
    working_copy = pdir / "source" / "working-copy"
    if not working_copy.exists():
        shutil.copytree(pdir / "source" / "snapshot", working_copy)

    state["human_gates"]["improvement_approved"] = True
    state["human_gates"]["approved_at"] = now_iso()
    state["human_gates"]["note"] = args.note
    atomic_write_json(state_file, state)
    append_event(pdir, "improvement_approved", "human", {"note": args.note})
    print(json.dumps({"status": "ok", "working_copy": str(working_copy)}, ensure_ascii=False))


def cmd_diff(args):
    """生成 snapshot 与 working-copy 的标准 Unified Diff"""
    ws = resolve_workspace(args.workspace)
    pdir, _, state = _load_project(ws, args.project_id)
    if not state["human_gates"].get("improvement_approved"):
        sys.exit("错误：尚未通过人工门禁 approve，无 working-copy 可对比")

    diff_res = generate_unified_diff(pdir / "source" / "snapshot", pdir / "source" / "working-copy")
    patch_file = pdir / "changes" / "fix.patch"
    patch_file.parent.mkdir(parents=True, exist_ok=True)
    patch_file.write_text(diff_res["patch_text"], encoding="utf-8")
    append_event(pdir, "diff_generated", "cli", {"changed_files": diff_res["changed_files"]})
    print(json.dumps({"status": "ok", "changed_files": diff_res["changed_files"], "patch_file": str(patch_file)}, ensure_ascii=False, indent=2))


def cmd_verify(args):
    """对 working-copy 重跑静态扫描并与 snapshot 对比回归差异"""
    ws = resolve_workspace(args.workspace)
    pdir, state_file, state = _load_project(ws, args.project_id)
    working_copy = pdir / "source" / "working-copy"
    if not working_copy.exists():
        sys.exit("错误：working-copy 不存在，请先执行 approve 并修改副本")
    if not state.get("human_gates", {}).get("improvement_approved"):
        sys.exit("错误：尚未通过人工门禁 approve，拒绝执行回归验证")
    if compute_dir_hash(pdir / "source" / "snapshot") != state["source_meta"]["snapshot_hash"]:
        sys.exit("致命错误：source/snapshot 哈希校验失败，拒绝在篡改后的快照上验证")

    before = read_json(pdir / "artifacts" / ARTIFACT_MAP["static"][0])
    after = run_static_scan(working_copy)
    diff_res = generate_unified_diff(pdir / "source" / "snapshot", working_copy)

    before_tb = before.get("token_budget", {})
    after_tb = after.get("token_budget", {})
    entry_before = before_tb.get("entry_tokens", before.get("skill_md_tokens", 0))
    entry_after = after_tb.get("entry_tokens", after.get("skill_md_tokens", 0))
    total_before = before_tb.get("total_tokens", before.get("total_est_tokens", 0))
    total_after = after_tb.get("total_tokens", after.get("total_est_tokens", 0))

    linked_runs = []
    explicit_run = getattr(args, "run_record", None)
    if explicit_run:
        run_errs = validate_run_records({"runtime_validation": {"cases": [{"run_record": explicit_run}]}}, pdir)
        if run_errs:
            print(json.dumps({"status": "evidence_error", "errors": run_errs}, ensure_ascii=False, indent=2))
            sys.exit(1)
        linked_runs.append(explicit_run)
    else:
        runs_dir = (pdir / "runs").resolve()
        # 按不可变审计日志 events.jsonl 的严格因果顺序判定：仅收集最后一次 improvement_approved 之后的 run_recorded
        # 不受文件拷贝/mtime 重置或同一秒内时间戳精度影响
        events_file = pdir / "events.jsonl"
        post_approve_recorded = []
        if events_file.is_file():
            seen_approve = False
            for raw_line in events_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                raw_line = raw_line.strip()
                if not raw_line:
                    continue
                try:
                    evt = json.loads(raw_line)
                except json.JSONDecodeError:
                    continue
                etype = evt.get("event_type")
                if etype == "improvement_approved":
                    seen_approve = True
                    post_approve_recorded = []
                    continue
                if etype == "run_recorded" and seen_approve:
                    rec_rel = (evt.get("detail") or {}).get("run_record")
                    if not isinstance(rec_rel, str) or not rec_rel.startswith("runs/"):
                        continue
                    target = (pdir / rec_rel).resolve()
                    if target.is_relative_to(runs_dir) and target.is_file():
                        post_approve_recorded.append(rec_rel)
        linked_runs = sorted(set(post_approve_recorded))

    verification_scope = "static_plus_runtime" if linked_runs else "static_only"
    runtime_warning = None
    if diff_res["changed_files"] and not linked_runs:
        runtime_warning = "本次 verify 仅完成了静态回归检查，尚未关联修改后的实测记录（可用 cli.py record-run 后传 --run-record 补齐运行时回归）"

    verify_data = {
        "schema_version": SCHEMA_VERSION,
        "project_id": state["project_id"],
        "generated_at": now_iso(),
        "analysis_scope": state["analysis_level"],
        "verified_at": now_iso(),
        "verification_scope": verification_scope,
        "runtime_records": linked_runs,
        "runtime_warning": runtime_warning,
        "changed_files": diff_res["changed_files"],
        "entry_tokens_before": entry_before,
        "entry_tokens_after": entry_after,
        "entry_tokens_delta": entry_after - entry_before,
        "total_tokens_before": total_before,
        "total_tokens_after": total_after,
        "total_tokens_delta": total_after - total_before,
        "token_delta": total_after - total_before,
        "dead_links_delta": len(after["dead_links"]) - len(before["dead_links"]),
        "security_alerts_delta": len(after["security_alerts"]) - len(before.get("security_alerts", [])),
        "new_security_alerts": after["security_alerts"],
    }
    atomic_write_json(pdir / "artifacts" / ARTIFACT_MAP["verify"][0], verify_data)
    state["stages"]["verify"] = {"status": "completed", "updated_at": now_iso()}
    atomic_write_json(state_file, state)
    append_event(pdir, "verification_completed", "cli", {
        "verification_scope": verification_scope,
        "entry_tokens_delta": verify_data["entry_tokens_delta"],
        "total_tokens_delta": verify_data["total_tokens_delta"],
    })
    sync_workspace_index(ws, args.project_id, state, pdir)
    print(json.dumps({"status": "ok", "verify": verify_data}, ensure_ascii=False, indent=2))


def cmd_report(args):
    """确定性汇总所有已校验 JSON 生成终稿 Markdown 报告"""
    ws = resolve_workspace(args.workspace)
    pdir, _, state = _load_project(ws, args.project_id)
    missing = missing_required_stages(state)
    if missing and not getattr(args, "draft", False):
        print(json.dumps({
            "status": "incomplete",
            "project_id": state["project_id"],
            "analysis_level": state["analysis_level"],
            "missing_required": missing,
            "hint": "先完成必需阶段，或对无法执行的阶段记录 skip 原因；确需草稿可加 --draft",
        }, ensure_ascii=False, indent=2))
        sys.exit(1)

    report_md = build_final_report(pdir, state)
    report_file = pdir / "report" / "FINAL_REPORT.md"
    report_file.parent.mkdir(parents=True, exist_ok=True)
    report_file.write_text(report_md, encoding="utf-8")
    append_event(pdir, "report_generated", "cli", {
        "file": str(report_file),
        "draft": bool(getattr(args, "draft", False)),
        "missing": missing,
    })
    print(json.dumps({
        "status": "ok",
        "report_file": str(report_file),
        "draft": bool(getattr(args, "draft", False)),
        "missing_required": missing,
    }, ensure_ascii=False))


def cmd_list(args):
    ws = resolve_workspace(args.workspace)
    ws_data = read_json(ws / "workspace.json")
    projects = list(ws_data.get("projects", {}).values())
    if args.domain:
        projects = [p for p in projects if p.get("domain") == args.domain]
    print(json.dumps({"workspace": str(ws), "count": len(projects), "projects": projects}, ensure_ascii=False, indent=2))


def cmd_profiles(args):
    """列出并校验所有分类型分析 Profile（支持查看单个 profile_id）"""
    profiles = load_profiles()
    schema = read_json(SCHEMAS_DIR / "profile.schema.json")
    errors = {}
    for pid, data in profiles.items():
        errs = validate_json_schema(data, schema)
        if errs:
            errors[pid] = errs
    if errors:
        print(json.dumps({"status": "schema_error", "errors": errors}, ensure_ascii=False, indent=2))
        sys.exit(1)
    target_id = getattr(args, "profile_id", None)
    if target_id:
        if target_id not in profiles:
            print(json.dumps({
                "status": "not_found",
                "error": f"未知 profile_id: '{target_id}'",
                "available": sorted(profiles.keys()),
            }, ensure_ascii=False, indent=2))
            sys.exit(1)
        print(json.dumps({"status": "ok", "profile": profiles[target_id]}, ensure_ascii=False, indent=2))
        return
    print(json.dumps({"status": "ok", "count": len(profiles), "profiles": list(profiles.values())}, ensure_ascii=False, indent=2))


def cmd_classify(args):
    """显式记录或切换项目的 Skill 类型 Profile，并追加审计事件"""
    profiles = load_profiles()
    if args.profile not in profiles:
        print(json.dumps({
            "status": "profile_error",
            "error": f"未知 profile: '{args.profile}'",
            "available": sorted(profiles.keys()),
        }, ensure_ascii=False, indent=2))
        sys.exit(1)
    if not str(args.reason or "").strip():
        sys.exit("错误：classify 必须给出 --reason")
    ws = resolve_workspace(args.workspace)
    pdir, state_file, state = _load_project(ws, args.project_id)
    previous = state.get("profile_id")
    state["profile_id"] = args.profile
    state["profile_reason"] = args.reason.strip()
    atomic_write_json(state_file, state)
    append_event(pdir, "profile_classified", "cli", {
        "previous_profile": previous,
        "profile_id": args.profile,
        "reason": args.reason.strip(),
    })
    sync_workspace_index(ws, args.project_id, state, pdir)
    print(json.dumps({
        "status": "ok",
        "project_id": args.project_id,
        "profile_id": args.profile,
        "previous_profile": previous,
        "reason": args.reason.strip(),
    }, ensure_ascii=False, indent=2))


def cmd_template(args):
    """输出指定产物的保守默认草稿骨架（含 REPLACE_ME 防误提交标记）"""
    template_path = TEMPLATES_DIR / f"{args.artifact}.json"
    if not template_path.exists():
        sys.exit(f"错误：未找到模板文件 {template_path}")
    text = template_path.read_text(encoding="utf-8")
    if args.out:
        out_path = Path(args.out).expanduser().resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")
        print(json.dumps({"status": "ok", "artifact": args.artifact, "out": str(out_path)}, ensure_ascii=False))
    else:
        print(text, end="" if text.endswith("\n") else "\n")


def cmd_viewer(args):
    ws = resolve_workspace(args.workspace)
    print("[提示] 此命令启动内置轻量独立 Viewer（纯标准库只读版）。如在 Workbench 仓库内使用新版档案展示台，请直接启动前端工作台。")
    start_viewer_server(ws, args.port, open_browser=not args.no_open)


def main():
    parser = argparse.ArgumentParser(description="Skill Analyzer v4.1 CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="导入 Skill 源码并执行静态与安全预扫")
    p_init.add_argument("source")
    p_init.add_argument("--level", choices=["quick", "standard", "deep"], default="standard")
    p_init.add_argument("--profile", help="可选：初始化时显式指定 Profile ID")
    p_init.add_argument("--workspace")
    p_init.set_defaults(func=cmd_init)

    p_inventory = sub.add_parser("inventory", help="生成确定性的文件角色与引用清单")
    p_inventory.add_argument("project_id")
    p_inventory.add_argument("--workspace")
    p_inventory.set_defaults(func=cmd_inventory)

    p_status = sub.add_parser("status", help="查看项目状态、快照完整性与断点恢复建议")
    p_status.add_argument("project_id")
    p_status.add_argument("--workspace")
    p_status.set_defaults(func=cmd_status)

    p_commit = sub.add_parser("commit", help="校验草稿 JSON 并原子提交至工作区")
    p_commit.add_argument("project_id")
    p_commit.add_argument("--artifact", choices=COMMITTABLE_ARTIFACTS, required=True)
    p_commit.add_argument("--file", required=True)
    p_commit.add_argument("--workspace")
    p_commit.set_defaults(func=cmd_commit)

    p_skip = sub.add_parser("skip", help="显式跳过某个阶段并记录原因")
    p_skip.add_argument("project_id")
    p_skip.add_argument("--artifact", choices=SKIPPABLE_ARTIFACTS, required=True)
    p_skip.add_argument("--reason", required=True)
    p_skip.add_argument("--workspace")
    p_skip.set_defaults(func=cmd_skip)

    p_approve = sub.add_parser("approve", help="通过人工门禁，解锁 working-copy 修改副本")
    p_approve.add_argument("project_id")
    p_approve.add_argument("--note", default="approved")
    p_approve.add_argument("--workspace")
    p_approve.set_defaults(func=cmd_approve)

    p_diff = sub.add_parser("diff", help="生成 snapshot 与 working-copy 的标准 Diff")
    p_diff.add_argument("project_id")
    p_diff.add_argument("--workspace")
    p_diff.set_defaults(func=cmd_diff)

    p_rec = sub.add_parser("record-run", help="保存实测输出至 runs/ 并自动登记 kind=runtime 证据")
    p_rec.add_argument("project_id")
    p_rec.add_argument("--name", required=True, help="运行记录短名称（如 case1-target）")
    p_rec.add_argument("--file", help="实测输出文件路径（与 --stdin 二选一）")
    p_rec.add_argument("--stdin", action="store_true", help="从标准输入读取实测输出")
    p_rec.add_argument("--ext", help="覆盖扩展名（.md/.txt/.json/.jsonl/.log）")
    p_rec.add_argument("--summary", help="一句话观察摘要")
    p_rec.add_argument("--command", help="可选：实际执行的命令")
    p_rec.add_argument("--evidence-id", help="可选：指定未使用的 evidence_id（默认自动递增 EV-Rn）")
    p_rec.add_argument("--confidence", choices=["high", "medium", "low"], default="high")
    p_rec.add_argument("--workspace")
    p_rec.set_defaults(func=cmd_record_run)

    p_verify = sub.add_parser("verify", help="对 working-copy 执行静态回归对比（可选关联运行时记录）")
    p_verify.add_argument("project_id")
    p_verify.add_argument("--run-record", help="可选：显式关联修改后的实测记录路径（runs/...）")
    p_verify.add_argument("--workspace")
    p_verify.set_defaults(func=cmd_verify)

    p_report = sub.add_parser("report", help="自动汇总所有已校验产物生成终稿报告")
    p_report.add_argument("project_id")
    p_report.add_argument("--draft", action="store_true", help="允许在必需阶段未完成时生成带警告的草稿报告")
    p_report.add_argument("--workspace")
    p_report.set_defaults(func=cmd_report)

    p_list = sub.add_parser("list", help="列出工作区所有已分析 Skill（支持按领域过滤）")
    p_list.add_argument("--domain")
    p_list.add_argument("--workspace")
    p_list.set_defaults(func=cmd_list)

    p_profiles = sub.add_parser("profiles", help="列出并校验所有分类型分析 Profile（可传 profile_id 查看单项）")
    p_profiles.add_argument("profile_id", nargs="?")
    p_profiles.set_defaults(func=cmd_profiles)

    p_classify = sub.add_parser("classify", help="显式记录或切换项目的 Skill 类型 Profile")
    p_classify.add_argument("project_id")
    p_classify.add_argument("--profile", required=True)
    p_classify.add_argument("--reason", required=True)
    p_classify.add_argument("--workspace")
    p_classify.set_defaults(func=cmd_classify)

    p_template = sub.add_parser("template", help="生成可提交产物的保守默认草稿模板")
    p_template.add_argument("artifact", choices=COMMITTABLE_ARTIFACTS)
    p_template.add_argument("--out", help="输出文件路径（省略则打印到 stdout）")
    p_template.set_defaults(func=cmd_template)

    p_view = sub.add_parser("viewer", help="启动本地 Web Viewer 白盒工作台")
    p_view.add_argument("--port", type=int, default=8765)
    p_view.add_argument("--no-open", action="store_true", help="只启动服务，不自动打开浏览器")
    p_view.add_argument("--workspace")
    p_view.set_defaults(func=cmd_viewer)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
