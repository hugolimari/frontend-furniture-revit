# -*- coding: utf-8 -*-
#! python2
"""pyRevit pushbutton entrypoint for MuebleGen Live Bridge (Revit 2024-2027).

Runs a loopback-only HTTP server on 127.0.0.1:<port> with an ephemeral session token
and restricted CORS. Accepts ONLY schema-validated ModelIR JSON payloads and executes
the static embedded Revit kernel on Revit's UI thread via ExternalEvent.
"""

import os
import sys

if sys.version_info[0] != 2:
    raise Exception("MuebleGen Live Bridge requiere IronPython 2.7 (#! python2) dentro de pyRevit.")

from Autodesk.Revit.UI import (
    TaskDialog,
    TaskDialogCommandLinkId,
    TaskDialogCommonButtons,
    TaskDialogResult,
)

from mueblegen_bridge import BRIDGE_VERSION
from mueblegen_bridge.config import (
    DEFAULT_HOST,
    default_config_path,
    generate_session_token,
    load_bridge_config,
    save_bridge_config,
)
from mueblegen_bridge.http_server import BridgeServerController
from mueblegen_bridge.revit_dispatcher import create_revit_external_event_executor

ENV_KEY = "MUEBLEGEN_LIVE_BRIDGE_CONTROLLER"


def _get_uiapp():
    try:
        return __revit__  # noqa: F821
    except NameError:
        from pyrevit import HOST_APP
        return HOST_APP.uiapp


def _get_stored_controller():
    try:
        from pyrevit import script
        return script.get_envvar(ENV_KEY)
    except Exception:
        return getattr(sys, "_mueblegen_bridge_controller", None)


def _set_stored_controller(ctrl):
    try:
        from pyrevit import script
        script.set_envvar(ENV_KEY, ctrl)
    except Exception:
        setattr(sys, "_mueblegen_bridge_controller", ctrl)


def _copy_to_clipboard(text):
    try:
        import clr
        clr.AddReference("System.Windows.Forms")
        from System.Windows.Forms import Clipboard
        Clipboard.SetText(text)
        return True
    except Exception:
        return False


def _configure_rft_dialog(cfg):
    try:
        import clr
        clr.AddReference("System.Windows.Forms")
        from System.Windows.Forms import DialogResult, OpenFileDialog

        dlg = OpenFileDialog()
        dlg.Title = "Selecciona la plantilla métrica por defecto (.rft) para MuebleGen Live Bridge"
        dlg.Filter = "Revit Family Templates (*.rft)|*.rft"
        if cfg.get("defaultRftPath") and os.path.isdir(os.path.dirname(cfg["defaultRftPath"])):
            dlg.InitialDirectory = os.path.dirname(cfg["defaultRftPath"])
        if dlg.ShowDialog() == DialogResult.OK and dlg.FileName:
            cfg["defaultRftPath"] = dlg.FileName
            save_bridge_config(cfg)
            return dlg.FileName
    except Exception:
        pass
    return None


def main():
    uiapp = _get_uiapp()
    try:
        revit_ver = int(uiapp.Application.VersionNumber)
    except Exception:
        revit_ver = None

    if revit_ver is not None and revit_ver < 2024:
        TaskDialog.Show(
            "MuebleGen Live Bridge",
            u"MuebleGen Live Bridge requiere Autodesk Revit 2024-2027 (detectado: Revit %d)." % revit_ver,
        )
        return

    cfg = load_bridge_config()
    ctrl = _get_stored_controller()

    if ctrl is not None and ctrl.is_running:
        td = TaskDialog("MuebleGen Live Bridge v%s" % BRIDGE_VERSION)
        td.MainInstruction = u"Puente local ACTIVO en http://%s:%d" % (DEFAULT_HOST, ctrl.bound_port)
        td.MainContent = (
            u"Token de sesión actual:\n%s\n\n"
            u"Orígenes CORS autorizados:\n%s\n\n"
            u"Plantilla .rft por defecto:\n%s\n\n"
            u"Carpeta de guardado .rfa:\n%s\n\n"
            u"Archivo de configuración:\n%s"
        ) % (
            ctrl.session_token,
            ", ".join(ctrl.allowed_origins),
            cfg.get("defaultRftPath") or u"(sin configurar)",
            cfg.get("defaultSaveDirectory") or u"(predeterminada)",
            default_config_path(),
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink1,
            u"Copiar token de sesión al portapapeles",
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink2,
            u"Seleccionar plantilla .rft por defecto (para cargar en .rvt)",
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink3,
            u"Detener MuebleGen Live Bridge",
        )
        td.CommonButtons = TaskDialogCommonButtons.Close
        res = td.Show()

        if res == TaskDialogResult.CommandLink1:
            copied = _copy_to_clipboard(ctrl.session_token)
            TaskDialog.Show(
                "MuebleGen Live Bridge",
                u"Token copiado al portapapeles. Pégalo en MuebleGen Web -> Exportar -> Puente Revit."
                if copied
                else u"Token de sesión: %s" % ctrl.session_token,
            )
        elif res == TaskDialogResult.CommandLink2:
            chosen = _configure_rft_dialog(cfg)
            if chosen:
                ctrl.bridge_cfg["defaultRftPath"] = chosen
                TaskDialog.Show("MuebleGen Live Bridge", u"Plantilla .rft guardada:\n%s" % chosen)
        elif res == TaskDialogResult.CommandLink3:
            ctrl.stop()
            _set_stored_controller(None)
            TaskDialog.Show("MuebleGen Live Bridge", u"Puente local detenido correctamente.")
        return

    # Start a new local loopback bridge session with a fresh random session token
    token = generate_session_token()
    executor = create_revit_external_event_executor(uiapp, cfg)
    controller = BridgeServerController(
        port=cfg["port"],
        session_token=token,
        allowed_origins=cfg["allowedOrigins"],
        executor=executor,
        bridge_cfg=cfg,
    )
    try:
        controller.start()
        _set_stored_controller(controller)
    except Exception as ex:
        TaskDialog.Show(
            "MuebleGen Live Bridge - Error",
            u"No se pudo iniciar el servidor local en http://%s:%d.\nDetalle: %s"
            % (DEFAULT_HOST, cfg["port"], ex),
        )
        return

    copied = _copy_to_clipboard(token)
    msg = (
        u"Puente HTTP local iniciado en:\n  http://%s:%d\n\n"
        u"Token de sesión local%s:\n  %s\n\n"
        u"Orígenes CORS autorizados:\n  %s\n\n"
        u"Seguridad: solo escucha en 127.0.0.1 y acepta únicamente JSON ModelIR validado contra esquema (cero ejecución de Python remoto).\n"
        u"Vuelve a pulsar este botón para consultar estado, configurar la plantilla .rft o detener el puente."
    ) % (
        DEFAULT_HOST,
        controller.bound_port,
        u" (copiado al portapapeles)" if copied else u"",
        token,
        ", ".join(cfg["allowedOrigins"]),
    )
    TaskDialog.Show("MuebleGen Live Bridge", msg)


if __name__ == "__main__":
    main()
