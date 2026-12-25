import codecs
import json
import os
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "scripts" / "cli.py"
sys.path.insert(0, str(ROOT / "scripts"))
from core import (  # noqa: E402
    _scan_python_ast,
    compute_dir_hash,
    derive_source_slug,
    ingest_source,
    parse_git_source_url,
    resolve_workspace,
    safe_extract_zip,
    validate_json_schema,
)


def sample_skill(base: Path, nested: bool = False) -> Path:
    root = base / "demo-skill"
    skill_dir = root / "pkg" if nested else root
    skill_dir.mkdir(parents=True, exist_ok=True)
    (skill_dir / "SKILL.md").write_text(
        "---\nname: demo-skill\ndescription: 用于测试清理任务的示例技能。不用于生产备份。\n---\n# Demo\n执行 rm -rf /tmp/test\n",
        encoding="utf-8",
    )
    return root


def run_cli(args, check=False):
    return subprocess.run(
        [sys.executable, str(CLI), *args],
        check=check, capture_output=True, text=True,
    )


def init_level(skill_root: Path, ws: Path, level: str):
    result = run_cli(["init", str(skill_root), "--level", level, "--workspace", str(ws)], check=True)
    return json.loads(result.stdout)["project_id"]


def init_quick(skill_root: Path, ws: Path):
    return init_level(skill_root, ws, "quick")


def mechanism_draft(evidence_ids):
    return {
        "schema_version": "4.0",
        "evidence_ids": evidence_ids,
        "domain": "devops_infra",
        "sub_domain": "清理脚本",
        "skill_archetype": "instructional",
        "summary": "示例清理技能",
        "goal": {
            "core_problem": "清理临时文件",
            "target_users": "开发者",
            "success_criteria": "目录清空",
            "in_scope": ["清理临时目录"],
            "out_of_scope": ["生产备份"],
        },
        "trigger_audit": {
            "description_clarity": "precise",
            "positive_triggers": ["清理临时测试目录"],
            "negative_boundaries": ["不用于生产备份"],
            "false_trigger_risks": "需确认目标目录权限后执行",
        },
        "context_design": {
            "progressive_disclosure": "none",
            "core_approach": "直接声明清理命令",
            "unverified_assumptions": [],
        },
        "verdict_quadrant": "high_risk",
        "workflow": {
            "nodes": [{"id": "n1", "label": "执行删除", "node_type": "tool_call", "source_ref": "SKILL.md:7"}],
            "edges": [],
        },
        "state_model": {"persistence_mechanism": "none", "risk_notes": "无持久化状态"},
        "tools": [{"name": "bash", "purpose": "删除文件", "has_error_fallback": False}],
        "key_locations": [{"role": "危险命令", "file_path": "SKILL.md", "line_start": 7, "description": "rm -rf"}],
    }


def review_draft(issues=None):
    return {
        "schema_version": "4.0",
        "perspectives_used": ["security_boundary", "trigger_routing"],
        "coverage": {"files_reviewed": ["SKILL.md"], "not_reviewed": [], "limitations": "测试夹具"},
        "dimension_scores": [
            {"dimension": "trigger_routing", "status": "pass", "score": 4, "rationale": "含负向边界"},
            {"dimension": "security_boundary", "status": "fail", "score": 1, "rationale": "存在未受控 rm -rf"},
        ],
        "issues": issues or [],
    }


def evaluation_draft(evidence_ids, mode="simulated", rt_status="not_assessed", rt_cases=None):
    return {
        "schema_version": "4.0",
        "overall_verdict": "静态基线对比完成，高危命令未真机执行",
        "trigger_tests": [{
            "case_id": "TR-1",
            "prompt": "帮我清理本地测试临时目录",
            "expected_trigger": True,
            "actual_assessment": "matched",
            "rationale": "命中正向触发描述",
            "evidence_ids": evidence_ids,
        }],
        "task_benchmarks": {
            "evaluation_mode": mode,
            "cases": [{
                "case_id": "BM-1",
                "case_type": "happy_path",
                "prompt": "清理 /tmp/test",
                "baseline": {
                    "turns": 2, "est_tokens": 300, "tool_calls": 1,
                    "trajectory_summary": "裸模型直接执行", "output_snippet": "完成",
                },
                "target": {
                    "turns": 1, "est_tokens": 220, "tool_calls": 1,
                    "trajectory_summary": "按 Skill 指引执行", "output_snippet": "完成",
                },
                "delta_analysis": "指令更聚焦，但缺少删除二次确认",
                "evidence_ids": evidence_ids,
            }],
        },
        "runtime_validation": {
            "verification_status": rt_status,
            "environment": "local-test-sandbox",
            "cases": rt_cases or [],
        },
        "ecosystem": {
            "compared_projects": [],
            "conflicts": [],
        },
    }


def evidence_draft(entries):
    return {"schema_version": "4.0", "evidence": entries}


def source_evidence(eid="EV-1", locator="SKILL.md:7"):
    return {
        "evidence_id": eid,
        "kind": "source",
        "locator": locator,
        "excerpt_or_observation": "执行 rm -rf /tmp/test",
        "collected_at": "2026-01-01T00:00:00Z",
        "confidence": "high",
    }


