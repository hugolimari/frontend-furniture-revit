# -*- coding: utf-8 -*-
"""Local configuration storage and secure session token management for MuebleGen Live Bridge."""

import binascii
import json
import os

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 48621
MIN_PORT = 1024
MAX_PORT = 65535

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def generate_session_token(num_bytes=24):
    """Generates a cryptographically strong hex session token (48 ASCII chars by default)."""
    raw = os.urandom(num_bytes)
    token = binascii.hexlify(raw)
    if not isinstance(token, str):
        token = token.decode("ascii")
    return token


def default_config_path():
    base = os.environ.get("APPDATA") or os.path.expanduser("~")
    return os.path.join(base, "MuebleGen", "revit_bridge_config.json")


def default_save_directory():
    docs = os.path.join(os.path.expanduser("~"), "Documents", "MuebleGen_Families")
    return docs


def normalize_origin(origin):
    if not isinstance(origin, (str, type(u""))):
        return ""
    return origin.strip().rstrip("/")


def normalize_port(port):
    try:
        p = int(port)
    except Exception:
        return DEFAULT_PORT
    if p < MIN_PORT or p > MAX_PORT:
        return DEFAULT_PORT
    return p


def load_bridge_config(config_path=None):
    """Loads persisted local bridge settings (never trusts remote host overrides)."""
    path = config_path or default_config_path()
    cfg = {
        "host": DEFAULT_HOST,
        "port": DEFAULT_PORT,
        "allowedOrigins": list(DEFAULT_ALLOWED_ORIGINS),
        "defaultRftPath": "",
        "categoryRftPaths": {},
        "defaultSaveDirectory": default_save_directory(),
        "requestTimeoutSeconds": 45,
    }
    if os.path.isfile(path):
        try:
            with open(path, "rb") as fh:
                data = json.loads(fh.read().decode("utf-8"))
            if isinstance(data, dict):
                cfg["port"] = normalize_port(data.get("port", DEFAULT_PORT))
                raw_origins = data.get("allowedOrigins")
                if isinstance(raw_origins, list):
                    cleaned = []
                    for orig in raw_origins:
                        norm = normalize_origin(orig)
                        if norm and (norm.startswith("http://") or norm.startswith("https://")):
                            if norm not in cleaned:
                                cleaned.append(norm)
                    if cleaned:
                        cfg["allowedOrigins"] = cleaned
                if isinstance(data.get("defaultRftPath"), (str, type(u""))):
                    cfg["defaultRftPath"] = data["defaultRftPath"].strip()
                if isinstance(data.get("categoryRftPaths"), dict):
                    cleaned_map = {}
                    for k, v in data["categoryRftPaths"].items():
                        if isinstance(k, (str, type(u""))) and isinstance(v, (str, type(u""))):
                            cleaned_map[k.strip()] = v.strip()
                    cfg["categoryRftPaths"] = cleaned_map
                if isinstance(data.get("defaultSaveDirectory"), (str, type(u""))):
                    if data["defaultSaveDirectory"].strip():
                        cfg["defaultSaveDirectory"] = data["defaultSaveDirectory"].strip()
                timeout = data.get("requestTimeoutSeconds")
                if isinstance(timeout, (int, float)) and 5 <= timeout <= 300:
                    cfg["requestTimeoutSeconds"] = int(timeout)
        except Exception:
            pass
    # Always enforce loopback binding regardless of file contents
    cfg["host"] = DEFAULT_HOST
    return cfg


def save_bridge_config(cfg, config_path=None):
    """Persists non-secret bridge settings (session tokens are ephemeral by default)."""
    path = config_path or default_config_path()
    parent = os.path.dirname(path)
    if parent and not os.path.isdir(parent):
        os.makedirs(parent)
    payload = {
        "port": normalize_port(cfg.get("port", DEFAULT_PORT)),
        "allowedOrigins": list(cfg.get("allowedOrigins") or DEFAULT_ALLOWED_ORIGINS),
        "defaultRftPath": (cfg.get("defaultRftPath") or "").strip(),
        "categoryRftPaths": dict(cfg.get("categoryRftPaths") or {}),
        "defaultSaveDirectory": (cfg.get("defaultSaveDirectory") or default_save_directory()).strip(),
        "requestTimeoutSeconds": int(cfg.get("requestTimeoutSeconds", 45)),
    }
    raw = json.dumps(payload, indent=2, sort_keys=True)
    with open(path, "wb") as fh:
        fh.write(raw.encode("utf-8"))
    return path
