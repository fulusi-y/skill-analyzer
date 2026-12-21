#!/usr/bin/env python3
"""Skill Analyzer v4.0 端到端冒烟测试"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

CLI = Path(__file__).resolve().parent.parent / "scripts" / "cli.py"


class TestSkillAnalyzerE2E(unittest.TestCase):
    def test_full_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ws_dir = tmp_path / "ws"
            sample_skill = tmp_path / "demo-skill"
            sample_skill.mkdir()
            (sample_skill / "SKILL.md").write_text(
                "---\nname: demo-skill\ndescription: 示例清理技能。不用于生产环境。\n---\n# Demo\n执行 rm -rf /tmp/test\n",
                encoding="utf-8",
            )

            # 1. init (quick -> evidence, mechanism, review)
            r = subprocess.run(
                [sys.executable, str(CLI), "init", str(sample_skill), "--level", "quick", "--workspace", str(ws_dir)],
                check=True, capture_output=True, text=True,
            )
            init_out = json.loads(r.stdout)
            pid = init_out["project_id"]
            self.assertEqual(init_out["static_summary"]["security_alerts"], 1)
            self.assertEqual(init_out["required_stages"], ["evidence", "mechanism", "review"])

            # 2. evidence -> mechanism -> review
            good_ev = tmp_path / "evidence.json"
            good_ev.write_text(json.dumps({
                "schema_version": "4.0",
                "evidence": [{
                    "evidence_id": "EV-1",
                    "kind": "source",
                    "locator": "SKILL.md:7",
                    "excerpt_or_observation": "执行 rm -rf /tmp/test",
                    "collected_at": "2026-01-01T00:00:00Z",
                    "confidence": "high",
                }],
            }, ensure_ascii=False), encoding="utf-8")
            subprocess.run([sys.executable, str(CLI), "commit", pid, "--artifact", "evidence", "--file", str(good_ev), "--workspace", str(ws_dir)], check=True, capture_output=True)

            bad_draft = tmp_path / "bad.json"
            bad_draft.write_text(json.dumps({"schema_version": "4.0"}), encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(CLI), "commit", pid, "--artifact", "mechanism", "--file", str(bad_draft), "--workspace", str(ws_dir)], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            good_mech = tmp_path / "mech.json"
            good_mech.write_text(json.dumps({
                "schema_version": "4.0",
                "evidence_ids": ["EV-1"],
                "domain": "devops_infra",
                "sub_domain": "清理脚本",
                "skill_archetype": "instructional",
                "summary": "示例清理技能",
                "goal": {
                    "core_problem": "清理临时文件",
                    "target_users": "开发者",
                    "success_criteria": "目录清空",
                    "in_scope": ["清理"],
                    "out_of_scope": ["备份"],
                },
                "trigger_audit": {
                    "description_clarity": "precise",
                    "positive_triggers": ["清理临时目录"],
                    "negative_boundaries": ["不用于生产环境"],
                    "false_trigger_risks": "需核对目标路径",
                },
                "context_design": {"progressive_disclosure": "none", "core_approach": "直接命令", "unverified_assumptions": []},
                "verdict_quadrant": "high_risk",
                "workflow": {"nodes": [{"id": "n1", "label": "执行删除", "node_type": "tool_call", "source_ref": "SKILL.md:7"}], "edges": []},
                "state_model": {"persistence_mechanism": "none", "risk_notes": "无状态"},
                "tools": [{"name": "bash", "purpose": "删除文件", "has_error_fallback": False}],
                "key_locations": [{"role": "危险命令", "file_path": "SKILL.md", "line_start": 7, "description": "rm -rf"}],
            }, ensure_ascii=False), encoding="utf-8")
            subprocess.run([sys.executable, str(CLI), "commit", pid, "--artifact", "mechanism", "--file", str(good_mech), "--workspace", str(ws_dir)], check=True, capture_output=True)

            good_review = tmp_path / "review.json"
            good_review.write_text(json.dumps({
                "schema_version": "4.0",
                "perspectives_used": ["security_boundary", "control_flow"],
                "coverage": {"files_reviewed": ["SKILL.md"], "not_reviewed": [], "limitations": "测试夹具"},
                "dimension_scores": [
                    {"dimension": "security_boundary", "status": "fail", "score": 1, "rationale": "存在 rm -rf"}
                ],
                "issues": [{
                    "id": "ISSUE-1", "title": "危险删除命令", "severity": "P0",
                    "conclusion_type": "confirmed_issue", "category": "security",
                    "file_path": "SKILL.md", "line_start": 7,
                    "evidence": "SKILL.md:7 直接执行 rm -rf",
                    "evidence_ids": ["EV-1"],
                    "recommendation": "改为受控删除",
                }],
            }, ensure_ascii=False), encoding="utf-8")
            subprocess.run([sys.executable, str(CLI), "commit", pid, "--artifact", "review", "--file", str(good_review), "--workspace", str(ws_dir)], check=True, capture_output=True)

            # 3. approve + modify working-copy + diff + verify + report + list
            subprocess.run([sys.executable, str(CLI), "approve", pid, "--note", "同意修复", "--workspace", str(ws_dir)], check=True, capture_output=True)

            wc_md = ws_dir / "projects" / pid / "source" / "working-copy" / "SKILL.md"
            wc_md.write_text("---\nname: demo-skill\ndescription: 安全示例技能。不用于生产环境。\n---\n# Demo\n安全列出目录\n", encoding="utf-8")

            subprocess.run([sys.executable, str(CLI), "diff", pid, "--workspace", str(ws_dir)], check=True, capture_output=True)
            r_ver = subprocess.run([sys.executable, str(CLI), "verify", pid, "--workspace", str(ws_dir)], check=True, capture_output=True, text=True)
            verify_out = json.loads(r_ver.stdout)["verify"]
            self.assertEqual(verify_out["security_alerts_delta"], -1)
            self.assertIn("entry_tokens_delta", verify_out)
            self.assertTrue((ws_dir / "projects" / pid / "artifacts" / "07_verify.json").exists())

            subprocess.run([sys.executable, str(CLI), "report", pid, "--workspace", str(ws_dir)], check=True, capture_output=True)
            report_text = (ws_dir / "projects" / pid / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("## 1. 领域归类、形态定位与触发路由审计", report_text)
            self.assertIn("## 8. 证据登记索引与报告完整性边界", report_text)

            r_list = subprocess.run([sys.executable, str(CLI), "list", "--domain", "devops_infra", "--workspace", str(ws_dir)], check=True, capture_output=True, text=True)
            self.assertEqual(json.loads(r_list.stdout)["count"], 1)


if __name__ == "__main__":
    unittest.main()
