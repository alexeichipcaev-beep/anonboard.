#!/usr/bin/env python3
"""Anonboard — a tiny anonymous text forum using only Python's standard library."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote
from pathlib import Path
import json
import os
import re
import sqlite3
import time
import secrets
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DB_PATH = Path(os.environ.get("ANONBOARD_DB", ROOT / "anonboard.sqlite3"))
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8000"))
ADMIN_TOKEN = os.environ.get("ANONBOARD_ADMIN_TOKEN", "")
TRUST_PROXY = os.environ.get("ANONBOARD_TRUST_PROXY", "0") == "1"

BOARDS = [
    {"id": "b", "name": "Общий", "description": "Разговоры обо всём", "mark": "//"},
    {"id": "tech", "name": "Технологии", "description": "Код, наука и техника", "mark": "<>"},
    {"id": "games", "name": "Игры", "description": "Игры, прохождения и теории", "mark": "XP"},
    {"id": "media", "name": "Медиа", "description": "Кино, музыка и творчество", "mark": "♪"},
    {"id": "random", "name": "Разное", "description": "Мысли без определённой темы", "mark": "?"},
]
BOARD_IDS = {b["id"] for b in BOARDS}
RATE_LIMITS = {"thread": 25, "reply": 5, "report": 8}
RATE_STATE = {}


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS threads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            board TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL,
            bumped_at TEXT NOT NULL,
            replies_count INTEGER NOT NULL DEFAULT 0,
            deleted INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS replies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL,
            deleted INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_type TEXT NOT NULL,
            item_id INTEGER NOT NULL,
            reason TEXT NOT NULL,
            created_at TEXT NOT NULL,
            resolved INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_threads_board_bump ON threads(board, bumped_at DESC);
        CREATE INDEX IF NOT EXISTS idx_replies_thread ON replies(thread_id, id);
        """)


def clean_text(value, max_len):
    if not isinstance(value, str):
        return ""
    value = value.replace("\x00", "").strip()
    return value[:max_len]


