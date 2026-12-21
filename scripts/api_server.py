#!/usr/bin/env python3
"""
Python API & Static Bridge for Skill Analyzer Workbench.
Reuses skills/skill-analyzer/scripts/core.py directly without duplicating logic.
In development, runs alongside Vite (/api proxied from :3000 to :8765).
In production/standalone mode, serves built React assets (--static-dir dist) + /api/*.
"""

import argparse
import json
import mimetypes
import subprocess
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
SKILL_SCRIPTS = REPO_ROOT / "skills" / "skill-analyzer" / "scripts"
if not SKILL_SCRIPTS.exists():
    SKILL_SCRIPTS = REPO_ROOT / ".agents" / "skills" / "skill-analyzer" / "scripts"

sys.path.insert(0, str(SKILL_SCRIPTS))
from core import ARTIFACT_MAP, compute_dir_hash, read_json, resolve_workspace  # noqa: E402

CLI_PATH = SKILL_SCRIPTS / "cli.py"
MAX_BODY_BYTES = 1024 * 1024


def _valid_project_id(project_id: str) -> bool:
    return bool(project_id) and project_id not in {".", ".."} and "/" not in project_id and "\\" not in project_id


def _resolve_project_dir(workspace_dir: Path, project_id: str) -> Optional[Path]:
    if not _valid_project_id(project_id):
        return None
    projects_root = (workspace_dir / "projects").resolve()
    pdir = (projects_root / project_id).resolve()
    if pdir.parent != projects_root or not pdir.is_dir():
        return None
    return pdir


def _read_events(project_dir: Path) -> List[Dict[str, Any]]:
    events_file = project_dir / "events.jsonl"
    if not events_file.is_file():
        return []
    items: List[Dict[str, Any]] = []
    for line in events_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        raw = line.strip()
        if not raw:
            continue
        try:
            items.append(json.loads(raw))
        except json.JSONDecodeError:
            continue
    return items


def _read_runs(project_dir: Path) -> List[Dict[str, Any]]:
    runs_dir = (project_dir / "runs").resolve()
    if not runs_dir.is_dir():
        return []
    records: List[Dict[str, Any]] = []
    for fpath in sorted(runs_dir.rglob("*")):
        if fpath.is_symlink() or not fpath.is_file():
            continue
        rel = fpath.relative_to(project_dir).as_posix()
        size = fpath.stat().st_size
        preview = ""
        if size <= 128 * 1024:
            preview = fpath.read_text(encoding="utf-8", errors="ignore")
        records.append({
            "path": rel,
            "size_bytes": size,
            "preview": preview,
        })
    return records


def _run_cli(workspace_dir: Path, args: List[str]) -> Dict[str, Any]:
    cmd = [sys.executable, str(CLI_PATH), *args, "--workspace", str(workspace_dir)]
    proc = subprocess.run(cmd, cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=120)
    stdout = proc.stdout.strip()
    stderr = proc.stderr.strip()
    parsed: Any = None
    if stdout:
        try:
            parsed = json.loads(stdout)
        except json.JSONDecodeError:
            parsed = {"raw": stdout}
    return {
        "returncode": proc.returncode,
        "data": parsed,
        "stdout": stdout,
        "stderr": stderr,
    }


