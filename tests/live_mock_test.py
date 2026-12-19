#!/usr/bin/env python3
"""Live-mode test with a local mock of the GenRank API v2.

Proves that with GENRANK_API_KEY set the app calls GenRank (Bearer header),
caches answers so one upstream call serves many visitors, and maps upstream
errors (429 / 401 / 503 / timeout) to clear API responses.

Usage:  python3 tests/live_mock_test.py
"""
import hashlib
import json
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIX = json.loads((ROOT / "demo" / "demo-data.json").read_text(encoding="utf-8"))
NODE = os.environ.get("NODE_BIN", "/workspace/tools/node/bin/node")
MOCK_PORT = int(os.environ.get("MOCK_PORT", "4392"))
API_PORT = int(os.environ.get("API_PORT", "4393"))
KEY = "grk_test_key_for_local_mock"

checks = []


def check(name, condition, detail=""):
    checks.append((name, bool(condition), detail))
    print(("PASS " if condition else "FAIL ") + name + (f" — {detail}" if detail else ""))


class State:
    def __init__(self):
        self.calls = []
        self.force = None  # (substring, status)
        self.delay = 0.0
        self.lock = threading.Lock()


STATE = State()


class Mock(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def _send(self, status, body=None, headers=None):
        payload = b"" if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if payload:
            self.wfile.write(payload)

    def do_GET(self):
        if STATE.delay:
            time.sleep(STATE.delay)
        with STATE.lock:
            STATE.calls.append({
                "path": self.path,
                "auth": self.headers.get("Authorization"),
                "inm": self.headers.get("If-None-Match"),
            })
        if STATE.force and STATE.force[0] in self.path:
            status = STATE.force[1]
            if status == 429:
                return self._send(429, {"error": "Daily quota exceeded", "code": "QUOTA_EXCEEDED"}, {"Retry-After": "300"})
            if status == 401:
                return self._send(401, {"error": "Invalid key", "code": "UNAUTHORIZED"})
            if status == 503:
                return self._send(503, {"error": "Index slow", "code": "UNAVAILABLE"}, {"Retry-After": "7"})
            return self._send(status, {"error": "forced", "code": "FORCED"})

        if self.headers.get("Authorization") != f"Bearer {KEY}":
            return self._send(401, {"error": "Missing or wrong key", "code": "UNAUTHORIZED"})

        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path)
        q = urllib.parse.parse_qs(parsed.query)
        if not path.startswith("/api/v2/"):
            return self._send(404, {"error": "no route", "code": "NOT_FOUND"})
        rest = path[len("/api/v2"):]
        body = None
        if rest == "/entities/search":
            term = q.get("q", [""])[0].lower()
            entities = [e for e in FIX["search_index"] if term in e["name"].lower() or any(term in a.lower() for a in e["aliases"])]
            body = {"meta": {}, "entities": entities}
        elif rest == "/regions":
            body = FIX["regions"]
        elif rest == "/runs":
            body = FIX["runs"]
        elif rest.startswith("/entities/") and rest.endswith("/overview"):
            slug = rest.split("/")[2]
            body = FIX["overviews"].get(slug)
        elif rest.startswith("/categories/") and rest.endswith("/rankings"):
            key = rest.split("/")[2]
            body = FIX["rankings"].get(key)
        elif rest.startswith("/categories/") and rest.endswith("/matrix"):
            key = rest.split("/")[2]
            pin = q.get("pin", [""])[0]
            body = FIX["matrices"].get(f"{key}::{pin}")
            if body is None:  # pin may be the entity id (as /api/brand sends)
                for name, value in FIX["matrices"].items():
                    if name.startswith(key + "::") and any(r["id"] == pin or r["slug"] == pin for r in value["rows"]):
                        body = value
                        break
        if body is None:
            return self._send(404, {"error": "not found", "code": "NOT_FOUND"})

        raw = json.dumps(body, ensure_ascii=False, sort_keys=True).encode("utf-8")
        etag = '"' + hashlib.md5(raw).hexdigest() + '"'
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        return self._send(200, body, {"ETag": etag})


