# -*- coding: utf-8 -*-
"""Local Revit Bridge simulator (Python 3) for testing KubicBIM Web <-> Bridge UX without Revit.

Usage:
    python revit-bridge/mock_bridge.py [--port 48621] [--doc-type project|family|none] [--auto-approve]
"""

import argparse
import json
import os
import sys
import time

BRIDGE_LIB = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "MuebleGenBridge.extension", "lib")
)
if BRIDGE_LIB not in sys.path:
    sys.path.insert(0, BRIDGE_LIB)

from mueblegen_bridge.config import (  # noqa: E402
    DEFAULT_HOST,
    DEFAULT_PORT,
    generate_session_token,
    load_bridge_config,
)
from mueblegen_bridge.http_server import BridgeServerController  # noqa: E402
from mueblegen_bridge.revit_dispatcher import DirectBridgeExecutor  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="KubicBIM Local Revit Bridge Simulator (no Revit required)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Local loopback port (default: 48621)")
    parser.add_argument(
        "--doc-type",
        choices=("family", "project", "none"),
        default="project",
        help="Simulated active Revit document type",
    )
    parser.add_argument("--revit-version", default="2027", help="Simulated Revit version")
    parser.add_argument(
        "--auto-approve",
        action="store_true",
        default=True,
        help="Automatically approve POST /api/v1/pair requests (default: true)",
    )
    parser.add_argument(
        "--save-dir",
        default=os.path.join(os.path.dirname(__file__), ".mock_received"),
        help="Directory where received ModelIR JSON payloads are saved for inspection",
    )
    args = parser.parse_args()

    cfg = load_bridge_config()
    token = generate_session_token()
    doc_title = (
        "Proyecto_Demo.rvt"
        if args.doc_type == "project"
        else ("Familia_Demo.rfa" if args.doc_type == "family" else "")
    )

    def get_status():
        return {
            "revitVersion": str(args.revit_version),
            "activeDocumentType": args.doc_type,
            "activeDocumentTitle": doc_title,
            "detectedRftPath": r"C:\ProgramData\Autodesk\RVT 2027\Family Templates\Spanish\Mobiliario métrico.rft",
        }

    def handle_pair(origin, client_name, code):
        print("[PAIR] Solicitud recibida de %s (%s) — codigo: %s-%s" % (client_name, origin, code[:3], code[3:]))
        return {"approved": bool(args.auto_approve)}

    def handle_execute(validated_request):
        os.makedirs(args.save_dir, exist_ok=True)
        req_id = validated_request["requestId"]
        model = validated_request["model"]
        action = validated_request["action"]
        out_path = os.path.join(args.save_dir, "%s_%s.json" % (req_id, model["templateId"]))
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump(validated_request, fh, indent=2, ensure_ascii=False)

        solids = len([p for p in model["primitives"] if not p.get("isVoid")])
        print(
            "[SEND] %s | template=%s | type=%s | solids=%d | guardado en %s"
            % (action, model["templateId"], model["typeName"], solids, out_path)
        )
        summary = {
            "solids": solids,
            "materialParams": len(model.get("materials") or []),
            "referencePlanes": 5,
            "symbolicLines": len(model.get("symbolicLines") or []),
            "mepConnectors": len(model.get("connectors") or []),
            "familyTypes": 1 + len(model.get("typeVariants") or []),
            "sharedParams": 0,
            "familyName": model["typeName"],
        }
        if action == "create_and_load_rvt":
            summary["savedRfaPath"] = out_path.replace(".json", ".rfa")
            summary["loadedIntoProject"] = True
            msg = "[SIMULADOR] Familia '%s' validada y lista para cargar en %s." % (
                model["typeName"],
                doc_title or "proyecto .rvt",
            )
        else:
            msg = "[SIMULADOR] Familia '%s' validada (%d solidos)." % (model["typeName"], solids)
        return {"ok": True, "message": msg, "summary": summary}

    executor = DirectBridgeExecutor(get_status, handle_execute, handle_pair)
    controller = BridgeServerController(
        port=args.port,
        session_token=token,
        allowed_origins=cfg["allowedOrigins"],
        executor=executor,
        bridge_cfg=cfg,
        auto_port_fallback=True,
    )
    controller.start()

    print("=" * 68)
    print(" KubicBIM Revit Bridge SIMULATOR activo")
    print(" URL local : http://%s:%d" % (DEFAULT_HOST, controller.bound_port))
    print(" Revit sim : Revit %s (%s: %s)" % (args.revit_version, args.doc_type, doc_title or "ninguno"))
    print(" Token     : %s" % token)
    print(" Link 1-clic: http://localhost:5173/#bridge-pair=%s&port=%d" % (token, controller.bound_port))
    print(" Presiona Ctrl+C para detener.")
    print("=" * 68)

    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nDeteniendo simulador...")
    finally:
        controller.stop()


if __name__ == "__main__":
    main()
