# -*- coding: utf-8 -*-
"""Local loopback-only HTTP server (127.0.0.1:<port>) for MuebleGen Live Bridge.

Security guarantees:
- Binds exclusively to 127.0.0.1 (loopback).
- Restricted CORS: only allows configured origins (never '*').
- Constant-time session token verification on POST /api/v1/send and authenticated health details.
- Strict payload size limit (2 MB) and JSON Content-Type validation.
- Zero-RCE: validates all payloads through protocol.validate_bridge_request() before dispatch.
"""

import json
import threading

try:
    from BaseHTTPServer import BaseHTTPRequestHandler, HTTPServer  # IronPython 2.7
    from SocketServer import ThreadingMixIn
except ImportError:
    from http.server import BaseHTTPRequestHandler, HTTPServer  # Python 3
    from socketserver import ThreadingMixIn

from mueblegen_bridge import BRIDGE_VERSION
from mueblegen_bridge.config import DEFAULT_HOST, normalize_port
from mueblegen_bridge.protocol import (
    MAX_PAYLOAD_BYTES,
    PROTOCOL_HEADER,
    PROTOCOL_VERSION,
    ProtocolValidationError,
    SERVICE_ID,
    TOKEN_HEADER,
    VALID_ACTIONS,
    constant_time_token_equals,
    is_origin_allowed,
    validate_bridge_request,
)


class _ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _extract_token(headers):
    token = headers.get(TOKEN_HEADER) or headers.get(TOKEN_HEADER.lower())
    if token:
        return token.strip()
    auth = headers.get("Authorization") or headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return ""