def wait_port(port, timeout=15.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket() as s:
            s.settimeout(0.4)
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return True
        time.sleep(0.15)
    return False


def http_get(path, timeout=30):
    url = f"http://127.0.0.1:{API_PORT}{path}"
    req = urllib.request.Request(url)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, dict(resp.headers), json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, dict(err.headers), json.loads(err.read().decode("utf-8"))


def main():
    mock = ThreadingHTTPServer(("127.0.0.1", MOCK_PORT), Mock)
    threading.Thread(target=mock.serve_forever, daemon=True).start()

    env = dict(os.environ)
    env.update({
        "PORT": str(API_PORT),
        "GENRANK_API_KEY": KEY,
        "GENRANK_API_BASE": f"http://127.0.0.1:{MOCK_PORT}/api/v2",
        "GENRANK_TIMEOUT_MS": "1200",
    })
    server = subprocess.Popen([NODE, "scripts/dev-server.js"], cwd=str(ROOT), env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        if not wait_port(API_PORT):
            print(server.stdout.read().decode("utf-8", "replace"))
            raise SystemExit("dev server did not start")
        run_checks()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()
        mock.shutdown()
    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
    if failed:
        for name, _, detail in failed:
            print(" FAILED:", name, detail)
        sys.exit(1)


def run_checks():
    slug = urllib.parse.quote("맘스터치")
    STATE.calls.clear()
    status, headers, body = http_get(f"/api/brand?id={slug}")
    check("live: brand 200", status == 200 and body.get("ok") is True, str(status))
    check("live: demo flag false", body.get("demo") is False)
    check("live: week from ranking", (body.get("week") or {}).get("label") == "2026-51주차", str(body.get("week")))
    check("live: seat change from previous_rank", body["categories"][0]["change"]["direction"] == "up", str(body["categories"][0]["change"]))
    check("live: matrix enriched", body["categories"][0]["matrix"]["best"]["name"] == "ChatGPT")
    paths = [c["path"] for c in STATE.calls]
    check("live: Bearer key sent", all(c["auth"] == f"Bearer {KEY}" for c in STATE.calls), str(STATE.calls[:1]))
    first_count = len(STATE.calls)
    check("live: fan-out calls (overview+regions+2x rankings+2x matrix)", first_count == 6, f"{first_count}: {paths}")

    # second visit -> served from in-process cache, no new upstream calls
    status2, headers2, body2 = http_get(f"/api/brand?id={slug}")
    check("cache: second call hits cache", status2 == 200 and len(STATE.calls) == first_count, f"calls {len(STATE.calls)} vs {first_count}")
    check("cache: X-Cache header HIT", headers2.get("X-Cache") == "HIT", str(headers2.get("X-Cache")))
    check("cache: we send CDN Cache-Control", "s-maxage" in headers2.get("Cache-Control", ""), headers2.get("Cache-Control", ""))

    # upstream 429 quota (new query so it reaches the mock)
    STATE.force = ("/entities/search", 429)
    status, headers, body = http_get("/api/search?q=" + urllib.parse.quote("컴포즈"))
    check("error map: quota 429", status == 429 and body.get("code") == "QUOTA_EXCEEDED", f"{status} {body.get('code')}")
    check("error map: retryAfter passed", body.get("retryAfter") == 300, str(body.get("retryAfter")))
    STATE.force = ("/entities/search", 401)
    status, headers, body = http_get("/api/search?q=" + urllib.parse.quote("넷플"))
    check("error map: upstream 401 -> 502 GENRANK_AUTH", status == 502 and body.get("code") == "GENRANK_AUTH", f"{status} {body.get('code')}")
    STATE.force = ("/entities/search", 503)
    status, headers, body = http_get("/api/search?q=" + urllib.parse.quote("맥도날"))
    check("error map: upstream 503 -> 503 UNAVAILABLE", status == 503 and body.get("code") == "UNAVAILABLE", f"{status} {body.get('code')}")
    STATE.force = None

    # upstream timeout -> 504
    STATE.delay = 2.5
    t0 = time.time()
    status, headers, body = http_get("/api/search?q=" + urllib.parse.quote("버거킹"))
    elapsed = time.time() - t0
    check("error map: upstream timeout -> 504 UPSTREAM_TIMEOUT", status == 504 and body.get("code") == "UPSTREAM_TIMEOUT", f"{status} {body.get('code')} in {elapsed:.1f}s")
    STATE.delay = 0

    # validation and 404
    status, headers, body = http_get("/api/search?q=a")
    check("validation: 1-char query -> 400", status == 400 and body.get("code") == "VALIDATION_ERROR")
    status, headers, body = http_get("/api/brand?id=" + urllib.parse.quote("없는브랜드"))
    check("not found: unknown brand -> 404", status == 404 and body.get("code") == "NOT_FOUND", f"{status} {body.get('code')}")
    status, headers, body = http_get("/api/week")
    check("week endpoint live", status == 200 and body.get("demo") is False and body["week"]["label"] == "2026-51주차", str(status))


if __name__ == "__main__":
    main()