def json_bytes(obj):
    return json.dumps(obj, ensure_ascii=False).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    server_version = "Anonboard/1.0"

    # Disable the default request log so IP addresses are not written to stdout.
    def log_message(self, fmt, *args):
        return

    def send_bytes(self, status, data, content_type="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, obj):
        self.send_bytes(status, json_bytes(obj))

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Некорректный размер запроса")
        if length < 1 or length > 12000:
            raise ValueError("Пустой запрос или слишком большой текст")
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ValueError("Ожидался JSON")

    def rate_check(self, kind):
        # The address is used only in volatile memory for throttling; it is never stored.
        address = self.client_address[0]
        # Only trust the reverse-proxy header when explicitly enabled and the app
        # is shielded from direct public access by that trusted proxy.
        if TRUST_PROXY:
            forwarded = self.headers.get("X-Real-IP", "").strip()
            if forwarded and len(forwarded) <= 64:
                address = forwarded
        key = (address, kind)
        current = time.monotonic()
        previous = RATE_STATE.get(key, 0)
        wait = RATE_LIMITS[kind] - (current - previous)
        if wait > 0:
            return max(1, int(wait + 0.99))
        RATE_STATE[key] = current
        if len(RATE_STATE) > 5000:
            cutoff = current - 120
            for k, v in list(RATE_STATE.items()):
                if v < cutoff:
                    RATE_STATE.pop(k, None)
        return 0

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)
        if path == "/api/health":
            return self.send_json(200, {"ok": True, "name": "Anonboard"})
        if path == "/api/boards":
            with connect() as db:
                counts = {r["board"]: r["n"] for r in db.execute("SELECT board, COUNT(*) n FROM threads WHERE deleted=0 GROUP BY board")}
            return self.send_json(200, [{**b, "threads": counts.get(b["id"], 0)} for b in BOARDS])
        if path == "/api/threads":
            board = query.get("board", [""])[0]
            search = clean_text(query.get("q", [""])[0], 100)
            sort = query.get("sort", ["bumped"])[0]
            if board and board not in BOARD_IDS:
                return self.send_json(400, {"error": "Такого раздела нет"})
            sql = "SELECT * FROM threads WHERE deleted=0"
            args = []
            if board:
                sql += " AND board=?"; args.append(board)
            if search:
                sql += " AND (title LIKE ? OR body LIKE ?)"; args.extend([f"%{search}%", f"%{search}%"])
            sql += " ORDER BY " + ("created_at DESC" if sort == "new" else "bumped_at DESC") + " LIMIT 80"
            with connect() as db:
                rows = db.execute(sql, args).fetchall()
                items = []
                for r in rows:
                    last = db.execute("SELECT body FROM replies WHERE thread_id=? AND deleted=0 ORDER BY id DESC LIMIT 1", (r["id"],)).fetchone()
                    items.append({**dict(r), "last_reply": last["body"] if last else None})
            return self.send_json(200, items)
        match = re.fullmatch(r"/api/threads/(\d+)", path)
        if match:
            tid = int(match.group(1))
            with connect() as db:
                thread = db.execute("SELECT * FROM threads WHERE id=? AND deleted=0", (tid,)).fetchone()
                if not thread:
                    return self.send_json(404, {"error": "Тема не найдена"})
                replies = db.execute("SELECT id, thread_id, body, created_at FROM replies WHERE thread_id=? AND deleted=0 ORDER BY id ASC", (tid,)).fetchall()
            return self.send_json(200, {"thread": dict(thread), "replies": [dict(r) for r in replies]})
        if path == "/api/admin/reports":
            if not ADMIN_TOKEN or not secrets.compare_digest(self.headers.get("X-Admin-Token", ""), ADMIN_TOKEN):
                return self.send_json(403, {"error": "Доступ запрещён"})
            with connect() as db:
                reports = db.execute("SELECT * FROM reports WHERE resolved=0 ORDER BY id DESC LIMIT 200").fetchall()
            return self.send_json(200, [dict(r) for r in reports])
        return self.serve_static(path)

    def serve_static(self, path):
        relative = "index.html" if path in ("", "/") else path.lstrip("/")
        static_root = STATIC.resolve()
        target = (static_root / relative).resolve()
        try:
            target.relative_to(static_root)
        except ValueError:
            return self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
        if not target.is_file():
            return self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
        ctype = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}.get(target.suffix, "application/octet-stream")
        return self.send_bytes(200, target.read_bytes(), ctype)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if path == "/api/threads":
            wait = self.rate_check("thread")
            if wait:
                return self.send_json(429, {"error": f"Подожди {wait} сек. перед созданием следующей темы"})
            try:
                data = self.read_json()
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            board = clean_text(data.get("board"), 16)
            title = clean_text(data.get("title"), 100)
            body = clean_text(data.get("body"), 4000)
            if board not in BOARD_IDS:
                return self.send_json(400, {"error": "Выбери существующий раздел"})
            if len(title) < 3 or len(body) < 2:
                return self.send_json(400, {"error": "Заголовок — минимум 3 символа, сообщение — минимум 2"})
            stamp = now_iso()
            with connect() as db:
                cur = db.execute("INSERT INTO threads(board,title,body,created_at,bumped_at) VALUES(?,?,?,?,?)", (board, title, body, stamp, stamp))
                tid = cur.lastrowid
            return self.send_json(201, {"id": tid})
        match = re.fullmatch(r"/api/threads/(\d+)/replies", path)
        if match:
            wait = self.rate_check("reply")
            if wait:
                return self.send_json(429, {"error": f"Подожди {wait} сек. перед следующим ответом"})
            try:
                data = self.read_json()
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            body = clean_text(data.get("body"), 3000)
            if len(body) < 2:
                return self.send_json(400, {"error": "Сообщение слишком короткое"})
            tid = int(match.group(1)); stamp = now_iso()
            with connect() as db:
                exists = db.execute("SELECT id FROM threads WHERE id=? AND deleted=0", (tid,)).fetchone()
                if not exists:
                    return self.send_json(404, {"error": "Тема не найдена"})
                db.execute("INSERT INTO replies(thread_id,body,created_at) VALUES(?,?,?)", (tid, body, stamp))
                db.execute("UPDATE threads SET replies_count=replies_count+1,bumped_at=? WHERE id=?", (stamp, tid))
            return self.send_json(201, {"ok": True})
        if path == "/api/reports":
            wait = self.rate_check("report")
            if wait:
                return self.send_json(429, {"error": f"Подожди {wait} сек. перед следующей жалобой"})
            try:
                data = self.read_json()
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            item_type = data.get("type")
            try:
                item_id = int(data.get("id"))
            except (TypeError, ValueError):
                return self.send_json(400, {"error": "Не удалось определить публикацию"})
            reason = clean_text(data.get("reason"), 300) or "Другое"
            if item_type not in ("thread", "reply") or item_id < 1:
                return self.send_json(400, {"error": "Некорректная жалоба"})
            with connect() as db:
                if item_type == "thread":
                    exists = db.execute("SELECT id FROM threads WHERE id=? AND deleted=0", (item_id,)).fetchone()
                else:
                    exists = db.execute("SELECT id FROM replies WHERE id=? AND deleted=0", (item_id,)).fetchone()
                if not exists:
                    return self.send_json(404, {"error": "Публикация не найдена"})
                db.execute("INSERT INTO reports(item_type,item_id,reason,created_at) VALUES(?,?,?,?)", (item_type, item_id, reason, now_iso()))
            return self.send_json(201, {"ok": True})
        # Minimal moderation endpoints. Configure ANONBOARD_ADMIN_TOKEN before using them.
        if path == "/api/admin/delete":
            if not ADMIN_TOKEN or not secrets.compare_digest(self.headers.get("X-Admin-Token", ""), ADMIN_TOKEN):
                return self.send_json(403, {"error": "Доступ запрещён"})
            try:
                data = self.read_json()
                item_type = data.get("type"); item_id = int(data.get("id"))
            except (ValueError, TypeError):
                return self.send_json(400, {"error": "Некорректный запрос"})
            with connect() as db:
                if item_type == "thread":
                    db.execute("UPDATE threads SET deleted=1 WHERE id=?", (item_id,))
                elif item_type == "reply":
                    row = db.execute("SELECT thread_id FROM replies WHERE id=? AND deleted=0", (item_id,)).fetchone()
                    if row:
                        db.execute("UPDATE replies SET deleted=1 WHERE id=?", (item_id,))
                        db.execute("UPDATE threads SET replies_count=MAX(0,replies_count-1) WHERE id=?", (row["thread_id"],))
                else:
                    return self.send_json(400, {"error": "Тип должен быть thread или reply"})
                db.execute("UPDATE reports SET resolved=1 WHERE item_type=? AND item_id=?", (item_type, item_id))
            return self.send_json(200, {"ok": True})
        return self.send_json(404, {"error": "Маршрут не найден"})

    def do_HEAD(self):
        return self.send_json(200, {"ok": True})


def main():
    init_db()
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Anonboard is running at http://{HOST}:{PORT}")
    print("No registration. Posts are stored in SQLite. Access logs are disabled.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Anonboard...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
