#!/usr/bin/env python3
"""Lightweight offline-friendly backend for storing and viewing student task sheets."""

import hmac
import json
import os
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "submissions.db")
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8765"))
TZ_CN = timezone(timedelta(hours=8))

TEACHER_USER = os.environ.get("TEACHER_USER", "admin")
TEACHER_PASS = os.environ.get("TEACHER_PASS", "Pdxgs1208")
TOKEN_TTL_SECONDS = 24 * 3600
DEDUP_WINDOW_SECONDS = int(os.environ.get("DEDUP_WINDOW_SECONDS", str(2 * 3600)))
ACTIVE_TOKENS = {}


def init_db():
    conn = sqlite3.connect(DB_PATH)
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS submissions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_name TEXT NOT NULL,
                student_class TEXT DEFAULT '',
                answers_json TEXT NOT NULL,
                submitted_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


class SubmissionHandler(BaseHTTPRequestHandler):
    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def _is_teacher_authorized(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return False
        token = auth[len("Bearer ") :].strip()
        exp = ACTIVE_TOKENS.get(token)
        if not exp:
            return False
        if time.time() > exp:
            ACTIVE_TOKENS.pop(token, None)
            return False
        return True

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json(200, {"ok": True})
            return

        if parsed.path == "/api/submissions":
            if not self._is_teacher_authorized():
                self._send_json(401, {"ok": False, "error": "请先登录教师账号"})
                return
            qs = parse_qs(parsed.query)
            query_text = (qs.get("q", [""])[0] or "").strip()

            conn = sqlite3.connect(DB_PATH)
            conn.row_factory = sqlite3.Row
            try:
                if query_text:
                    like = f"%{query_text}%"
                    rows = conn.execute(
                        """
                        SELECT id, student_name, student_class, answers_json, submitted_at
                        FROM submissions
                        WHERE student_name LIKE ? OR student_class LIKE ?
                        ORDER BY id DESC
                        """,
                        (like, like),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """
                        SELECT id, student_name, student_class, answers_json, submitted_at
                        FROM submissions
                        ORDER BY id DESC
                        """
                    ).fetchall()

                items = []
                exp_filter = (qs.get("experiment", [""])[0] or "").strip()
                for row in rows:
                    try:
                        answers = json.loads(row["answers_json"])
                    except Exception:
                        answers = {}
                    row_exp = str(answers.get("experiment", "convex_lens_apps"))
                    if exp_filter and row_exp != exp_filter:
                        continue
                    items.append(
                        {
                            "id": row["id"],
                            "studentName": row["student_name"],
                            "studentClass": row["student_class"],
                            "experiment": row_exp,
                            "answers": answers,
                            "submittedAt": row["submitted_at"],
                        }
                    )
                self._send_json(200, {"ok": True, "items": items})
            finally:
                conn.close()
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/teacher/login":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if length <= 0 or length > 16 * 1024:
                self._send_json(400, {"ok": False, "error": "请求无效"})
                return
            try:
                data = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                self._send_json(400, {"ok": False, "error": "JSON 格式错误"})
                return

            username = str(data.get("username", "")).strip()
            password = str(data.get("password", ""))
            if hmac.compare_digest(username, TEACHER_USER) and hmac.compare_digest(password, TEACHER_PASS):
                token = secrets.token_urlsafe(32)
                ACTIVE_TOKENS[token] = time.time() + TOKEN_TTL_SECONDS
                self._send_json(200, {"ok": True, "token": token})
            else:
                self._send_json(401, {"ok": False, "error": "账号或密码错误"})
            return

        if parsed.path != "/api/submissions":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0

        if length <= 0 or length > 512 * 1024:
            self._send_json(400, {"ok": False, "error": "请求体大小无效"})
            return

        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "JSON 格式错误"})
            return

        student_name = str(data.get("studentName", "")).strip()
        student_class = str(data.get("studentClass", "")).strip()
        answers = data.get("answers", {})

        if not student_name:
            self._send_json(400, {"ok": False, "error": "请填写学生姓名"})
            return
        if not isinstance(answers, dict):
            self._send_json(400, {"ok": False, "error": "answers 格式无效"})
            return

        now_dt = datetime.now(TZ_CN)
        submitted_at = now_dt.strftime("%Y-%m-%d %H:%M:%S")
        name_clean = student_name[:60]
        class_clean = student_class[:60]
        answers_json = json.dumps(answers, ensure_ascii=False)

        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        updated = False
        try:
            target_exp = str(answers.get("experiment", "convex_lens_apps"))
            recent_rows = conn.execute(
                """
                SELECT id, submitted_at, answers_json
                FROM submissions
                WHERE student_name = ?
                ORDER BY id DESC
                LIMIT 10
                """,
                (name_clean,),
            ).fetchall()

            existing = None
            for cand in recent_rows:
                try:
                    cand_ans = json.loads(cand["answers_json"])
                except Exception:
                    cand_ans = {}
                if str(cand_ans.get("experiment", "convex_lens_apps")) == target_exp:
                    existing = cand
                    break

            should_overwrite = False
            if existing:
                try:
                    prev_dt = datetime.strptime(existing["submitted_at"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_CN)
                    if (now_dt - prev_dt).total_seconds() <= DEDUP_WINDOW_SECONDS:
                        should_overwrite = True
                except Exception:
                    should_overwrite = False

            if should_overwrite:
                row_id = existing["id"]
                conn.execute(
                    """
                    UPDATE submissions
                    SET student_class = ?, answers_json = ?, submitted_at = ?
                    WHERE id = ?
                    """,
                    (class_clean, answers_json, submitted_at, row_id),
                )
                updated = True
            else:
                cur = conn.execute(
                    """
                    INSERT INTO submissions (student_name, student_class, answers_json, submitted_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (name_clean, class_clean, answers_json, submitted_at),
                )
                row_id = cur.lastrowid
            conn.commit()
        finally:
            conn.close()

        self._send_json(
            200 if updated else 201,
            {"ok": True, "id": row_id, "submittedAt": submitted_at, "updated": updated},
        )

    def do_DELETE(self):
        parsed = urlparse(self.path)
        prefix = "/api/submissions/"
        if not parsed.path.startswith(prefix):
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        if not self._is_teacher_authorized():
            self._send_json(401, {"ok": False, "error": "请先登录教师账号"})
            return

        raw_id = parsed.path[len(prefix) :].strip("/")
        if not raw_id.isdigit():
            self._send_json(400, {"ok": False, "error": "无效的记录 ID"})
            return

        conn = sqlite3.connect(DB_PATH)
        try:
            cur = conn.execute("DELETE FROM submissions WHERE id = ?", (int(raw_id),))
            conn.commit()
            deleted = cur.rowcount > 0
        finally:
            conn.close()

        if not deleted:
            self._send_json(404, {"ok": False, "error": "记录不存在"})
            return
        self._send_json(200, {"ok": True})


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), SubmissionHandler)
    print(f"Submission server listening on http://{HOST}:{PORT}")
    server.serve_forever()