def create_bridge_http_server(port, session_token, allowed_origins, executor, bridge_cfg=None):
    """Creates a configured loopback HTTPServer ready to start on a background thread."""
    safe_port = normalize_port(port)
    cfg = bridge_cfg or {}
    timeout_sec = float(cfg.get("requestTimeoutSeconds", 45))

    class BridgeRequestHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            # Keep Revit/pyRevit console clean
            return

        def _get_origin(self):
            return (self.headers.get("Origin") or "").strip()

        def _check_origin(self):
            origin = self._get_origin()
            if not is_origin_allowed(origin, allowed_origins):
                self._send_json(
                    403,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "ORIGIN_FORBIDDEN",
                        "message": "Origin '%s' is not authorized by MuebleGen Live Bridge CORS policy." % origin,
                    },
                    include_cors=False,
                )
                return False
            return True

        def _write_cors_headers(self):
            origin = self._get_origin()
            if origin and is_origin_allowed(origin, allowed_origins):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header(
                    "Access-Control-Allow-Headers",
                    "Content-Type, %s, %s, Authorization" % (TOKEN_HEADER, PROTOCOL_HEADER),
                )
                self.send_header("Access-Control-Max-Age", "600")
                if (self.headers.get("Access-Control-Request-Private-Network") or "").lower() == "true":
                    self.send_header("Access-Control-Allow-Private-Network", "true")

        def _send_json(self, status_code, payload_dict, include_cors=True):
            body = json.dumps(payload_dict).encode("utf-8")
            self.send_response(status_code)
            if include_cors:
                self._write_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            if not self._check_origin():
                return
            self.send_response(204)
            self._write_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if not self._check_origin():
                return
            path = self.path.split("?", 1)[0]
            if path != "/api/v1/health":
                self._send_json(
                    404,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "NOT_FOUND",
                        "message": "Endpoint not found.",
                    },
                )
                return

            provided_token = _extract_token(self.headers)
            authenticated = constant_time_token_equals(provided_token, session_token)

            health = {
                "ok": True,
                "service": SERVICE_ID,
                "protocolVersion": PROTOCOL_VERSION,
                "bridgeVersion": BRIDGE_VERSION,
                "supportedActions": list(VALID_ACTIONS),
                "authRequired": True,
                "authenticated": authenticated,
            }

            if authenticated:
                status = executor.get_revit_status(timeout=5.0) or {}
                if status.get("revitVersion"):
                    health["revitVersion"] = status["revitVersion"]
                if status.get("activeDocumentType"):
                    health["activeDocumentType"] = status["activeDocumentType"]
                if status.get("activeDocumentTitle"):
                    health["activeDocumentTitle"] = status["activeDocumentTitle"]
                if cfg.get("defaultRftPath"):
                    health["configuredRftPath"] = cfg["defaultRftPath"]
                if cfg.get("defaultSaveDirectory"):
                    health["configuredSaveDir"] = cfg["defaultSaveDirectory"]

            self._send_json(200, health)

        def do_POST(self):
            if not self._check_origin():
                return
            path = self.path.split("?", 1)[0]
            if path != "/api/v1/send":
                self._send_json(
                    404,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "NOT_FOUND",
                        "message": "Endpoint not found.",
                    },
                )
                return

            provided_token = _extract_token(self.headers)
            if not constant_time_token_equals(provided_token, session_token):
                self._send_json(
                    401,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "UNAUTHORIZED",
                        "message": "Invalid or missing session token.",
                    },
                )
                return

            content_type = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if content_type != "application/json":
                self._send_json(
                    415,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "UNSUPPORTED_MEDIA_TYPE",
                        "message": "Content-Type must be application/json.",
                    },
                )
                return

            raw_len = self.headers.get("Content-Length")
            try:
                content_len = int(raw_len)
            except Exception:
                self._send_json(
                    411,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "LENGTH_REQUIRED",
                        "message": "Valid Content-Length header is required.",
                    },
                )
                return

            if content_len <= 0 or content_len > MAX_PAYLOAD_BYTES:
                self._send_json(
                    413,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "PAYLOAD_TOO_LARGE",
                        "message": "Payload exceeds maximum allowed size (%d bytes)." % MAX_PAYLOAD_BYTES,
                    },
                )
                return

            try:
                raw_body = self.rfile.read(content_len).decode("utf-8")
                parsed = json.loads(raw_body)
            except Exception:
                self._send_json(
                    400,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": "INVALID_JSON",
                        "message": "Request body is not valid UTF-8 JSON.",
                    },
                )
                return

            try:
                validated = validate_bridge_request(parsed)
            except ProtocolValidationError as vex:
                self._send_json(
                    400,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "code": vex.code,
                        "message": "%s (%s)" % (vex.message, vex.field),
                    },
                )
                return

            try:
                exec_res = executor.execute_request(validated, timeout=timeout_sec) or {}
                ok = bool(exec_res.get("ok", True))
                response_body = {
                    "ok": ok,
                    "protocolVersion": PROTOCOL_VERSION,
                    "requestId": validated["requestId"],
                    "action": validated["action"],
                    "message": exec_res.get("message", "Completed."),
                }
                if exec_res.get("code"):
                    response_body["code"] = exec_res["code"]
                if exec_res.get("summary"):
                    response_body["summary"] = exec_res["summary"]
                self._send_json(200 if ok else 422, response_body)
            except Exception as ex:
                self._send_json(
                    500,
                    {
                        "ok": False,
                        "protocolVersion": PROTOCOL_VERSION,
                        "requestId": validated["requestId"],
                        "action": validated["action"],
                        "code": "REVIT_EXECUTION_ERROR",
                        "message": str(ex),
                    },
                )

    server = _ThreadingHTTPServer((DEFAULT_HOST, safe_port), BridgeRequestHandler)
    return server


class BridgeServerController(object):
    """Manages lifecycle of a single loopback HTTP bridge instance on a daemon thread."""

    def __init__(self, port, session_token, allowed_origins, executor, bridge_cfg=None):
        self.port = normalize_port(port)
        self.session_token = session_token
        self.allowed_origins = list(allowed_origins or [])
        self.executor = executor
        self.bridge_cfg = bridge_cfg or {}
        self._server = None
        self._thread = None

    @property
    def is_running(self):
        return self._server is not None and self._thread is not None and self._thread.is_alive()

    @property
    def bound_port(self):
        if self._server is None:
            return self.port
        return self._server.server_address[1]

    def start(self):
        if self.is_running:
            return
        self._server = create_bridge_http_server(
            self.port,
            self.session_token,
            self.allowed_origins,
            self.executor,
            self.bridge_cfg,
        )
        self._thread = threading.Thread(
            target=self._server.serve_forever,
            name="MuebleGenLiveBridgeHTTP",
        )
        self._thread.daemon = True
        self._thread.start()

    def stop(self):
        if self._server is not None:
            try:
                self._server.shutdown()
                self._server.server_close()
            finally:
                self._server = None
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None
