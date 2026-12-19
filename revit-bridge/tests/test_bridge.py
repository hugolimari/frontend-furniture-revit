# -*- coding: utf-8 -*-
"""Automated test suite for MuebleGen Live Bridge (protocol, zero-RCE security, CORS, auth, HTTP server)."""

import copy
import json
import os
import sys
import tempfile
import unittest

try:
    import httplib as http_client  # Python 2
except ImportError:
    import http.client as http_client  # Python 3

BRIDGE_LIB = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "MuebleGenBridge.extension", "lib")
)
if BRIDGE_LIB not in sys.path:
    sys.path.insert(0, BRIDGE_LIB)

from mueblegen_bridge.config import (  # noqa: E402
    DEFAULT_HOST,
    generate_session_token,
    load_bridge_config,
    save_bridge_config,
)
from mueblegen_bridge.http_server import BridgeServerController  # noqa: E402
from mueblegen_bridge.protocol import (  # noqa: E402
    PROTOCOL_VERSION,
    ProtocolValidationError,
    SERVICE_ID,
    TOKEN_HEADER,
    constant_time_token_equals,
    is_origin_allowed,
    validate_bridge_request,
)
from mueblegen_bridge.revit_dispatcher import DirectBridgeExecutor  # noqa: E402
from mueblegen_bridge.revit_kernel import (  # noqa: E402
    auto_detect_default_rft,
    discover_rft_template_path,
    resolve_rfa_save_path,
    resolve_rft_template_path,
    sanitize_filename_stem,
)


def make_valid_request(action="generate_active_rfa"):
    return {
        "protocolVersion": 1,
        "requestId": "req_test_001",
        "action": action,
        "model": {
            "templateId": "estanteria",
            "typeName": "Estanteria_160x40x200",
            "category": "OST_Furniture",
            "originMode": "corner",
            "frontSideLabel": "-Y",
            "primitives": [
                {
                    "kind": "box",
                    "id": "base_panel",
                    "x1": 0.0,
                    "y1": 0.0,
                    "x2": 1.6,
                    "y2": 0.4,
                    "zIni": 0.0,
                    "zFin": 0.025,
                    "materialId": "estructura",
                    "lod": {"coarse": True, "medium": True, "fine": True, "plan": True},
                    "partRole": "panel",
                    "subcategory": "Estructura",
                }
            ],
            "symbolicLines": [
                {
                    "kind": "line",
                    "id": "sym_front",
                    "x1": 0.0,
                    "y1": 0.0,
                    "x2": 1.6,
                    "y2": 0.0,
                    "z": 0.0,
                    "subcategory": "Lineas_Simbolicas",
                }
            ],
            "connectors": [
                {
                    "id": "mep_elec_1",
                    "kind": "electrical",
                    "label": "Toma 120V",
                    "position": [0.8, 0.35, 0.4],
                    "normal": [0.0, 1.0, 0.0],
                    "voltage": 120,
                    "apparentLoadVA": 300,
                }
            ],
            "materials": [
                {
                    "id": "estructura",
                    "revitName": "Melamina Roble",
                    "paramName": "Mat_Estructura",
                    "label": {"es": "Estructura", "en": "Frame"},
                    "rgb": [196, 164, 124],
                    "shininess": 45,
                    "smoothness": 55,
                }
            ],
            "infoParams": [{"revitName": "Info_Ancho_Total_X", "meters": 1.6}],
            "visibilityParams": [
                {"id": "Mostrar_Puertas", "revitName": "Mostrar_Puertas", "defaultValue": False}
            ],
            "derivedParams": [
                {
                    "id": "Ocultar_Puertas",
                    "revitName": "Ocultar_Puertas",
                    "op": "not",
                    "sourceRevitName": "Mostrar_Puertas",
                    "resolvedValue": True,
                }
            ],
            "identity": {
                "description": "Estanteria modular parametrica",
                "typeComments": "Generado por MuebleGen",
                "manufacturer": "Estudio Patito",
                "unitCost": 450.0,
            },
            "fullBounds": [0.0, 1.6, 0.0, 0.4, 0.0, 2.0],
            "activeBounds": [0.0, 1.6, 0.0, 0.4, 0.0, 2.0],
        },
    }


