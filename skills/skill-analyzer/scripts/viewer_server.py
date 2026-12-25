#!/usr/bin/env python3
"""
Skill Analyzer v4.1.0 本地轻量 Web Viewer 服务（纯 Python 标准库）
只读暴露工作区 JSON、快照源码、runs/ 实测记录、Diff 补丁与终稿报告。
"""

import json
import os
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from core import ARTIFACT_MAP, compute_dir_hash, read_json

VIEWER_DIR = Path(__file__).resolve().parent / "viewer"
VIEWER_HTML = VIEWER_DIR / "index.html"
VIEWER_ASSETS = {
    "/app.css": ("app.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
)


def start_viewer_server(workspace_dir: Path, port: int = 8765, open_browser: bool = True) -> None:
    class Handler(BaseHTTPRequestHandler):
        def _send_json(self, data, status=200):
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            if path in ("/", "/index.html"):
                html = VIEWER_HTML.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("Content-Security-Policy", CSP)
                self.end_headers()
                self.wfile.write(html)
                return

            if path in VIEWER_ASSETS:
                filename, content_type = VIEWER_ASSETS[path]
                asset = (VIEWER_DIR / filename).resolve()
                if asset.parent != VIEWER_DIR.resolve() or not asset.is_file():
                    self._send_json({"error": "Asset not found"}, 404)
                    return
                body = asset.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
                return

            if path == "/api/workspace":
                ws_file = workspace_dir / "workspace.json"
                data = read_json(ws_file) if ws_file.exists() else {"domains": {}, "projects": {}}
                data["workspace_path"] = str(workspace_dir)
                self._send_json(data)
                return

            if path.startswith("/api/project/") and not path.endswith("/source") and not path.endswith("/run"):
                project_id = path.split("/api/project/")[1].strip("/")
                if not project_id or project_id in {".", ".."} or "/" in project_id or "\\" in project_id:
                    self._send_json({"error": "Invalid project id"}, 400)
                    return
                projects_root = (workspace_dir / "projects").resolve()
                pdir = (projects_root / project_id).resolve()
                if pdir.parent != projects_root:
                    self._send_json({"error": "Invalid project path"}, 400)
                    return
                if not pdir.exists():
                    self._send_json({"error": "Project not found"}, 404)
                    return

                state = read_json(pdir / "state.json")
                snapshot_dir = pdir / "source" / "snapshot"
                expected_hash = state.get("source_meta", {}).get("snapshot_hash")
                snapshot_intact = None
                if expected_hash:
                    try:
                        snapshot_intact = compute_dir_hash(snapshot_dir) == expected_hash
                    except OSError:
                        snapshot_intact = None
                runs_dir = (pdir / "runs").resolve()
                runs_list = []
                if runs_dir.is_dir():
                    for f in sorted(runs_dir.rglob("*")):
                        if f.is_symlink() or not f.is_file():
                            continue
                        resolved_f = f.resolve()
                        if resolved_f.is_relative_to(runs_dir):
                            runs_list.append(f"runs/{f.relative_to(runs_dir).as_posix()}")
                payload = {
                    "state": state,
                    "snapshot_intact": snapshot_intact,
                    "artifacts": {},
                    "runs": runs_list,
                    "patch": (pdir / "changes" / "fix.patch").read_text(encoding="utf-8") if (pdir / "changes" / "fix.patch").exists() else None,
                    "report": (pdir / "report" / "FINAL_REPORT.md").read_text(encoding="utf-8") if (pdir / "report" / "FINAL_REPORT.md").exists() else None,
                }
                for key, (fname, _) in ARTIFACT_MAP.items():
                    fpath = pdir / "artifacts" / fname
                    payload["artifacts"][key] = read_json(fpath) if fpath.exists() else None
                self._send_json(payload)
                return

            if path.startswith("/api/project/") and path.endswith("/source"):
                project_id = path.split("/api/project/")[1].replace("/source", "").strip("/")
                qs = urllib.parse.parse_qs(parsed.query)
                rel_path = qs.get("path", [""])[0]
                if not project_id or project_id in {".", ".."} or "/" in project_id or "\\" in project_id:
                    self._send_json({"error": "Invalid project id"}, 400)
                    return
                projects_root = (workspace_dir / "projects").resolve()
                project_dir = (projects_root / project_id).resolve()
                if project_dir.parent != projects_root:
                    self._send_json({"error": "Invalid project path"}, 400)
                    return
                snap_dir = (project_dir / "source" / "snapshot").resolve()
                target = (snap_dir / rel_path).resolve()

                if target == snap_dir or not target.is_relative_to(snap_dir) or not target.is_file():
                    self._send_json({"error": "Invalid or missing source file"}, 404)
                    return
                self._send_json({"path": rel_path, "content": target.read_text(encoding="utf-8", errors="ignore")})
                return

            if path.startswith("/api/project/") and path.endswith("/run"):
                project_id = path.split("/api/project/")[1].removesuffix("/run").strip("/")
                qs = urllib.parse.parse_qs(parsed.query)
                rel_path = qs.get("path", [""])[0]
                if not project_id or project_id in {".", ".."} or "/" in project_id or "\\" in project_id:
                    self._send_json({"error": "Invalid project id"}, 400)
                    return
                projects_root = (workspace_dir / "projects").resolve()
                project_dir = (projects_root / project_id).resolve()
                if project_dir.parent != projects_root:
                    self._send_json({"error": "Invalid project path"}, 400)
                    return
                runs_dir = (project_dir / "runs").resolve()
                if not rel_path.startswith("runs/") or "\\" in rel_path:
                    self._send_json({"error": "Invalid run record path"}, 400)
                    return
                target = (project_dir / rel_path).resolve()
                if target == runs_dir or not target.is_relative_to(runs_dir) or not target.is_file():
                    self._send_json({"error": "Invalid or missing run record"}, 404)
                    return
                self._send_json({"path": rel_path, "content": target.read_text(encoding="utf-8", errors="ignore")})
                return

            self._send_json({"error": "Not found"}, 404)

    server = HTTPServer(("127.0.0.1", port), Handler)
    url = f"http://127.0.0.1:{port}/"
    print(f"[Skill Analyzer Viewer v4.1.0] 已启动: {url}")
    print(f"[Workspace] {workspace_dir}")
    print("按 Ctrl+C 停止服务。")
    if open_browser:
        try:
            webbrowser.open(url)
        except Exception:
            pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
