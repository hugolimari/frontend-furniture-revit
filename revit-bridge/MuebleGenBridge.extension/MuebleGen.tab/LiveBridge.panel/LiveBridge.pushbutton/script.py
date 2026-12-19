# -*- coding: utf-8 -*-
#! python2
"""pyRevit pushbutton entrypoint for KubicBIM / MuebleGen Live Bridge (Revit 2024-2027).

Runs a loopback-only HTTP server on 127.0.0.1:<port> with an ephemeral session token,
restricted CORS, 1-click in-Revit pairing (/api/v1/pair), and automatic .rft discovery.
Accepts ONLY schema-validated ModelIR JSON payloads and executes the static embedded
Revit kernel on Revit's UI thread via ExternalEvent.
"""

import os
import sys
import webbrowser

if sys.version_info[0] != 2:
    raise Exception("KubicBIM Live Bridge requiere IronPython 2.7 (#! python2) dentro de pyRevit.")

from Autodesk.Revit.UI import (
    TaskDialog,
    TaskDialogCommandLinkId,
    TaskDialogCommonButtons,
    TaskDialogResult,
)

from mueblegen_bridge import BRIDGE_VERSION
from mueblegen_bridge.config import (
    DEFAULT_HOST,
    DEFAULT_WEB_APP_URL,
    default_config_path,
    generate_session_token,
    load_bridge_config,
    save_bridge_config,
)
from mueblegen_bridge.http_server import BridgeServerController
from mueblegen_bridge.revit_dispatcher import create_revit_external_event_executor
from mueblegen_bridge.revit_kernel import auto_detect_default_rft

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


def _open_web_app_paired(cfg, port, token):
    base = (cfg.get("webAppUrl") or DEFAULT_WEB_APP_URL).rstrip("/")
    pair_url = "%s/#bridge-pair=%s&port=%d" % (base, token, int(port))
    try:
        webbrowser.open(pair_url)
        return True
    except Exception:
        return False


def _configure_rft_dialog(cfg):
    try:
        import clr
        clr.AddReference("System.Windows.Forms")
        from System.Windows.Forms import DialogResult, OpenFileDialog

        dlg = OpenFileDialog()
        dlg.Title = "Selecciona la plantilla métrica por defecto (.rft) para KubicBIM Live Bridge"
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
            "KubicBIM Live Bridge",
            u"KubicBIM Live Bridge requiere Autodesk Revit 2024-2027 (detectado: Revit %d)." % revit_ver,
        )
        return

    try:
        fam_tpl_dir = uiapp.Application.FamilyTemplatePath or ""
    except Exception:
        fam_tpl_dir = ""

    cfg = load_bridge_config()
    detected_rft = auto_detect_default_rft(
        revit_family_template_path=fam_tpl_dir,
        revit_version=revit_ver,
    )
    rft_label = cfg.get("defaultRftPath") or (
        (u"Auto-detectada: %s" % detected_rft) if detected_rft else u"(se detectará al cargar)"
    )

    ctrl = _get_stored_controller()

    if ctrl is not None and ctrl.is_running:
        td = TaskDialog("KubicBIM Live Bridge v%s" % BRIDGE_VERSION)
        td.MainInstruction = u"Puente local ACTIVO en http://%s:%d" % (DEFAULT_HOST, ctrl.bound_port)
        td.MainContent = (
            u"Listo para vincular en 1 clic desde KubicBIM Web (no necesitas copiar tokens).\n\n"
            u"Plantilla .rft:\n%s\n\n"
            u"Carpeta de guardado .rfa:\n%s\n\n"
            u"Orígenes web autorizados:\n%s\n\n"
            u"Configuración:\n%s"
        ) % (
            rft_label,
            cfg.get("defaultSaveDirectory") or u"(predeterminada)",
            ", ".join(ctrl.allowed_origins),
            default_config_path(),
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink1,
            u"Abrir KubicBIM Web (conexión automática)",
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink2,
            u"Copiar token de sesión (uso manual)",
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink3,
            u"Cambiar plantilla .rft por defecto (opcional)",
        )
        td.AddCommandLink(
            TaskDialogCommandLinkId.CommandLink4,
            u"Detener KubicBIM Live Bridge",
        )
        td.CommonButtons = TaskDialogCommonButtons.Close
        res = td.Show()

        if res == TaskDialogResult.CommandLink1:
            if not _open_web_app_paired(cfg, ctrl.bound_port, ctrl.session_token):
                _copy_to_clipboard(ctrl.session_token)
                TaskDialog.Show(
                    "KubicBIM Live Bridge",
                    u"No se pudo abrir el navegador automáticamente. Token copiado al portapapeles.",
                )
        elif res == TaskDialogResult.CommandLink2:
            copied = _copy_to_clipboard(ctrl.session_token)
            TaskDialog.Show(
                "KubicBIM Live Bridge",
                u"Token copiado al portapapeles."
                if copied
                else u"Token de sesión: %s" % ctrl.session_token,
            )
        elif res == TaskDialogResult.CommandLink3:
            chosen = _configure_rft_dialog(cfg)
            if chosen:
                ctrl.bridge_cfg["defaultRftPath"] = chosen
                TaskDialog.Show("KubicBIM Live Bridge", u"Plantilla .rft guardada:\n%s" % chosen)
        elif res == TaskDialogResult.CommandLink4:
            ctrl.stop()
            _set_stored_controller(None)
            TaskDialog.Show("KubicBIM Live Bridge", u"Puente local detenido correctamente.")
        return

    # Start a new local loopback bridge session with automatic port fallback (48621-48625)
    token = generate_session_token()
    executor = create_revit_external_event_executor(uiapp, cfg)
    controller = BridgeServerController(
        port=cfg["port"],
        session_token=token,
        allowed_origins=cfg["allowedOrigins"],
        executor=executor,
        bridge_cfg=cfg,
        auto_port_fallback=True,
    )
    try:
        controller.start()
        _set_stored_controller(controller)
    except Exception as ex:
        TaskDialog.Show(
            "KubicBIM Live Bridge - Error",
            u"No se pudo iniciar el servidor local en http://%s:%d.\nDetalle: %s"
            % (DEFAULT_HOST, cfg["port"], ex),
        )
        return

    _copy_to_clipboard(token)
    td_start = TaskDialog("KubicBIM Live Bridge v%s" % BRIDGE_VERSION)
    td_start.MainInstruction = u"Puente iniciado en http://%s:%d" % (DEFAULT_HOST, controller.bound_port)
    td_start.MainContent = (
        u"Ya puedes pulsar 'Vincular con Revit' desde KubicBIM Web sin copiar nada.\n\n"
        u"Plantilla .rft: %s\n"
        u"Seguridad: solo escucha en 127.0.0.1 y acepta únicamente JSON ModelIR validado (cero ejecución remota de Python)."
    ) % rft_label
    td_start.AddCommandLink(
        TaskDialogCommandLinkId.CommandLink1,
        u"Abrir KubicBIM Web ya conectado",
    )
    td_start.CommonButtons = TaskDialogCommonButtons.Close
    if td_start.Show() == TaskDialogResult.CommandLink1:
        _open_web_app_paired(cfg, controller.bound_port, token)


if __name__ == "__main__":
    main()