def _http_call(port, path, method="GET", headers=None, body_bytes=None):
    conn = http_client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        conn.request(method, path, body=body_bytes, headers=headers or {})
        resp = conn.getresponse()
        raw = resp.read().decode("utf-8")
        hdrs = dict(resp.getheaders())
        return resp.status, hdrs, raw
    finally:
        conn.close()


class ProtocolAndSecurityTest(unittest.TestCase):
    def test_accepts_valid_model_ir_request(self):
        req = make_valid_request("generate_active_rfa")
        validated = validate_bridge_request(req)
        self.assertEqual(validated["protocolVersion"], PROTOCOL_VERSION)
        self.assertEqual(validated["action"], "generate_active_rfa")
        self.assertEqual(validated["model"]["typeName"], "Estanteria_160x40x200")

    def test_rejects_arbitrary_python_or_unknown_fields_zero_rce(self):
        for bad_key in ("python", "script", "code", "exec", "eval", "command"):
            req = make_valid_request()
            req[bad_key] = "import os; os.system('whoami')"
            with self.assertRaises(ProtocolValidationError) as ctx:
                validate_bridge_request(req)
            self.assertEqual(ctx.exception.code, "FORBIDDEN_FIELD")

        req_model_bad = make_valid_request()
        req_model_bad["model"]["script"] = "print('rce')"
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(req_model_bad)
        self.assertEqual(ctx.exception.code, "FORBIDDEN_FIELD")

    def test_rejects_invalid_category_action_and_brep_violations(self):
        bad_cat = make_valid_request()
        bad_cat["model"]["category"] = "OST_Walls"
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(bad_cat)
        self.assertEqual(ctx.exception.code, "INVALID_CATEGORY")

        bad_action = make_valid_request("run_shell")
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(bad_action)
        self.assertEqual(ctx.exception.code, "INVALID_ACTION")

        short_box = make_valid_request()
        short_box["model"]["primitives"][0]["zFin"] = 0.001
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(short_box)
        self.assertEqual(ctx.exception.code, "SHORT_HEIGHT")

    def test_rejects_path_traversal_and_bad_rft_extension_in_options(self):
        req = make_valid_request("create_and_load_rvt")
        req["options"] = {"familyFileName": "../../evil"}
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(req)
        self.assertEqual(ctx.exception.code, "INVALID_FAMILY_FILENAME")

        req_bs = make_valid_request("create_and_load_rvt")
        req_bs["options"] = {"familyFileName": "..\\evil"}
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(req_bs)
        self.assertEqual(ctx.exception.code, "FORBIDDEN_REVIT_CHARS")

        req2 = make_valid_request("create_and_load_rvt")
        req2["options"] = {"familyFileName": "..evil"}
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(req2)
        self.assertEqual(ctx.exception.code, "INVALID_FAMILY_FILENAME")

        req3 = make_valid_request("create_and_load_rvt")
        req3["options"] = {"rftPath": "C:\\Temp\\malicious.py"}
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(req3)
        self.assertEqual(ctx.exception.code, "INVALID_RFT_EXTENSION")

    def test_cors_and_token_helpers(self):
        allowed = ["http://localhost:5173", "http://127.0.0.1:4173"]
        self.assertTrue(is_origin_allowed("http://localhost:5173", allowed))
        self.assertTrue(is_origin_allowed("http://127.0.0.1:4173/", allowed))
        self.assertFalse(is_origin_allowed("https://evil.example.com", allowed))
        self.assertFalse(is_origin_allowed("null", allowed))

        tok = generate_session_token()
        self.assertGreaterEqual(len(tok), 32)
        self.assertTrue(constant_time_token_equals(tok, tok))
        self.assertFalse(constant_time_token_equals(tok + "x", tok))
        self.assertFalse(constant_time_token_equals("", tok))

    def test_config_roundtrip_enforces_loopback_host(self):
        tmpdir = tempfile.mkdtemp()
        cfg_path = os.path.join(tmpdir, "bridge.json")
        save_bridge_config(
            {
                "port": 49111,
                "allowedOrigins": ["http://localhost:5173"],
                "defaultRftPath": "C:\\Templates\\Metric Furniture.rft",
                "defaultSaveDirectory": tmpdir,
            },
            cfg_path,
        )
        loaded = load_bridge_config(cfg_path)
        self.assertEqual(loaded["host"], DEFAULT_HOST)
        self.assertEqual(loaded["port"], 49111)
        self.assertEqual(loaded["defaultRftPath"], "C:\\Templates\\Metric Furniture.rft")

    def test_rft_and_rfa_path_resolution(self):
        tmpdir = tempfile.mkdtemp()
        rft_file = os.path.join(tmpdir, "Metric Furniture.rft")
        with open(rft_file, "wb") as fh:
            fh.write(b"fake-rft")
        resolved = resolve_rft_template_path(
            "OST_Furniture",
            {},
            {"categoryRftPaths": {"OST_Furniture": rft_file}},
        )
        self.assertEqual(resolved, rft_file)

        save_path, stem = resolve_rfa_save_path(
            {"templateId": "estanteria", "typeName": "Tipo Pro"},
            {"saveDirectory": tmpdir, "familyFileName": "Estanteria_Custom"},
            {},
        )
        self.assertEqual(stem, "Estanteria_Custom")
        self.assertTrue(save_path.endswith("Estanteria_Custom.rfa"))
        self.assertEqual(sanitize_filename_stem("bad:name/test"), "bad_name_test")


