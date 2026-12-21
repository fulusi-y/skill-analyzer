import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from core import build_inventory, run_static_scan  # noqa: E402


class TestInventoryAndAst(unittest.TestCase):
    def test_layered_token_budget_and_orphan_detection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "references").mkdir()
            (root / "scripts").mkdir()
            (root / "docs").mkdir()
            (root / "SKILL.md").write_text(
                "---\nname: sample\ndescription: 用于示例路由。不用于其他任务。\n---\n"
                "[guide](references/used.md)\n[broken](references/missing.md)\n"
                "请运行 `scripts/used.py`。\n",
                encoding="utf-8",
            )
            (root / "references" / "used.md").write_text("# Used\n", encoding="utf-8")
            (root / "references" / "orphan.md").write_text("# Unused reference\n", encoding="utf-8")
            (root / "scripts" / "viewer").mkdir()
            (root / "scripts" / "viewer" / "app.js").write_text("console.log('ui')\n", encoding="utf-8")
            (root / "scripts" / "used.py").write_text("from helper_mod import ok\nprint(ok())\n", encoding="utf-8")
            (root / "scripts" / "helper_mod.py").write_text("def ok():\n    return 'ok'\n", encoding="utf-8")
            (root / "scripts" / "orphan.py").write_text("print('orphan')\n", encoding="utf-8")
            # 大体积 docs 不应触发入口 SKILL.md 臃肿告警
            (root / "docs" / "big.md").write_text("x" * 15000, encoding="utf-8")

            inv = build_inventory(root)
            static = run_static_scan(root)

            self.assertEqual(inv["file_count"], 8)
            self.assertEqual(len(inv["broken_references"]), 1)
            self.assertEqual(inv["broken_references"][0]["target"], "references/missing.md")
            # helper_mod.py 被 scripts/used.py 导入，不应误报为孤立文件；viewer/app.js 应归为 asset
            self.assertEqual(sorted(inv["orphan_references"]), ["references/orphan.md", "scripts/orphan.py"])
            roles = {f["path"]: f["role"] for f in inv["files"]}
            self.assertEqual(roles["scripts/viewer/app.js"], "asset")

            tb = static["token_budget"]
            self.assertLess(tb["entry_tokens"], 2500)
            self.assertGreater(tb["assets_tokens"], 0)
            self.assertGreater(tb["non_runtime_tokens"], 4000)
            self.assertFalse(static["bloat_warning"])

    def test_python_ast_scanner_distinguishes_calls_from_comments(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "scripts").mkdir()
            (root / "SKILL.md").write_text("---\nname: ast-test\ndescription: 测试 AST 安全检查\n---\n# Test\n", encoding="utf-8")
            (root / "scripts" / "helper.py").write_text(
                "import subprocess\n"
                "# subprocess.run('ls', shell=True)\n"
                "note = 'eval(123) and rm -rf /tmp/fake are only string literals'\n"
                "subprocess.run('echo hi', shell=True)\n"
                "eval('1+1')\n"
                "subprocess.run(['rm', '-rf', '/tmp/x'])\n",
                encoding="utf-8",
            )
            static = run_static_scan(root)
            alerts = static["security_alerts"]
            ast_rules = [(a["rule_id"], a["line"], a["detection_method"]) for a in alerts]
            self.assertIn(("ast_subprocess_shell_true", 4, "ast"), ast_rules)
            self.assertIn(("ast_dynamic_exec", 5, "ast"), ast_rules)
            self.assertIn(("ast_dangerous_command", 6, "ast"), ast_rules)
            # 第 2 行注释与第 3 行字符串不应被误报为真实调用
            self.assertFalse(any(a["line"] in {2, 3} for a in alerts))

    def test_monorepo_skill_root_and_mjs_support(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "site").mkdir()
            (root / "site" / "landing.js").write_text("console.log('site');\n", encoding="utf-8")
            pkg = root / "skills" / "demo"
            (pkg / "references" / "themes").mkdir(parents=True)
            (pkg / "scripts").mkdir()
            (pkg / "SKILL.md").write_text(
                "---\nname: demo\ndescription: 设计 Skill。不用于已有代码。\n---\n"
                "Load `references/themes/<slug>.md` and `extra.md`.\n"
                "Run `node scripts/lint.mjs`.\n",
                encoding="utf-8",
            )
            (pkg / "references" / "extra.md").write_text("# Extra\n", encoding="utf-8")
            (pkg / "references" / "themes" / "coral.md").write_text("# Coral\n", encoding="utf-8")
            (pkg / "references" / "themes" / "coral.jpg").write_bytes(b"jpg")
            (pkg / "scripts" / "lint.mjs").write_text(
                "import { execFileSync } from 'node:child_process';\n"
                "const m = /abc/.exec('abc');\n"
                "await import(new URL('./helper.mjs', import.meta.url).href);\n"
                "console.log(m, execFileSync);\n",
                encoding="utf-8",
            )
            (pkg / "scripts" / "helper.mjs").write_text("export const x = 1;\n", encoding="utf-8")
            (pkg / "scripts" / "lint.test.mjs").write_text("console.log('test');\n", encoding="utf-8")
            (pkg / "scripts" / "photos.json").write_text('{"items": []}\n', encoding="utf-8")

            inv = build_inventory(root)
            static = run_static_scan(root)
            roles = {f["path"]: f["role"] for f in inv["files"]}
            self.assertEqual(roles["site/landing.js"], "other")
            self.assertEqual(roles["skills/demo/scripts/lint.mjs"], "script")
            self.assertEqual(roles["skills/demo/scripts/lint.test.mjs"], "test")
            self.assertEqual(roles["skills/demo/scripts/photos.json"], "asset")
            self.assertEqual(roles["skills/demo/references/themes/coral.jpg"], "asset")
            self.assertEqual(inv["orphan_references"], [])
            self.assertGreater(inv["token_budget"]["scripts_tokens"], 0)
            rules = [a["rule_id"] for a in static["security_alerts"]]
            self.assertNotIn("dynamic_exec", rules)
            self.assertIn("node_child_process", rules)

    def test_cjk_token_estimation_accuracy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 3200 个中文字符在主流分词器中约 2,700+ tokens，必须如实触发入口超标预警
            (root / "SKILL.md").write_text(
                "---\nname: cjk-heavy\ndescription: 中文长指令测试。不用于其他用途。\n---\n"
                + ("人像摄影抓拍自然光影构图" * 320),
                encoding="utf-8",
            )
            static = run_static_scan(root)
            entry_tokens = static["token_budget"]["entry_tokens"]
            self.assertGreater(entry_tokens, 2500)
            self.assertTrue(static["bloat_warning"])


if __name__ == "__main__":
    unittest.main()