def make_handler(workspace_dir: Path, static_dir: Optional[Path]):
    static_resolved = static_dir.resolve() if static_dir and static_dir.is_dir() else None

    class WorkbenchHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def _send_json(self, data: Any, status: int = 200) -> None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _read_json_body(self) -> Dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length <= 0 or length > MAX_BODY_BYTES:
                raise ValueError("Invalid request body length")
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError("JSON body must be an object")
            return data

        def _serve_static(self, req_path: str) -> bool:
            if not static_resolved:
                return False
            clean = req_path.lstrip("/") or "index.html"
            candidate = (static_resolved / clean).resolve()
            if not candidate.is_relative_to(static_resolved) or not candidate.is_file():
                candidate = (static_resolved / "index.html").resolve()
                if not candidate.is_file():
                    return False
            ctype, _ = mimetypes.guess_type(str(candidate))
            body = candidate.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ctype or "application/octet-stream")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)
            return True

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            if path == "/api/health":
                self._send_json({"ok": True, "workspace": str(workspace_dir)})
                return

            if path == "/api/workspace":
                ws = resolve_workspace(str(workspace_dir))
                ws_file = ws / "workspace.json"
                data = read_json(ws_file) if ws_file.is_file() else {"domains": {}, "projects": {}}
                data["workspace_path"] = str(ws)
                try:
                    rel_ws = ws.relative_to(REPO_ROOT).as_posix()
                    data["workspace_display"] = f"./{rel_ws}" if rel_ws != "." else "."
                except ValueError:
                    data["workspace_display"] = str(ws)
                self._send_json(data)
                return

            if path.startswith("/api/project/") and path.endswith("/source"):
                project_id = path[len("/api/project/") : -len("/source")].strip("/")
                pdir = _resolve_project_dir(workspace_dir, project_id)
                if not pdir:
                    self._send_json({"error": "Project not found"}, 404)
                    return
                qs = urllib.parse.parse_qs(parsed.query)
                rel_path = qs.get("path", [""])[0]
                snap_dir = (pdir / "source" / "snapshot").resolve()
                target = (snap_dir / rel_path).resolve()
                if target == snap_dir or not target.is_relative_to(snap_dir) or not target.is_file():
                    self._send_json({"error": "Invalid or missing source file"}, 404)
                    return
                self._send_json({
                    "path": rel_path,
                    "content": target.read_text(encoding="utf-8", errors="ignore"),
                })
                return

            if path.startswith("/api/project/") and not path.endswith("/source"):
                project_id = path[len("/api/project/") :].strip("/")
                pdir = _resolve_project_dir(workspace_dir, project_id)
                if not pdir:
                    self._send_json({"error": "Project not found"}, 404)
                    return

                state_file = pdir / "state.json"
                if not state_file.is_file():
                    self._send_json({"error": "Project state missing"}, 404)
                    return
                state = read_json(state_file)
                snap_dir = pdir / "source" / "snapshot"
                expected_hash = state.get("source_meta", {}).get("snapshot_hash")
                snapshot_intact = None
                if expected_hash and snap_dir.is_dir():
                    try:
                        snapshot_intact = compute_dir_hash(snap_dir) == expected_hash
                    except OSError:
                        snapshot_intact = None

                artifacts: Dict[str, Any] = {}
                for key, (fname, _) in ARTIFACT_MAP.items():
                    fpath = pdir / "artifacts" / fname
                    artifacts[key] = read_json(fpath) if fpath.is_file() else None

                patch_file = pdir / "changes" / "fix.patch"
                report_file = pdir / "report" / "FINAL_REPORT.md"
                self._send_json({
                    "state": state,
                    "snapshot_intact": snapshot_intact,
                    "artifacts": artifacts,
                    "patch": patch_file.read_text(encoding="utf-8") if patch_file.is_file() else None,
                    "report": report_file.read_text(encoding="utf-8") if report_file.is_file() else None,
                    "events": _read_events(pdir),
                    "runs": _read_runs(pdir),
                })
                return

            if not path.startswith("/api/") and self._serve_static(path):
                return

            self._send_json({"error": "Not found"}, 404)

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            try:
                body = self._read_json_body() if int(self.headers.get("Content-Length", "0") or "0") > 0 else {}
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, 400)
                return

            if path == "/api/projects/init":
                source = str(body.get("source") or "").strip()
                level = str(body.get("level") or "standard").strip()
                if not source:
                    self._send_json({"error": "source 不能为空"}, 400)
                    return
                if level not in {"quick", "standard", "deep"}:
                    self._send_json({"error": "level 必须是 quick / standard / deep"}, 400)
                    return
                try:
                    res = _run_cli(workspace_dir, ["init", source, "--level", level])
                except subprocess.TimeoutExpired:
                    self._send_json({"error": "导入超时（请检查路径或网络）"}, 504)
                    return
                if res["returncode"] != 0:
                    self._send_json({"error": res["stderr"] or res["stdout"] or "导入失败"}, 400)
                    return
                self._send_json(res["data"] or {"status": "ok"}, 201)
                return

            if path.startswith("/api/project/") and path.endswith("/inventory"):
                project_id = path[len("/api/project/") : -len("/inventory")].strip("/")
                if not _resolve_project_dir(workspace_dir, project_id):
                    self._send_json({"error": "Project not found"}, 404)
                    return
                res = _run_cli(workspace_dir, ["inventory", project_id])
                if res["returncode"] != 0:
                    self._send_json({"error": res["stderr"] or res["stdout"]}, 400)
                    return
                self._send_json(res["data"] or {"status": "ok"})
                return

            if path.startswith("/api/project/") and path.endswith("/report"):
                project_id = path[len("/api/project/") : -len("/report")].strip("/")
                if not _resolve_project_dir(workspace_dir, project_id):
                    self._send_json({"error": "Project not found"}, 404)
                    return
                args = ["report", project_id]
                if body.get("draft"):
                    args.append("--draft")
                res = _run_cli(workspace_dir, args)
                if res["returncode"] != 0:
                    self._send_json({"error": res["data"] or res["stderr"] or res["stdout"]}, 400)
                    return
                self._send_json(res["data"] or {"status": "ok"})
                return

            if path.startswith("/api/project/") and path.endswith("/approve"):
                project_id = path[len("/api/project/") : -len("/approve")].strip("/")
                if not _resolve_project_dir(workspace_dir, project_id):
                    self._send_json({"error": "Project not found"}, 404)
                    return
                note = str(body.get("note") or "approved via workbench").strip()
                res = _run_cli(workspace_dir, ["approve", project_id, "--note", note])
                if res["returncode"] != 0:
                    self._send_json({"error": res["stderr"] or res["stdout"]}, 400)
                    return
                self._send_json(res["data"] or {"status": "ok"})
                return

            self._send_json({"error": "Not found"}, 404)

    return WorkbenchHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Skill Analyzer Workbench Python API Server")
    parser.add_argument("--workspace", help="Path to .skill-analyzer-workspace")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--static-dir", help="Optional built dist/ directory for standalone serving")
    args = parser.parse_args()

    ws = resolve_workspace(args.workspace)
    static_dir = Path(args.static_dir).resolve() if args.static_dir else None
    server = ThreadingHTTPServer((args.host, args.port), make_handler(ws, static_dir))
    print(f"[Skill Analyzer Python API] http://{args.host}:{args.port} (workspace: {ws})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