class BridgeHttpServerTest(unittest.TestCase):
    def setUp(self):
        self.token = "test_session_token_1234567890abcdef"
        self.allowed_origins = ["http://localhost:5173", "http://127.0.0.1:4173"]
        self.executed = []

        def fake_status():
            return {
                "revitVersion": "2026",
                "activeDocumentType": "family",
                "activeDocumentTitle": "Estanteria.rfa",
            }

        def fake_execute(validated_req):
            self.executed.append(validated_req)
            if validated_req["action"] == "create_and_load_rvt":
                return {
                    "ok": True,
                    "message": "Created from .rft and loaded into .rvt.",
                    "summary": {
                        "solids": len(validated_req["model"]["primitives"]),
                        "materialParams": len(validated_req["model"]["materials"]),
                        "referencePlanes": 5,
                        "symbolicLines": len(validated_req["model"].get("symbolicLines") or []),
                        "mepConnectors": len(validated_req["model"].get("connectors") or []),
                        "familyTypes": 1,
                        "sharedParams": 0,
                        "savedRfaPath": "C:\\Families\\Estanteria.rfa",
                        "loadedIntoProject": True,
                        "familyName": "Estanteria",
                    },
                }
            return {
                "ok": True,
                "message": "Generated in active .rfa.",
                "summary": {
                    "solids": len(validated_req["model"]["primitives"]),
                    "materialParams": len(validated_req["model"]["materials"]),
                    "referencePlanes": 5,
                    "symbolicLines": 1,
                    "mepConnectors": 1,
                    "familyTypes": 1,
                    "sharedParams": 0,
                    "familyName": "Estanteria.rfa",
                },
            }

        executor = DirectBridgeExecutor(fake_status, fake_execute)
        # Bind on ephemeral port via create_bridge_http_server workaround: use a high test port
        self.controller = BridgeServerController(
            port=48973,
            session_token=self.token,
            allowed_origins=self.allowed_origins,
            executor=executor,
            bridge_cfg={
                "defaultRftPath": "C:\\Templates\\Metric Furniture.rft",
                "defaultSaveDirectory": "C:\\Families",
            },
        )
        self.controller.start()
        self.port = self.controller.bound_port

    def tearDown(self):
        self.controller.stop()

    def test_health_unauthenticated_hides_local_paths_and_doc_title(self):
        status, headers, raw = _http_call(
            self.port,
            "/api/v1/health",
            method="GET",
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertTrue(data["ok"])
        self.assertEqual(data["service"], SERVICE_ID)
        self.assertFalse(data["authenticated"])
        self.assertNotIn("activeDocumentTitle", data)
        self.assertNotIn("configuredRftPath", data)
        # Strict CORS echo (never '*')
        acao = {k.lower(): v for k, v in headers.items()}.get("access-control-allow-origin")
        self.assertEqual(acao, "http://localhost:5173")

    def test_health_authenticated_exposes_revit_context(self):
        status, _headers, raw = _http_call(
            self.port,
            "/api/v1/health",
            method="GET",
            headers={
                "Origin": "http://127.0.0.1:4173",
                TOKEN_HEADER: self.token,
            },
        )
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertTrue(data["authenticated"])
        self.assertEqual(data["revitVersion"], "2026")
        self.assertEqual(data["activeDocumentType"], "family")
        self.assertEqual(data["activeDocumentTitle"], "Estanteria.rfa")

    def test_rejects_unauthorized_cors_origin_with_403(self):
        status, headers, raw = _http_call(
            self.port,
            "/api/v1/health",
            method="GET",
            headers={"Origin": "https://attacker.example.com"},
        )
        self.assertEqual(status, 403)
        data = json.loads(raw)
        self.assertEqual(data["code"], "ORIGIN_FORBIDDEN")
        acao = {k.lower(): v for k, v in headers.items()}.get("access-control-allow-origin")
        self.assertIsNone(acao)

    def test_cors_preflight_options(self):
        status, headers, _raw = _http_call(
            self.port,
            "/api/v1/send",
            method="OPTIONS",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Private-Network": "true",
            },
        )
        self.assertEqual(status, 204)
        lower = {k.lower(): v for k, v in headers.items()}
        self.assertEqual(lower.get("access-control-allow-origin"), "http://localhost:5173")
        self.assertEqual(lower.get("access-control-allow-private-network"), "true")

    def test_send_rejects_missing_or_invalid_token_with_401(self):
        body = json.dumps(make_valid_request()).encode("utf-8")
        status, _h, raw = _http_call(
            self.port,
            "/api/v1/send",
            method="POST",
            headers={
                "Origin": "http://localhost:5173",
                "Content-Type": "application/json",
                TOKEN_HEADER: "wrong_token_value",
            },
            body_bytes=body,
        )
        self.assertEqual(status, 401)
        self.assertEqual(json.loads(raw)["code"], "UNAUTHORIZED")
        self.assertEqual(len(self.executed), 0)

    def test_send_rejects_malformed_or_rce_payload_with_400(self):
        bad = make_valid_request()
        bad["python"] = "__import__('os').system('calc')"
        body = json.dumps(bad).encode("utf-8")
        status, _h, raw = _http_call(
            self.port,
            "/api/v1/send",
            method="POST",
            headers={
                "Origin": "http://localhost:5173",
                "Content-Type": "application/json",
                TOKEN_HEADER: self.token,
            },
            body_bytes=body,
        )
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(raw)["code"], "FORBIDDEN_FIELD")
        self.assertEqual(len(self.executed), 0)

    def test_send_executes_both_rfa_and_rvt_actions_successfully(self):
        for action in ("generate_active_rfa", "create_and_load_rvt"):
            req = copy.deepcopy(make_valid_request(action))
            if action == "create_and_load_rvt":
                req["options"] = {
                    "rftPath": "C:\\Templates\\Metric Furniture.rft",
                    "saveDirectory": "C:\\Families",
                    "overwriteExisting": True,
                }
            status, _h, raw = _http_call(
                self.port,
                "/api/v1/send",
                method="POST",
                headers={
                    "Origin": "http://localhost:5173",
                    "Content-Type": "application/json",
                    TOKEN_HEADER: self.token,
                },
                body_bytes=json.dumps(req).encode("utf-8"),
            )
            self.assertEqual(status, 200)
            data = json.loads(raw)
            self.assertTrue(data["ok"])
            self.assertEqual(data["action"], action)
            self.assertEqual(data["summary"]["solids"], 1)
            if action == "create_and_load_rvt":
                self.assertTrue(data["summary"]["loadedIntoProject"])
                self.assertEqual(data["summary"]["savedRfaPath"], "C:\\Families\\Estanteria.rfa")

        self.assertEqual(len(self.executed), 2)

    def test_accepts_advanced_primitives_rotation_and_void_cuts(self):
        req = copy.deepcopy(make_valid_request())
        req["model"]["primitives"].extend(
            [
                {
                    "kind": "revolve",
                    "id": "turned_leg",
                    "profile": [[0.01, 0.0], [0.03, 0.0], [0.02, 0.5], [0.01, 0.5]],
                    "axisOrigin": [0.2, 0.2, 0.0],
                    "axisDirection": [0.0, 0.0, 1.0],
                    "angle": 6.283185,
                    "materialId": "estructura",
                    "lod": {"coarse": True, "medium": True, "fine": True, "plan": True},
                    "rotation": [0.0, 0.05, 0.0],
                    "pivot": [0.2, 0.2, 0.25],
                },
                {
                    "kind": "sweep",
                    "id": "faucet_pipe",
                    "profile": {"type": "circle", "cx": 0.0, "cy": 0.0, "radius": 0.012},
                    "path": [
                        {"kind": "line", "start": [0.4, 0.2, 0.0], "end": [0.4, 0.2, 0.2]},
                        {"kind": "arc", "start": [0.4, 0.2, 0.2], "mid": [0.4, 0.16, 0.24], "end": [0.4, 0.12, 0.2]},
                    ],
                    "materialId": "estructura",
                    "lod": {"coarse": False, "medium": True, "fine": True, "plan": False},
                },
                {
                    "kind": "blend",
                    "id": "tapered_foot",
                    "bottomProfile": {"type": "circle", "cx": 0.1, "cy": 0.1, "radius": 0.02},
                    "topProfile": {"type": "circle", "cx": 0.1, "cy": 0.1, "radius": 0.03},
                    "zIni": 0.0,
                    "zFin": 0.15,
                    "materialId": "estructura",
                    "lod": {"coarse": True, "medium": True, "fine": True, "plan": True},
                },
                {
                    "kind": "box",
                    "id": "cutout_void",
                    "x1": 0.3,
                    "y1": 0.1,
                    "x2": 0.5,
                    "y2": 0.3,
                    "zIni": 0.0,
                    "zFin": 0.025,
                    "isVoid": True,
                    "cutTargetIds": ["base_panel"],
                    "materialId": "estructura",
                    "lod": {"coarse": True, "medium": True, "fine": True, "plan": True},
                },
            ]
        )
        validated = validate_bridge_request(req)
        self.assertEqual(len(validated["model"]["primitives"]), 5)

        # Reject self-cut void
        bad_void = copy.deepcopy(req)
        bad_void["model"]["primitives"][-1]["cutTargetIds"] = ["cutout_void"]
        with self.assertRaises(ProtocolValidationError) as ctx:
            validate_bridge_request(bad_void)
        self.assertEqual(ctx.exception.code, "INVALID_VOID_CUT")


