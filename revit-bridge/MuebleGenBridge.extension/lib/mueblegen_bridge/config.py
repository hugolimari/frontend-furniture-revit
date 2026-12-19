# -*- coding: utf-8 -*-
"""Local configuration storage and secure session token management for KubicBIM / MuebleGen Live Bridge."""

import binascii
import json
import os

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 48621
SCAN_PORTS = (48621, 48622, 48623, 48624, 48625)
MIN_PORT = 1024
MAX_PORT = 65535
DEFAULT_WEB_APP_URL = "http://localhost:5173"
EXTRA_ORIGINS_ENV_VAR = "KUBICBIM_BRIDGE_ALLOWED_ORIGINS"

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


def generate_pairing_code():
    """Generates a human-readable 6-digit visual confirmation code for in-Revit pairing."""
    raw = os.urandom(4)
    val = int(binascii.hexlify(raw), 16) % 1000000
    return "%06d" % val


def default_config_path():
    base = os.environ.get("APPDATA") or os.path.expanduser("~")
    return os.path.join(base, "MuebleGen", "revit_bridge_config.json")


def default_save_directory():
    docs = os.path.join(os.path.expanduser("~"), "Documents", "MuebleGen_Families")
    return docs


def normalize_origin(origin):
    if not isinstance(origin, (str, type(u""))):
        return ""
    cleaned = origin.strip().rstrip("/")
    if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        return ""
    # Strip any path/query/hash component so only scheme://host[:port] remains
    scheme_sep = cleaned.find("://")
    if scheme_sep < 0:
        return ""
    rest = cleaned[scheme_sep + 3 :]
    slash_idx = rest.find("/")
    if slash_idx >= 0:
        rest = rest[:slash_idx]
    q_idx = rest.find("?")
    if q_idx >= 0:
        rest = rest[:q_idx]
    h_idx = rest.find("#")
    if h_idx >= 0:
        rest = rest[:h_idx]
    if not rest:
        return ""
    return cleaned[: scheme_sep + 3] + rest


def normalize_web_app_url(url):
    if not isinstance(url, (str, type(u""))):
        return DEFAULT_WEB_APP_URL
    cleaned = url.strip()
    if not cleaned:
        return DEFAULT_WEB_APP_URL
    if cleaned.startswith("http://") or cleaned.startswith("https://"):
        return cleaned.split("#", 1)[0]
    return DEFAULT_WEB_APP_URL


def normalize_port(port):
    try:
        p = int(port)
    except Exception:
        return DEFAULT_PORT
    if p < MIN_PORT or p > MAX_PORT:
        return DEFAULT_PORT
    return p


def _collect_env_allowed_origins():
    raw = os.environ.get(EXTRA_ORIGINS_ENV_VAR) or ""
    if not raw.strip():
        return []
    out = []
    for item in raw.split(","):
        norm = normalize_origin(item)
        if norm and norm not in out:
            out.append(norm)
    return out


def load_bridge_config(config_path=None):
    """Loads persisted local bridge settings (never trusts remote host overrides)."""
    path = config_path or default_config_path()
    cfg = {
        "host": DEFAULT_HOST,
        "port": DEFAULT_PORT,
        "allowedOrigins": list(DEFAULT_ALLOWED_ORIGINS),
        "webAppUrl": DEFAULT_WEB_APP_URL,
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
                        if norm and norm not in cleaned:
                            cleaned.append(norm)
                    if cleaned:
                        cfg["allowedOrigins"] = cleaned
                if isinstance(data.get("webAppUrl"), (str, type(u""))):
                    cfg["webAppUrl"] = normalize_web_app_url(data["webAppUrl"])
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

    # Merge any environment-provided allowed origins and the webAppUrl origin
    for extra in _collect_env_allowed_origins():
        if extra not in cfg["allowedOrigins"]:
            cfg["allowedOrigins"].append(extra)
    web_origin = normalize_origin(cfg.get("webAppUrl") or "")
    if web_origin and web_origin not in cfg["allowedOrigins"]:
        cfg["allowedOrigins"].append(web_origin)

    # Always enforce loopback binding regardless of file contents
    cfg["host"] = DEFAULT_HOST
    return cfg


def save_bridge_config(cfg, config_path=None):
    """Persists non-secret bridge settings (session tokens are ephemeral by default)."""
    path = config_path or default_config_path()
    parent = os.path.dirname(path)
    if parent and not os.path.isdir(parent):
        os.makedirs(parent)
    web_url = normalize_web_app_url(cfg.get("webAppUrl", DEFAULT_WEB_APP_URL))
    origins = list(cfg.get("allowedOrigins") or DEFAULT_ALLOWED_ORIGINS)
    web_origin = normalize_origin(web_url)
    if web_origin and web_origin not in origins:
        origins.append(web_origin)
    payload = {
        "port": normalize_port(cfg.get("port", DEFAULT_PORT)),
        "allowedOrigins": origins,
        "webAppUrl": web_url,
        "defaultRftPath": (cfg.get("defaultRftPath") or "").strip(),
        "categoryRftPaths": dict(cfg.get("categoryRftPaths") or {}),
        "defaultSaveDirectory": (cfg.get("defaultSaveDirectory") or default_save_directory()).strip(),
        "requestTimeoutSeconds": int(cfg.get("requestTimeoutSeconds", 45)),
    }
    raw = json.dumps(payload, indent=2, sort_keys=True)
    with open(path, "wb") as fh:
        fh.write(raw.encode("utf-8"))
    return path
