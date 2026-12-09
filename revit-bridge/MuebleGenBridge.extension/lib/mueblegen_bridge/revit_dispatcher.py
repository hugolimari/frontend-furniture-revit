# -*- coding: utf-8 -*-
"""Thread-safe Revit ExternalEvent dispatcher for MuebleGen Live Bridge.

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
        self.kind = kind  # "status" | "execute"
        self.payload = payload
        self.done_event = threading.Event()
        self.result = None
        self.error = None


class DirectBridgeExecutor(object):
    """Synchronous pluggable executor used in unit tests and offline dry-runs."""

    def __init__(self, status_fn, execute_fn):
        self._status_fn = status_fn
        self._execute_fn = execute_fn

    def get_revit_status(self, timeout=5.0):
        return self._status_fn()

    def execute_request(self, validated_request, timeout=45.0):
        return self._execute_fn(validated_request)


def create_revit_external_event_executor(uiapp, bridge_cfg):
    """Creates a Revit IExternalEventHandler + ExternalEvent executor bound to Revit's UI thread."""
    from Autodesk.Revit.UI import ExternalEvent, IExternalEventHandler
    from mueblegen_bridge.revit_kernel import execute_bridge_action_in_revit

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
                        job.result = {
                            "revitVersion": str(app.Application.VersionNumber),
                            "activeDocumentType": doc_type,
                            "activeDocumentTitle": doc_title,
                        }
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
                }

        def execute_request(self, validated_request, timeout=45.0):
            return self._dispatch("execute", validated_request, timeout)

    return RevitExternalEventExecutor()