class TestBridgePairingAndAutoRft(unittest.TestCase):
    def setUp(self):
        self.token = generate_session_token()
        self.allow_pair = True
        self.pair_calls = []

        def status_fn():
            return {
                "revitVersion": "2027",
                "activeDocumentType": "project",
                "activeDocumentTitle": "Proyecto1.rvt",
                "detectedRftPath": "C:\\Templates\\Mobiliario metrico.rft",
            }

        def pair_fn(origin, client_name, code):
            self.pair_calls.append((origin, client_name, code))
            return {"approved": self.allow_pair}

        self.executor = DirectBridgeExecutor(status_fn, lambda req: {"ok": True}, pair_fn)
        self.controller = BridgeServerController(
            port=0,
            session_token=self.token,
            allowed_origins=["http://localhost:5173", "https://app.kubicbim.example"],
            executor=self.executor,
            bridge_cfg={},
        )
        self.controller.start()
        self.port = self.controller.bound_port

    def tearDown(self):
        self.controller.stop()

    def test_health_reports_pairing_supported_and_detected_rft(self):
        status, _h, raw = _http_call(
            self.port,
            "/api/v1/health",
            method="GET",
            headers={"Origin": "http://localhost:5173", TOKEN_HEADER: self.token},
        )
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertTrue(data["pairingSupported"])
        self.assertEqual(data["detectedRftPath"], "C:\\Templates\\Mobiliario metrico.rft")

    def test_pair_returns_session_token_when_approved_in_revit(self):
        payload = json.dumps(
            {"protocolVersion": 1, "clientName": "KubicBIM Web", "pairingCode": "482910"}
        ).encode("utf-8")
        status, _h, raw = _http_call(
            self.port,
            "/api/v1/pair",
            method="POST",
            headers={
                "Origin": "https://app.kubicbim.example",
                "Content-Type": "application/json",
            },
            body_bytes=payload,
        )
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertTrue(data["ok"])
        self.assertEqual(data["token"], self.token)
        self.assertEqual(data["pairingCode"], "482910")
        self.assertEqual(data["revitVersion"], "2027")
        self.assertEqual(data["activeDocumentType"], "project")
        self.assertEqual(self.pair_calls[0], ("https://app.kubicbim.example", "KubicBIM Web", "482910"))

    def test_pair_returns_403_when_declined_or_forbidden_origin(self):
        self.allow_pair = False
        status, _h, raw = _http_call(
            self.port,
            "/api/v1/pair",
            method="POST",
            headers={"Origin": "http://localhost:5173", "Content-Type": "application/json"},
            body_bytes=b"{}",
        )
        self.assertEqual(status, 403)
        self.assertEqual(json.loads(raw)["code"], "PAIRING_DENIED")

        self.allow_pair = True
        status2, _h2, raw2 = _http_call(
            self.port,
            "/api/v1/pair",
            method="POST",
            headers={"Origin": "https://evil.example.com", "Content-Type": "application/json"},
            body_bytes=b"{}",
        )
        self.assertEqual(status2, 403)
        self.assertEqual(json.loads(raw2)["code"], "ORIGIN_FORBIDDEN")

    def test_auto_discovers_localized_rft_templates_by_category(self):
        tmp_dir = tempfile.mkdtemp(prefix="kubicbim_rft_")
        try:
            furn_path = os.path.join(tmp_dir, "Mobiliario metrico.rft")
            case_path = os.path.join(tmp_dir, "Metric Casework.rft")
            gen_path = os.path.join(tmp_dir, "Metric Generic Model.rft")
            for p in (furn_path, case_path, gen_path):
                with open(p, "wb") as fh:
                    fh.write(b"mock_rft")

            self.assertEqual(
                discover_rft_template_path("OST_Furniture", revit_family_template_path=tmp_dir),
                furn_path,
            )
            self.assertEqual(
                discover_rft_template_path("OST_Casework", revit_family_template_path=tmp_dir),
                case_path,
            )
            # Falls back to generic model when plumbing template is absent
            self.assertEqual(
                discover_rft_template_path("OST_PlumbingFixtures", revit_family_template_path=tmp_dir),
                gen_path,
            )
            self.assertEqual(auto_detect_default_rft(revit_family_template_path=tmp_dir), furn_path)
            self.assertEqual(
                resolve_rft_template_path("OST_Casework", {}, {}, revit_family_template_path=tmp_dir),
                case_path,
            )
        finally:
            for name in os.listdir(tmp_dir):
                os.remove(os.path.join(tmp_dir, name))
            os.rmdir(tmp_dir)


if __name__ == "__main__":
    unittest.main()
