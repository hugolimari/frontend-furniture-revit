# -*- coding: utf-8 -*-
"""Thread-safe Revit ExternalEvent dispatcher for KubicBIM / MuebleGen Live Bridge.

HTTP requests arrive on a daemon background thread and must NEVER touch the Revit API
directly. This module queues each request and raises a Revit ExternalEvent so execution
happens cleanly on Revit's main UI thread.
"""

import threading

try:
    import Queue as queue_mod  # IronPython 2.7
except ImportError:
    import queue as queue_mod  # Python 3


class BridgeJob(object):
    def __init__(self, kind, payload=None):
        self.kind = kind  # "status" | "execute" | "pair"
        self.payload = payload
        self.done_event = threading.Event()
        self.result = None
        self.error = None


class DirectBridgeExecutor(object):
    """Synchronous pluggable executor used in unit tests, offline dry-runs, and mock bridge."""

    def __init__(self, status_fn, execute_fn, pair_fn=None):
        self._status_fn = status_fn
        self._execute_fn = execute_fn
        self._pair_fn = pair_fn

    def get_revit_status(self, timeout=5.0):
        return self._status_fn()

    def execute_request(self, validated_request, timeout=45.0):
        return self._execute_fn(validated_request)

    def request_pairing(self, origin, client_name, pairing_code, timeout=30.0):
        if self._pair_fn is None:
            return {"approved": False, "reason": "Pairing callback not configured."}
        return self._pair_fn(origin, client_name, pairing_code)


def create_revit_external_event_executor(uiapp, bridge_cfg):
    """Creates a Revit IExternalEventHandler + ExternalEvent executor bound to Revit's UI thread."""
    from Autodesk.Revit.UI import (
        ExternalEvent,
        IExternalEventHandler,
        TaskDialog,
        TaskDialogCommonButtons,
        TaskDialogResult,
    )
    from mueblegen_bridge.revit_kernel import (
        auto_detect_default_rft,
        execute_bridge_action_in_revit,
    )

    job_queue = queue_mod.Queue()

    class MuebleGenExternalHandler(IExternalEventHandler):
        def Execute(self, app):
            while True:
                try:
                    job = job_queue.get_nowait()
                except queue_mod.Empty:
                    break
                try:
                    if job.kind == "status":
                        uidoc = app.ActiveUIDocument
                        if uidoc is None or uidoc.Document is None:
                            doc_type = "none"
                            doc_title = ""
                        elif uidoc.Document.IsFamilyDocument:
                            doc_type = "family"
                            doc_title = uidoc.Document.Title or ""
                        else:
                            doc_type = "project"
                            doc_title = uidoc.Document.Title or ""
                        revit_ver = str(app.Application.VersionNumber)
                        try:
                            fam_tpl_dir = app.Application.FamilyTemplatePath or ""
                        except Exception:
                            fam_tpl_dir = ""
                        detected_rft = auto_detect_default_rft(
                            revit_family_template_path=fam_tpl_dir,
                            revit_version=revit_ver,
                        )
                        job.result = {
                            "revitVersion": revit_ver,
                            "activeDocumentType": doc_type,
                            "activeDocumentTitle": doc_title,
                            "familyTemplatePath": fam_tpl_dir,
                            "detectedRftPath": detected_rft or "",
                        }
                    elif job.kind == "pair":
                        req_origin = (job.payload or {}).get("origin") or "(local)"
                        client_name = (job.payload or {}).get("clientName") or "KubicBIM Web"
                        code = (job.payload or {}).get("pairingCode") or ""
                        code_fmt = ("%s-%s" % (code[:3], code[3:])) if len(code) == 6 else code

                        td = TaskDialog(u"Autorizar conexión con KubicBIM")
                        td.MainInstruction = u"¿Autorizar a %s a enviar muebles a este Revit?" % client_name
                        td.MainContent = (
                            u"Origen web: %s\n"
                            u"Código de verificación: %s\n\n"
                            u"Solo se enviará geometría JSON validada (cero ejecución de código remoto). "
                            u"Pulsa Sí si acabas de solicitar la vinculación desde tu navegador."
                        ) % (req_origin, code_fmt)
                        td.CommonButtons = TaskDialogCommonButtons.Yes | TaskDialogCommonButtons.No
                        td.DefaultButton = TaskDialogResult.Yes
                        res = td.Show()
                        job.result = {"approved": res == TaskDialogResult.Yes}
                    elif job.kind == "execute":
                        job.result = execute_bridge_action_in_revit(app, job.payload, bridge_cfg)
                except Exception as ex:
                    job.error = ex
                finally:
                    job.done_event.set()

        def GetName(self):
            return "MuebleGen Live Bridge ExternalEvent Handler"

    handler = MuebleGenExternalHandler()
    ext_event = ExternalEvent.Create(handler)

    class RevitExternalEventExecutor(object):
        def _dispatch(self, kind, payload, timeout):
            job = BridgeJob(kind, payload)
            job_queue.put(job)
            ext_event.Raise()
            finished = job.done_event.wait(timeout)
            if not finished:
                raise RuntimeError(
                    u"Tiempo de espera agotado esperando al hilo principal de Revit (¿hay un diálogo abierto en Revit?)."
                )
            if job.error is not None:
                raise job.error
            return job.result

        def get_revit_status(self, timeout=5.0):
            try:
                return self._dispatch("status", None, timeout)
            except Exception:
                return {
                    "revitVersion": str(uiapp.Application.VersionNumber) if uiapp else "",
                    "activeDocumentType": "none",
                    "activeDocumentTitle": "",
                    "familyTemplatePath": "",
                    "detectedRftPath": "",
                }

        def request_pairing(self, origin, client_name, pairing_code, timeout=30.0):
            return self._dispatch(
                "pair",
                {"origin": origin, "clientName": client_name, "pairingCode": pairing_code},
                timeout,
            )

        def execute_request(self, validated_request, timeout=45.0):
            return self._dispatch("execute", validated_request, timeout)

    return RevitExternalEventExecutor()
