#!/usr/bin/env python3
"""Serve Tiny SEA and proxy aircraft positions from adsb.fi.

Browsers cannot call adsb.fi directly (the API does not send CORS headers),
so this tiny server exposes the same feed at /api/aircraft and caches it
for a few seconds. No API key is required.

Usage:
  python3 serve.py
  python3 serve.py 8000
"""

from __future__ import annotations

import json
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
UPSTREAM = "https://opendata.adsb.fi/api/v3/lat/47.449/lon/-122.3088/dist/18"
USER_AGENT = "tinysea/0.1 (personal sea-tac model)"
TTL_SECONDS = 5
STALE_OK_SECONDS = 45

_cache_lock = threading.Lock()
_cache = {"at": 0.0, "body": None, "status": 200}


def fetch_aircraft() -> tuple[int, bytes]:
    now = time.time()
    with _cache_lock:
        if _cache["body"] is not None and now - _cache["at"] < TTL_SECONDS:
            return _cache["status"], _cache["body"]
    request = urllib.request.Request(UPSTREAM, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            body = response.read()
            status = response.status
    except urllib.error.HTTPError as error:
        body = error.read()
        status = error.code
    except (urllib.error.URLError, TimeoutError) as error:
        with _cache_lock:
            if _cache["body"] is not None and now - _cache["at"] < STALE_OK_SECONDS:
                return _cache["status"], _cache["body"]
        payload = json.dumps({"ac": [], "error": str(error)}).encode()
        return 502, payload
    with _cache_lock:
        _cache["at"] = time.time()
        _cache["body"] = body
        _cache["status"] = status
    return status, body


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        path = urlparse(self.path).path.rstrip("/") or "/"
        if path == "/api/aircraft":
            status, body = fetch_aircraft()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Tiny SEA  http://127.0.0.1:{port}")
    print("Live aircraft proxy on /api/aircraft  (adsb.fi, cached 5s)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
