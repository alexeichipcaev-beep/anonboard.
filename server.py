#!/usr/bin/env python3
"""Anonboard — a tiny anonymous text forum using only Python's standard library."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote
from pathlib import Path
import json
import os
import re
import psycopg
from psycopg.rows import dict_row
import time
import secrets
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8000"))
ADMIN_TOKEN = os.environ.get("ANONBOARD_ADMIN_TOKEN", "")
TRUST_PROXY = os.environ.get("ANONBOARD_TRUST_PROXY", "0") == "1"
TURNSTILE_SECRET_KEY = os.environ.get("TURNSTILE_SECRET_KEY", "").strip()
TURNSTILE_EXPECTED_HOSTNAME = os.environ.get("TURNSTILE_EXPECTED_HOSTNAME", "faceless-dev-test.onrender.com").strip()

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
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not configured")
    return psycopg.connect(
        DATABASE_URL,
        row_factory=dict_row,
        connect_timeout=10
    )


def init_db():
    with connect() as db:
        db.execute("SELECT 1")


def author_fields(data):
    author_id = clean_text(data.get("author_id"), 4)
    session_id = clean_text(data.get("author_session_id"), 36)
    if not author_id and not session_id:
        return None, None
    if not re.fullmatch(r"\d{4}", author_id):
        raise ValueError("Некорректный анонимный ID")
    if not re.fullmatch(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}", session_id):
        raise ValueError("Некорректная сессия")
    return author_id, session_id


def clean_text(value, max_len):
    if not isinstance(value, str):
        return ""
    value = value.replace("\x00", "").strip()
    return value[:max_len]


def verify_turnstile(token):
    if not TURNSTILE_SECRET_KEY or not isinstance(token, str) or not token:
        return False

    import urllib.request
    import urllib.parse
    import urllib.error

    payload = urllib.parse.urlencode({
        "secret": TURNSTILE_SECRET_KEY,
        "response": token,
    }).encode("utf-8")

    request = urllib.request.Request(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            result = json.loads(response.read(16384).decode("utf-8"))
        return (
            result.get("success") is True
            and result.get("hostname") == TURNSTILE_EXPECTED_HOSTNAME
        )
    except (OSError, ValueError, UnicodeError):
        return False


def json_bytes(obj):
    return json.dumps(obj, ensure_ascii=False, default=str).encode("utf-8")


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
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self' https://challenges.cloudflare.com; img-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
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
                sql += " AND board=%s"; args.append(board)
            if search:
                sql += " AND (title LIKE %s OR body LIKE %s)"; args.extend([f"%{search}%", f"%{search}%"])
            sql += " ORDER BY " + ("created_at DESC" if sort == "new" else "bumped_at DESC") + " LIMIT 80"
            with connect() as db:
                rows = db.execute(sql, args).fetchall()
                items = []
                for r in rows:
                    last = db.execute("SELECT body FROM replies WHERE thread_id=%s AND deleted=0 ORDER BY id DESC LIMIT 1", (r["id"],)).fetchone()
                    item = dict(r)
                    item.pop("author_session_id", None)
                    item["last_reply"] = last["body"] if last else None
                    items.append(item)
            return self.send_json(200, items)
        match = re.fullmatch(r"/api/threads/(\d+)", path)
        if match:
            tid = int(match.group(1))
            with connect() as db:
                thread = db.execute("SELECT * FROM threads WHERE id=%s AND deleted=0", (tid,)).fetchone()
                if not thread:
                    return self.send_json(404, {"error": "Тема не найдена"})
                replies = db.execute("""
                    SELECT r.id, r.thread_id, r.body, r.created_at, r.author_id,
                           r.reply_to_id, r.reply_to_thread,
                           CASE WHEN r.reply_to_thread THEN t.body ELSE target.body END AS reply_to_body,
                           CASE WHEN r.reply_to_thread THEN t.author_id ELSE target.author_id END AS reply_to_author_id
                    FROM replies r
                    JOIN threads t ON t.id = r.thread_id
                    LEFT JOIN replies target ON target.id = r.reply_to_id
                    WHERE r.thread_id=%s AND r.deleted=0
                    ORDER BY r.id ASC
                """, (tid,)).fetchall()
            thread_data = dict(thread)
            thread_data.pop("author_session_id", None)
            return self.send_json(200, {"thread": thread_data, "replies": [dict(r) for r in replies]})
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
            if not verify_turnstile(data.get("cf-turnstile-response")):
                return self.send_json(403, {"error": "Проверка Cloudflare не пройдена. Попробуй ещё раз."})
            board = clean_text(data.get("board"), 16)
            title = clean_text(data.get("title"), 100)
            body = clean_text(data.get("body"), 4000)
            try:
                author_id, author_session_id = author_fields(data)
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            if board not in BOARD_IDS:
                return self.send_json(400, {"error": "Выбери существующий раздел"})
            if len(title) < 3 or len(body) < 2:
                return self.send_json(400, {"error": "Заголовок — минимум 3 символа, сообщение — минимум 2"})
            stamp = now_iso()
            with connect() as db:
                cur = db.execute("INSERT INTO threads(board,title,body,created_at,bumped_at,author_id,author_session_id) VALUES(%s,%s,%s,%s,%s,%s,%s) RETURNING id", (board, title, body, stamp, stamp, author_id, author_session_id))
                tid = cur.fetchone()["id"]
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
            if not verify_turnstile(data.get("cf-turnstile-response")):
                return self.send_json(403, {"error": "Проверка Cloudflare не пройдена. Попробуй ещё раз."})
            body = clean_text(data.get("body"), 3000)
            try:
                author_id, author_session_id = author_fields(data)
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            reply_to_thread = data.get("reply_to_thread", False)
            reply_to_id = data.get("reply_to_id")
            if not isinstance(reply_to_thread, bool):
                return self.send_json(400, {"error": "Некорректная цель ответа"})
            try:
                reply_to_id = int(reply_to_id) if reply_to_id is not None else None
            except (TypeError, ValueError):
                return self.send_json(400, {"error": "Некорректная цель ответа"})
            if reply_to_thread and reply_to_id is not None:
                return self.send_json(400, {"error": "Некорректная цель ответа"})
            if len(body) < 2:
                return self.send_json(400, {"error": "Сообщение слишком короткое"})
            tid = int(match.group(1)); stamp = now_iso()
            with connect() as db:
                exists = db.execute("SELECT id FROM threads WHERE id=%s AND deleted=0", (tid,)).fetchone()
                if not exists:
                    return self.send_json(404, {"error": "Тема не найдена"})
                if reply_to_id is not None:
                    target = db.execute("SELECT id FROM replies WHERE id=%s AND thread_id=%s AND deleted=0", (reply_to_id, tid)).fetchone()
                    if not target:
                        return self.send_json(400, {"error": "Ответ, на который ты ссылаешься, не найден"})
                db.execute("INSERT INTO replies(thread_id,body,created_at,author_id,author_session_id,reply_to_id,reply_to_thread) VALUES(%s,%s,%s,%s,%s,%s,%s)", (tid, body, stamp, author_id, author_session_id, reply_to_id, reply_to_thread))
                db.execute("UPDATE threads SET replies_count=replies_count+1,bumped_at=%s WHERE id=%s", (stamp, tid))
            return self.send_json(201, {"ok": True})
        if path == "/api/reports":
            wait = self.rate_check("report")
            if wait:
                return self.send_json(429, {"error": f"Подожди {wait} сек. перед следующей жалобой"})
            try:
                data = self.read_json()
            except ValueError as e:
                return self.send_json(400, {"error": str(e)})
            if not verify_turnstile(data.get("cf-turnstile-response")):
                return self.send_json(403, {"error": "Проверка Cloudflare не пройдена. Попробуй ещё раз."})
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
                    exists = db.execute("SELECT id FROM threads WHERE id=%s AND deleted=0", (item_id,)).fetchone()
                else:
                    exists = db.execute("SELECT id FROM replies WHERE id=%s AND deleted=0", (item_id,)).fetchone()
                if not exists:
                    return self.send_json(404, {"error": "Публикация не найдена"})
                db.execute("INSERT INTO reports(item_type,item_id,reason,created_at) VALUES(%s,%s,%s,%s)", (item_type, item_id, reason, now_iso()))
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
                    db.execute("UPDATE threads SET deleted=1 WHERE id=%s", (item_id,))
                elif item_type == "reply":
                    row = db.execute("SELECT thread_id FROM replies WHERE id=%s AND deleted=0", (item_id,)).fetchone()
                    if row:
                        db.execute("UPDATE replies SET deleted=1 WHERE id=%s", (item_id,))
                        db.execute("UPDATE threads SET replies_count=GREATEST(0,replies_count-1) WHERE id=%s", (row["thread_id"],))
                else:
                    return self.send_json(400, {"error": "Тип должен быть thread или reply"})
                db.execute("UPDATE reports SET resolved=1 WHERE item_type=%s AND item_id=%s", (item_type, item_id))
            return self.send_json(200, {"ok": True})
        return self.send_json(404, {"error": "Маршрут не найден"})

    def do_HEAD(self):
        return self.send_json(200, {"ok": True})


def main():
    init_db()
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Anonboard is running at http://{HOST}:{PORT}")
    print("No registration. Posts are stored in PostgreSQL. Access logs are disabled.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Anonboard...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