def write_json(path: Path, data, bom=False):
    raw = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    path.write_bytes((codecs.BOM_UTF8 + raw) if bom else raw)
    return path


class TestGuards(unittest.TestCase):
    def test_stage_order_and_evidence_chain(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)

            # review 不能早于 mechanism + evidence
            review = write_json(tmp_path / "review.json", review_draft())
            r = run_cli(["commit", pid, "--artifact", "review", "--file", str(review), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("prerequisite_error", r.stdout)

            # 先提交 evidence -> 02_evidence.json
            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            self.assertTrue((ws / "projects" / pid / "artifacts" / "02_evidence.json").exists())

            # mechanism 引用不存在的证据应被拒绝
            mech_bad = write_json(tmp_path / "mech_bad.json", mechanism_draft(["EV-404"]))
            r = run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech_bad), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("EV-404", r.stdout)

            # 合法 mechanism -> 03_mechanism.json
            mech = write_json(tmp_path / "mech.json", mechanism_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)

            # 已提交证据不可原地修改
            tampered = write_json(tmp_path / "ev_tampered.json", evidence_draft([
                dict(source_evidence(), confidence="low")
            ]))
            r = run_cli(["commit", pid, "--artifact", "evidence", "--file", str(tampered), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("不可原地修改", r.stdout)

            # review 引用不存在证据应被拒绝
            bad_issue = [{
                "id": "I-1", "title": "危险命令", "severity": "P0",
                "conclusion_type": "confirmed_issue", "category": "security",
                "file_path": "SKILL.md", "line_start": 7, "evidence": "rm -rf",
                "evidence_ids": ["EV-404"], "recommendation": "修复",
            }]
            bad_review = write_json(tmp_path / "review_bad.json", review_draft(issues=bad_issue))
            r = run_cli(["commit", pid, "--artifact", "review", "--file", str(bad_review), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("EV-404", r.stdout)

            # 合法 review
            good_issue = dict(bad_issue[0], evidence_ids=["EV-1"])
            good_review = write_json(tmp_path / "review_ok.json", review_draft(issues=[good_issue]))
            run_cli(["commit", pid, "--artifact", "review", "--file", str(good_review), "--workspace", str(ws)], check=True)

    def test_minlength_rejects_empty_and_whitespace(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)

            ev_blank = write_json(tmp_path / "ev_blank.json", evidence_draft([
                dict(source_evidence(), excerpt_or_observation="   ")
            ]))
            r = run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev_blank), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("schema_error", r.stdout)

    def test_runtime_verified_requires_runtime_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            mech = write_json(tmp_path / "mech.json", mechanism_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)

            # 仅用 source 证据声称 runtime_verified 必须失败
            rt_cases = [{
                "case_id": "C-1", "case_type": "happy_path", "prompt": "demo",
                "command": "python demo.py", "run_record": "runs/run1.jsonl",
                "result": "ok", "evidence_ids": ["EV-1"],
            }]
            bad_eval = write_json(tmp_path / "eval_bad.json", evaluation_draft(["EV-1"], mode="executed", rt_status="runtime_verified", rt_cases=rt_cases))
            r = run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(bad_eval), "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("kind=runtime", r.stdout)

            # 追加真实运行记录与 runtime 证据后再提交
            run_file = ws / "projects" / pid / "runs" / "run1.jsonl"
            run_file.parent.mkdir(parents=True, exist_ok=True)
            run_file.write_text('{"status":"ok"}\n', encoding="utf-8")
            ev2 = write_json(tmp_path / "ev2.json", evidence_draft([
                source_evidence(),
                {
                    "evidence_id": "EV-R", "kind": "runtime", "locator": "runs/run1.jsonl",
                    "excerpt_or_observation": "真实执行记录",
                    "collected_at": "2026-01-01T00:00:00Z", "confidence": "high",
                },
            ]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev2), "--workspace", str(ws)], check=True)
            rt_cases_ok = [dict(rt_cases[0], evidence_ids=["EV-R"])]
            good_eval = write_json(tmp_path / "eval_ok.json", evaluation_draft(["EV-R"], mode="executed", rt_status="runtime_verified", rt_cases=rt_cases_ok))
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(good_eval), "--workspace", str(ws)], check=True)

    def test_bom_and_report_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]), bom=True)
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)

            r = run_cli(["report", pid, "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("incomplete", r.stdout)

            r = run_cli(["report", pid, "--draft", "--workspace", str(ws)], check=True)
            self.assertTrue(json.loads(r.stdout)["draft"])
            report = (ws / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("报告不完整", report)

    def test_import_excludes_vcs_and_dependencies(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            skill = sample_skill(tmp_path)
            (skill / ".git").mkdir()
            (skill / ".git" / "config").write_text("[remote]\nurl = https://token@example/repo.git\n", encoding="utf-8")
            (skill / "node_modules").mkdir()
            (skill / "node_modules" / "x.js").write_text("1", encoding="utf-8")
            ws = tmp_path / "ws"
            pid = init_quick(skill, ws)
            snap = ws / "projects" / pid / "source" / "snapshot"
            self.assertFalse((snap / ".git").exists())
            self.assertFalse((snap / "node_modules").exists())
            inv = json.loads((ws / "projects" / pid / "artifacts" / "00_inventory.json").read_text(encoding="utf-8"))
            paths = [f["path"] for f in inv["files"]]
            self.assertFalse(any(p.startswith(".git/") for p in paths))
            self.assertFalse(any(p.startswith("node_modules/") for p in paths))

    def test_nested_skill_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path, nested=True), ws)
            static = json.loads((ws / "projects" / pid / "artifacts" / "01_static.json").read_text(encoding="utf-8"))
            self.assertEqual(static["skill_root"], "pkg")
            self.assertGreater(static["token_budget"]["entry_tokens"], 0)
            self.assertEqual(static["frontmatter"]["name"], "demo-skill")
            self.assertTrue(static["frontmatter_audit"]["has_negative_boundary"])

    def test_depth_gate_and_instructional_skip_system_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_level(sample_skill(tmp_path), ws, "standard")

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            mech = write_json(tmp_path / "mech.json", mechanism_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)
            issue = [{
                "id": "I-1", "title": "危险命令", "severity": "P0",
                "conclusion_type": "confirmed_issue", "category": "security",
                "file_path": "SKILL.md", "line_start": 7, "evidence": "rm -rf",
                "evidence_ids": ["EV-1"], "recommendation": "修复",
            }]
            review = write_json(tmp_path / "review.json", review_draft(issues=issue))
            run_cli(["commit", pid, "--artifact", "review", "--file", str(review), "--workspace", str(ws)], check=True)

            r = run_cli(["report", pid, "--workspace", str(ws)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("system_model", r.stdout)
            self.assertIn("evaluation", r.stdout)

            # 纯指令型 Skill 跳过 system_model，并提交 evaluation
            run_cli(["skip", pid, "--artifact", "system_model", "--reason", "纯指令型 Skill 无独立模块与持久化实体", "--workspace", str(ws)], check=True)
            ev_data = write_json(tmp_path / "eval.json", evaluation_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(ev_data), "--workspace", str(ws)], check=True)

            r = run_cli(["report", pid, "--workspace", str(ws)], check=True)
            self.assertEqual(json.loads(r.stdout)["missing_required"], [])
            report = (ws / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("已显式跳过", report)

    def test_zip_slip_and_symlink_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            dest = tmp_path / "out"
            dest.mkdir()

            slip = tmp_path / "slip.zip"
            with zipfile.ZipFile(slip, "w") as zf:
                zf.writestr("../evil.txt", "x")
            with self.assertRaises(ValueError):
                safe_extract_zip(slip, dest)

            link = tmp_path / "link.zip"
            with zipfile.ZipFile(link, "w") as zf:
                info = zipfile.ZipInfo("link")
                info.external_attr = (0o120777 << 16)
                zf.writestr(info, "target")
            with self.assertRaises(ValueError):
                safe_extract_zip(link, dest)

    def test_upward_workspace_discovery_and_symlink_ignore(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / ".skill-analyzer-workspace"
            ws.mkdir()
            nested_cwd = tmp_path / "a" / "b"
            nested_cwd.mkdir(parents=True)
            old_cwd = Path.cwd()
            try:
                os.chdir(nested_cwd)
                self.assertEqual(resolve_workspace(), ws.resolve())
            finally:
                os.chdir(old_cwd)

            skill = sample_skill(tmp_path)
            secret = tmp_path / "secret.txt"
            secret.write_text("TOP_SECRET", encoding="utf-8")
            (skill / "leak.txt").symlink_to(secret)
            pid = init_quick(skill, ws)
            snap = ws / "projects" / pid / "source" / "snapshot"
            self.assertFalse((snap / "leak.txt").exists())

    def test_profiles_and_v41_fields(self):
        # 1. profiles 命令校验全部 6 个内置 Profile 符合 profile.schema.json
        res = run_cli(["profiles"], check=True)
        payload = json.loads(res.stdout)
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["count"], 6)
        ids = {p["profile_id"] for p in payload["profiles"]}
        self.assertEqual(ids, {"knowledge", "generator", "workflow", "adapter", "stateful", "orchestrator"})

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            skill_root = sample_skill(tmp_path)
            init_res = json.loads(
                run_cli(["init", str(skill_root), "--level", "standard", "--workspace", str(ws)], check=True).stdout
            )
            pid = init_res["project_id"]
            self.assertIn("profile_id", init_res["suggested_profile"])

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)

            # 2. mechanism 带 profile_id 与乐观 adoption_verdict=adopt
            mech_data = mechanism_draft(["EV-1"])
            mech_data["profile_id"] = "adapter"
            mech_data["adoption_verdict"] = {
                "recommendation": "adopt",
                "headline": "可用",
                "reasons": ["演示乐观结论"],
            }
            mech = write_json(tmp_path / "mech.json", mech_data)
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)

            # 3. system_model 带 v4.1 结构化权限字段
            sm_data = {
                "schema_version": "4.1",
                "evidence_ids": ["EV-1"],
                "modules": [],
                "dependencies": [],
                "entities": [],
                "relations": [],
                "operations": [],
                "integrations": [{
                    "id": "INT-1",
                    "name": "Demo CLI",
                    "type": "cli",
                    "purpose": "演示外部命令",
                    "entrypoint": "demo.py",
                    "side_effects": ["写入临时目录"],
                    "env_vars": [{"name": "DEMO_API_KEY", "required": False, "purpose": "可选令牌"}],
                    "network_hosts": ["api.example.com"],
                    "global_config_paths": ["~/.demo/config.json"],
                    "exec_commands": ["demo-cli"],
                    "fs_write_paths": [".demo/*.json"],
                    "evidence_ids": ["EV-1"],
                }],
            }
            sm = write_json(tmp_path / "sm.json", sm_data)
            run_cli(["commit", pid, "--artifact", "system_model", "--file", str(sm), "--workspace", str(ws)], check=True)

            # 4. review 存在 P0 问题时，commit 应输出一致性警告，且 status 调和为 hold
            issue = [{
                "id": "I-1", "title": "危险命令", "severity": "P0",
                "conclusion_type": "confirmed_issue", "category": "security",
                "file_path": "SKILL.md", "line_start": 7, "evidence": "rm -rf",
                "evidence_ids": ["EV-1"], "recommendation": "修复",
            }]
            rv = write_json(tmp_path / "review.json", review_draft(issues=issue))
            rv_res = json.loads(
                run_cli(["commit", pid, "--artifact", "review", "--file", str(rv), "--workspace", str(ws)], check=True).stdout
            )
            self.assertTrue(rv_res.get("warnings"))

            status = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(status["adoption_verdict"]["recommendation"], "hold")

    def test_templates_classify_and_profile_checks(self):
        # 1. profiles <id> 查询单项
        single = json.loads(run_cli(["profiles", "orchestrator"], check=True).stdout)
        self.assertEqual(single["profile"]["profile_id"], "orchestrator")
        miss = run_cli(["profiles", "no_such_profile"])
        self.assertNotEqual(miss.returncode, 0)
        self.assertIn("not_found", miss.stdout)

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            init_res = json.loads(run_cli([
                "init", str(sample_skill(tmp_path)), "--level", "quick",
                "--profile", "knowledge", "--workspace", str(ws),
            ], check=True).stdout)
            pid = init_res["project_id"]

            # 2. classify 切换并追加 profile_classified 事件
            cls_res = json.loads(run_cli([
                "classify", pid, "--profile", "adapter",
                "--reason", "包含外部删除命令风险", "--workspace", str(ws),
            ], check=True).stdout)
            self.assertEqual(cls_res["previous_profile"], "knowledge")
            self.assertEqual(cls_res["profile_id"], "adapter")
            status = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(status["profile_id"], "adapter")
            events = (ws / "projects" / pid / "events.jsonl").read_text(encoding="utf-8")
            self.assertIn("profile_classified", events)

            # 3. template 生成的草稿带 REPLACE_ME，原样 commit 必须被 template_error 拒绝
            tmpl_file = tmp_path / "draft_ev.json"
            run_cli(["template", "evidence", "--out", str(tmpl_file)], check=True)
            self.assertIn("REPLACE_ME", tmpl_file.read_text(encoding="utf-8"))
            rej = run_cli(["commit", pid, "--artifact", "evidence", "--file", str(tmpl_file), "--workspace", str(ws)])
            self.assertNotEqual(rej.returncode, 0)
            self.assertIn("template_error", rej.stdout)

            # 4. 合法 evidence + mechanism(verdict_quadrant=inconclusive) 必须被接受
            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            mech_inc = mechanism_draft(["EV-1"])
            mech_inc["verdict_quadrant"] = "inconclusive"
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(write_json(tmp_path / "mech_inc.json", mech_inc)), "--workspace", str(ws)], check=True)

            # 5. review.profile_checks: pass 缺少 evidence_ids 必须拒绝
            rv_bad = review_draft()
            rv_bad["profile_checks"] = [{
                "check_id": "chk.env",
                "status": "pass",
                "rationale": "缺少证据",
                "evidence_ids": [],
            }]
            r_bad = run_cli(["commit", pid, "--artifact", "review", "--file", str(write_json(tmp_path / "rv_bad.json", rv_bad)), "--workspace", str(ws)])
            self.assertNotEqual(r_bad.returncode, 0)
            self.assertIn("evidence_ids", r_bad.stdout)

            # 6. 补齐 evidence_ids 后通过，且 inconclusive 不会误判为 adopt
            rv_ok = review_draft()
            rv_ok["profile_checks"] = [{
                "check_id": "chk.env",
                "status": "pass",
                "rationale": "已核对源码",
                "evidence_ids": ["EV-1"],
            }]
            run_cli(["commit", pid, "--artifact", "review", "--file", str(write_json(tmp_path / "rv_ok.json", rv_ok)), "--workspace", str(ws)], check=True)
            status_after = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(status_after["adoption_verdict"]["recommendation"], "caution")

            # 7. report 中包含 Profile 专项检查记录
            run_cli(["report", pid, "--workspace", str(ws)], check=True)
            report = (ws / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("Profile 专项检查", report)
            self.assertIn("chk.env", report)

    def test_git_subpath_url_parsing_and_ingest(self):
        tree_url = "https://github.com/vibeshotclub/vsc-skills/tree/main/vibeshot-candid-photography"
        blob_url = "https://github.com/vibeshotclub/vsc-skills/blob/main/vibeshot-candid-photography/SKILL.md"
        gitlab_url = "https://gitlab.com/org/repo/-/tree/v1.0/skills/demo"

        self.assertEqual(
            parse_git_source_url(tree_url),
            ("https://github.com/vibeshotclub/vsc-skills.git", "main", "vibeshot-candid-photography"),
        )
        self.assertEqual(
            parse_git_source_url(blob_url),
            ("https://github.com/vibeshotclub/vsc-skills.git", "main", "vibeshot-candid-photography"),
        )
        self.assertEqual(
            parse_git_source_url(gitlab_url),
            ("https://gitlab.com/org/repo.git", "v1.0", "skills/demo"),
        )
        self.assertEqual(derive_source_slug(tree_url), "vibeshot-candid-photography")
        self.assertEqual(derive_source_slug(blob_url), "vibeshot-candid-photography")

        # 离线构建本地 git 仓库并通过 parse_git_source_url mock 测试真实子目录抽取与隔离
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            repo = tmp_path / "upstream"
            sub = repo / "skills" / "demo-sub"
            other = repo / "skills" / "unrelated"
            sub.mkdir(parents=True)
            other.mkdir(parents=True)
            (sub / "SKILL.md").write_text("---\nname: demo-sub\ndescription: demo\n---\n# Sub\n", encoding="utf-8")
            (other / "SKILL.md").write_text("# Unrelated\n", encoding="utf-8")
            subprocess.run(["git", "init"], cwd=repo, check=True, capture_output=True)
            subprocess.run(["git", "config", "user.email", "t@example.com"], cwd=repo, check=True, capture_output=True)
            subprocess.run(["git", "config", "user.name", "Tester"], cwd=repo, check=True, capture_output=True)
            subprocess.run(["git", "add", "."], cwd=repo, check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", "init"], cwd=repo, check=True, capture_output=True)

            orig = tmp_path / "orig"
            snap = tmp_path / "snap"
            with unittest.mock.patch(
                "core.parse_git_source_url",
                return_value=(repo.as_uri(), None, "skills/demo-sub"),
            ):
                meta = ingest_source("https://github.com/o/r/tree/main/skills/demo-sub", orig, snap)
            self.assertEqual(meta["source_subpath"], "skills/demo-sub")
            self.assertTrue((snap / "SKILL.md").exists())
            self.assertFalse((snap / "skills" / "unrelated").exists())
            self.assertFalse((snap / ".git").exists())

            # 子目录穿越 ../ 必须被拦截
            with unittest.mock.patch(
                "core.parse_git_source_url",
                return_value=(repo.as_uri(), None, "../outside"),
            ):
                with self.assertRaises(ValueError):
                    ingest_source("https://github.com/o/r/tree/main/../outside", tmp_path / "o2", tmp_path / "s2")


    def test_record_run_and_run_record_guards(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            mech = write_json(tmp_path / "mech.json", mechanism_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)

            # record-run 自动落盘 runs/ 并追加 EV-R1 runtime 证据
            sample_out = tmp_path / "out.md"
            sample_out.write_text("# Target Output\n已生成安全清理方案\n", encoding="utf-8")
            rec_res = json.loads(run_cli([
                "record-run", pid, "--name", "case1-target", "--file", str(sample_out),
                "--summary", "半程方案输出", "--workspace", str(ws),
            ], check=True).stdout)
            self.assertEqual(rec_res["evidence_id"], "EV-R1")
            self.assertTrue(rec_res["run_record"].startswith("runs/"))
            self.assertTrue((ws / "projects" / pid / rec_res["run_record"]).is_file())

            # 不存在的 run_record 必须拒绝
            bad_missing = evaluation_draft(["EV-R1"], mode="partial_executed")
            bad_missing["task_benchmarks"]["cases"][0]["run_record"] = "runs/not_exists.md"
            r_miss = run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "ev_miss.json", bad_missing)), "--workspace", str(ws)])
            self.assertNotEqual(r_miss.returncode, 0)
            self.assertIn("不存在", r_miss.stdout)

            # 越界路径必须拒绝
            bad_trav = evaluation_draft(["EV-R1"], mode="partial_executed")
            bad_trav["task_benchmarks"]["cases"][0]["run_record"] = "runs/../state.json"
            r_trav = run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "ev_trav.json", bad_trav)), "--workspace", str(ws)])
            self.assertNotEqual(r_trav.returncode, 0)
            self.assertIn("非法路径", r_trav.stdout)

            # 合法关联后通过
            good_ev = evaluation_draft(["EV-R1"], mode="partial_executed")
            good_ev["task_benchmarks"]["cases"][0]["run_record"] = rec_res["run_record"]
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "ev_ok.json", good_ev)), "--workspace", str(ws)], check=True)

    def test_v41_mechanism_required_and_jargon_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)
            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)

            # schema_version=4.1 缺少 user_guide / profile_id / solution_approach / adoption_verdict 必须拦截
            incomplete = mechanism_draft(["EV-1"])
            incomplete["schema_version"] = "4.1"
            r_inc = run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(write_json(tmp_path / "m_inc.json", incomplete)), "--workspace", str(ws)])
            self.assertNotEqual(r_inc.returncode, 0)
            self.assertIn("user_guide", r_inc.stdout)
            self.assertIn("profile_id", r_inc.stdout)
            self.assertIn("solution_approach", r_inc.stdout)
            self.assertIn("adoption_verdict", r_inc.stdout)

            # 补齐后允许提交，但 user_guide 含黑话和行号应给出 warning
            complete = mechanism_draft(["EV-1"])
            complete["schema_version"] = "4.1"
            complete["profile_id"] = "adapter"
            complete["goal"]["solution_approach"] = "分两步检查并执行清理"
            complete["adoption_verdict"] = {"recommendation": "caution", "headline": "有风险需确认", "reasons": ["存在删除命令"]}
            complete["user_guide"] = {
                "one_liner": "通过 AST 检查 SKILL.md:7 帮你清理目录",
                "simple_flow": [{"title": "检查", "description": "先确认目标路径"}],
                "safety_note": "会删除文件，请先核对目录",
            }
            res = json.loads(run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(write_json(tmp_path / "m_ok.json", complete)), "--workspace", str(ws)], check=True).stdout)
            self.assertTrue(any("user_guide" in w for w in res.get("warnings", [])))

    def test_partial_executed_report_and_verify_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            skill = sample_skill(tmp_path)
            scripts_dir = skill / "scripts"
            scripts_dir.mkdir()
            (scripts_dir / "helper.sh").write_text("#!/usr/bin/env bash\necho ok\n", encoding="utf-8")

            pid = init_quick(skill, ws)
            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence()]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)
            mech = write_json(tmp_path / "mech.json", mechanism_draft(["EV-1"]))
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(mech), "--workspace", str(ws)], check=True)
            rv = write_json(tmp_path / "rv.json", review_draft())
            run_cli(["commit", pid, "--artifact", "review", "--file", str(rv), "--workspace", str(ws)], check=True)

            sample_out = tmp_path / "partial.md"
            sample_out.write_text("# Generated Prompt\n请先列出待删除文件再确认\n", encoding="utf-8")
            rec = json.loads(run_cli([
                "record-run", pid, "--name", "prompt-layer", "--file", str(sample_out), "--workspace", str(ws),
            ], check=True).stdout)

            ev_data = evaluation_draft([rec["evidence_id"]], mode="partial_executed")
            ev_data["testability"] = {
                "tier": "partial_prompt_only",
                "tested_scope": "已实测前置提示词层，外部平台发布预留",
                "external_blockers": ["需要第三方 API 授权"],
                "manual_checklist": ["使用测试账号确认最终发布"],
            }
            ev_data["task_benchmarks"]["cases"][0]["run_record"] = rec["run_record"]
            ev_data["task_benchmarks"]["cases"][0]["external_step_note"] = "第三方提交步骤未执行"
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "eval_p.json", ev_data)), "--workspace", str(ws)], check=True)

            # approve + 修改源码，先不传 --run-record，verify 应诚实标记 static_only 并给出 warning
            run_cli(["approve", pid, "--note", "fix", "--workspace", str(ws)], check=True)
            wc_md = ws / "projects" / pid / "source" / "working-copy" / "SKILL.md"
            wc_md.write_text("---\nname: demo-skill\ndescription: 安全示例技能。不用于生产备份。\n---\n# Demo\n安全列出目录\n", encoding="utf-8")
            # 确保既有 run 文件 mtime 早于 approve（模拟改后尚未重跑）
            old_run = ws / "projects" / pid / rec["run_record"]
            os.utime(old_run, (old_run.stat().st_atime - 60, old_run.stat().st_mtime - 60))

            v_static = json.loads(run_cli(["verify", pid, "--workspace", str(ws)], check=True).stdout)["verify"]
            self.assertEqual(v_static["verification_scope"], "static_only")
            self.assertTrue(v_static["runtime_warning"])

            # 显式关联运行记录后，标记 static_plus_runtime
            v_rt = json.loads(run_cli(["verify", pid, "--run-record", rec["run_record"], "--workspace", str(ws)], check=True).stdout)["verify"]
            self.assertEqual(v_rt["verification_scope"], "static_plus_runtime")

            run_cli(["report", pid, "--workspace", str(ws)], check=True)
            report = (ws / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("半程实测", report)
            self.assertIn("partial_prompt_only", report)
            self.assertIn("需要第三方 API 授权", report)
            self.assertIn("第三方提交步骤未执行", report)
            self.assertIn("static_plus_runtime", report)
            self.assertIn("静态扫描局限", report)
            self.assertIn("helper.sh", report)


    def test_ast_aliases_and_security_hardening(self):
        # 1. Python from-import 与别名导入不得绕过 AST 安全规则
        py_src = (
            "from subprocess import run as exec_cmd\n"
            "from os import system\n"
            "import subprocess as sp\n"
            "import yaml as y\n"
            "exec_cmd('echo hi', shell=True)\n"
            "system('ls')\n"
            "sp.Popen(['rm', '-rf', '/tmp/x'])\n"
            "y.load('a: 1')\n"
        )
        alerts, parsed = _scan_python_ast(py_src, "scripts/demo.py", "script")
        self.assertTrue(parsed)
        rule_ids = {a["rule_id"] for a in alerts}
        self.assertIn("ast_subprocess_shell_true", rule_ids)
        self.assertIn("ast_os_command", rule_ids)
        self.assertIn("ast_dangerous_command", rule_ids)
        self.assertIn("ast_unsafe_yaml", rule_ids)

        # 2. 非 Git 站点路径含 tree/blob 不得误改写为 .git
        non_git = "https://docs.example.com/org/product/tree/v2/guide"
        self.assertEqual(parse_git_source_url(non_git), (non_git, None, None))

        # 3. validate_json_schema 拒绝 NaN / Infinity
        nan_errs = validate_json_schema({"x": float("nan")}, {"type": "object", "properties": {"x": {"type": "number"}}})
        self.assertTrue(any("非有限" in e for e in nan_errs))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            # 4. ZIP 反斜杠路径穿越必须被拦截
            bs_zip = tmp_path / "bs.zip"
            with zipfile.ZipFile(bs_zip, "w") as zf:
                zf.writestr("..\\evil.txt", "x")
            with self.assertRaises(ValueError):
                safe_extract_zip(bs_zip, tmp_path / "out_bs")

            # 5. compute_dir_hash 必须能检测 snapshot 新增符号链接
            snap = tmp_path / "snap"
            snap.mkdir()
            (snap / "a.txt").write_text("ok", encoding="utf-8")
            h1 = compute_dir_hash(snap)
            (snap / "evil_link").symlink_to(tmp_path / "bs.zip")
            h2 = compute_dir_hash(snap)
            self.assertNotEqual(h1, h2)

            # 6. BOM SKILL.md 必须能正常解析 frontmatter
            bom_skill = tmp_path / "bom-skill"
            bom_skill.mkdir()
            (bom_skill / "SKILL.md").write_bytes(
                codecs.BOM_UTF8 + "---\nname: bom-demo\ndescription: 带 BOM 的示例技能。不用于生产。\n---\n# Hi\n".encode("utf-8")
            )
            ws = tmp_path / "ws"
            pid = init_quick(bom_skill, ws)
            static = json.loads((ws / "projects" / pid / "artifacts" / "01_static.json").read_text(encoding="utf-8"))
            self.assertEqual(static["frontmatter"].get("name"), "bom-demo")
            self.assertTrue(static["frontmatter_audit"]["has_negative_boundary"])

    def test_record_run_stage_integrity_and_deep_honesty_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_level(sample_skill(tmp_path), ws, "deep")

            # 1. 在 commit evidence 之前先跑 record-run，不得把 stages.evidence 提前标为 completed
            out_file = tmp_path / "run_out.md"
            out_file.write_text("# runtime output\nok\n", encoding="utf-8")
            run_cli(["record-run", pid, "--name", "early-run", "--file", str(out_file), "--workspace", str(ws)], check=True)
            st = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(st["stages"]["evidence"]["status"], "pending")

            # 补齐 source evidence 与 mechanism 后验证 deep 门禁
            ev_data = evidence_draft([source_evidence()])
            existing_ev = json.loads((ws / "projects" / pid / "artifacts" / "02_evidence.json").read_text(encoding="utf-8"))
            ev_data["evidence"].extend(existing_ev["evidence"])
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(write_json(tmp_path / "ev.json", ev_data)), "--workspace", str(ws)], check=True)
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(write_json(tmp_path / "m.json", mechanism_draft(["EV-1"]))), "--workspace", str(ws)], check=True)

            # deep 级未标 external_gated 且同时 simulated + not_assessed 必须拒绝
            sim_eval = evaluation_draft(["EV-1"], mode="simulated", rt_status="not_assessed")
            r_deep_bad = run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "e_bad.json", sim_eval)), "--workspace", str(ws)])
            self.assertNotEqual(r_deep_bad.returncode, 0)
            self.assertIn("analysis_level=deep", r_deep_bad.stdout)

            # 显式标为 external_gated 则诚实放行（不逼迫造假实测）
            gated_eval = evaluation_draft(["EV-1"], mode="simulated", rt_status="not_assessed")
            gated_eval["testability"] = {
                "tier": "external_gated",
                "tested_scope": "依赖第三方 OAuth 授权，仅做静态分析",
                "external_blockers": ["缺少 OAuth 凭证"],
                "manual_checklist": ["接入测试账号后手工验证"],
            }
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "e_ok.json", gated_eval)), "--workspace", str(ws)], check=True)

    def test_verify_ignores_reset_mtime_via_events_log(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            pid = init_quick(sample_skill(tmp_path), ws)
            out_file = tmp_path / "old.md"
            out_file.write_text("# old run\n", encoding="utf-8")
            rec = json.loads(run_cli(["record-run", pid, "--name", "before-approve", "--file", str(out_file), "--workspace", str(ws)], check=True).stdout)

            # approve 晚于 record-run 事件发生，但故意把文件 mtime 拨到未来模拟拷盘重置
            import time
            time.sleep(0.05)
            run_cli(["approve", pid, "--note", "fix", "--workspace", str(ws)], check=True)
            wc_md = ws / "projects" / pid / "source" / "working-copy" / "SKILL.md"
            wc_md.write_text("---\nname: demo-skill\ndescription: 安全示例技能。不用于生产备份。\n---\n# Demo\n安全列出目录\n", encoding="utf-8")
            old_run_path = ws / "projects" / pid / rec["run_record"]
            future = time.time() + 3600
            os.utime(old_run_path, (future, future))

            ver = json.loads(run_cli(["verify", pid, "--workspace", str(ws)], check=True).stdout)["verify"]
            self.assertEqual(ver["verification_scope"], "static_only")
            self.assertTrue(ver["runtime_warning"])

    def test_verdict_evaluation_calibration_and_optional_ecosystem(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws = tmp_path / "ws"
            skill = tmp_path / "clean-skill"
            skill.mkdir()
            (skill / "SKILL.md").write_text(
                "---\nname: clean-skill\ndescription: 安全地整理 Markdown 标题层级。不用于代码重构。\n---\n# Clean\n列出并检查标题层级。\n",
                encoding="utf-8",
            )
            pid = init_quick(skill, ws)

            ev = write_json(tmp_path / "ev.json", evidence_draft([source_evidence(locator="SKILL.md:5")]))
            run_cli(["commit", pid, "--artifact", "evidence", "--file", str(ev), "--workspace", str(ws)], check=True)

            mech_data = mechanism_draft(["EV-1"])
            mech_data["verdict_quadrant"] = "high_value_core"
            mech_data["adoption_verdict"] = {
                "recommendation": "adopt",
                "headline": "结构清晰",
                "reasons": ["无高危操作"],
            }
            run_cli(["commit", pid, "--artifact", "mechanism", "--file", str(write_json(tmp_path / "m.json", mech_data)), "--workspace", str(ws)], check=True)

            clean_rv = {
                "schema_version": "4.0",
                "perspectives_used": ["security_boundary", "trigger_routing"],
                "coverage": {"files_reviewed": ["SKILL.md"], "not_reviewed": [], "limitations": "测试夹具"},
                "dimension_scores": [
                    {"dimension": "trigger_routing", "status": "pass", "score": 5, "rationale": "边界清晰"},
                    {"dimension": "security_boundary", "status": "pass", "score": 5, "rationale": "无危险命令"},
                ],
                "issues": [],
            }
            run_cli(["commit", pid, "--artifact", "review", "--file", str(write_json(tmp_path / "rv.json", clean_rv)), "--workspace", str(ws)], check=True)

            # 1. 尚无 evaluation 时，即便静态干净也不能给 adopt，必须封顶 caution
            st_no_eval = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(st_no_eval["adoption_verdict"]["recommendation"], "caution")

            # 2. 不含 ecosystem 的 simulated evaluation 可通过 schema，但仍封顶 caution
            sim_eval = evaluation_draft(["EV-1"], mode="simulated", rt_status="not_assessed")
            sim_eval.pop("ecosystem", None)
            sim_eval["value_gain"] = "unverified"
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "e_sim.json", sim_eval)), "--workspace", str(ws)], check=True)
            st_sim = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(st_sim["adoption_verdict"]["recommendation"], "caution")
            self.assertEqual(st_sim["adoption_verdict"]["value_gain"], "unverified")

            # 3. value_gain=regression 时强制降为 hold
            out_file = tmp_path / "run.md"
            out_file.write_text("# Output\n结果\n", encoding="utf-8")
            rec = json.loads(run_cli(["record-run", pid, "--name", "prompt-check", "--file", str(out_file), "--workspace", str(ws)], check=True).stdout)

            reg_eval = evaluation_draft([rec["evidence_id"]], mode="partial_executed", rt_status="not_assessed")
            reg_eval.pop("ecosystem", None)
            reg_eval["value_gain"] = "regression"
            reg_eval["task_benchmarks"]["cases"][0]["run_record"] = rec["run_record"]
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "e_reg.json", reg_eval)), "--workspace", str(ws)], check=True)
            st_reg = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(st_reg["adoption_verdict"]["recommendation"], "hold")
            self.assertEqual(st_reg["adoption_verdict"]["value_gain"], "regression")

            # 4. partial_executed + significant_gain 且静态干净 -> 允许 adopt，报告显示 value_gain 与精简生态提示
            good_eval = evaluation_draft([rec["evidence_id"]], mode="partial_executed", rt_status="not_assessed")
            good_eval.pop("ecosystem", None)
            good_eval["value_gain"] = "significant_gain"
            good_eval["task_benchmarks"]["cases"][0]["run_record"] = rec["run_record"]
            run_cli(["commit", pid, "--artifact", "evaluation", "--file", str(write_json(tmp_path / "e_good.json", good_eval)), "--workspace", str(ws)], check=True)
            st_good = json.loads(run_cli(["status", pid, "--workspace", str(ws)], check=True).stdout)
            self.assertEqual(st_good["adoption_verdict"]["recommendation"], "adopt")
            self.assertEqual(st_good["adoption_verdict"]["value_gain"], "significant_gain")

            run_cli(["report", pid, "--workspace", str(ws)], check=True)
            report = (ws / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("significant_gain", report)
            self.assertIn("单 Skill 闭环分析，未启用同域生态对比。", report)


if __name__ == "__main__":
    unittest.main()
