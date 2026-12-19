using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using KubicBim.Protocol;

namespace KubicBim.RevitAddin
{
    [Transaction(TransactionMode.Manual)]
    public sealed class OpenWebPairedCommand : IExternalCommand
    {
        public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
        {
            var server = KubicBimApplication.Server;
            var cfg = KubicBimApplication.Config;

            if (server == null)
            {
                TaskDialog.Show("KubicBIM Live Connector", "El conector no está inicializado.");
                return Result.Failed;
            }

            if (!server.IsRunning)
            {
                try
                {
                    server.Start(cfg.Port, allowPortFallback: true);
                }
                catch (Exception ex)
                {
                    TaskDialog.Show("KubicBIM Live Connector", $"No se pudo iniciar el servidor local:\n{ex.Message}");
                    return Result.Failed;
                }
            }

            var baseUrl = (cfg.WebAppUrl ?? BridgeConfig.DefaultWebAppUrl).TrimEnd('/');
            var pairUrl = $"{baseUrl}/#bridge-pair={Uri.EscapeDataString(server.SessionToken)}&port={server.BoundPort}";
            try
            {
                Process.Start(new ProcessStartInfo(pairUrl) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                TaskDialog.Show("KubicBIM Live Connector", $"No se pudo abrir el navegador:\n{ex.Message}");
                return Result.Failed;
            }
            return Result.Succeeded;
        }
    }

    [Transaction(TransactionMode.Manual)]
    public sealed class ConnectorStatusCommand : IExternalCommand
    {
        public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
        {
            var server = KubicBimApplication.Server;
            var cfg = KubicBimApplication.Config;
            var app = commandData.Application.Application;

            string famTplPath = string.Empty;
            try { famTplPath = app.FamilyTemplatePath ?? string.Empty; } catch { }
            var detectedRft = RftDiscovery.DiscoverRftTemplatePath("OST_Furniture", famTplPath, app.VersionNumber);
            var rftLabel = !string.IsNullOrWhiteSpace(cfg.DefaultRftPath)
                ? cfg.DefaultRftPath
                : (!string.IsNullOrWhiteSpace(detectedRft) ? $"Auto-detectada: {detectedRft}" : "(se detectará automáticamente)");

            bool running = server != null && server.IsRunning;
            var updateNote = !string.IsNullOrWhiteSpace(KubicBimApplication.AvailableUpdateVersion)
                ? $"\n\nNueva versión disponible: v{KubicBimApplication.AvailableUpdateVersion}"
                : string.Empty;

            var td = new TaskDialog($"KubicBIM Live Connector v{BridgeConstants.BridgeVersion}")
            {
                MainInstruction = running
                    ? $"Conector ACTIVO en http://{BridgeConstants.DefaultHost}:{server!.BoundPort}"
                    : "Conector PAUSADO",
                MainContent =
                    $"Estado: {(running ? "Listo para recibir muebles en 1 clic desde KubicBIM Web." : "Pausado por el usuario.")}\n\n" +
                    $"Plantilla .rft: {rftLabel}\n" +
                    $"Carpeta de guardado .rfa: {cfg.DefaultSaveDirectory}\n" +
                    $"Orígenes autorizados: {string.Join(", ", cfg.AllowedOrigins)}\n" +
                    $"Configuración: {BridgeConfig.GetDefaultConfigPath()}" +
                    updateNote,
                CommonButtons = TaskDialogCommonButtons.Close,
            };

            td.AddCommandLink(
                TaskDialogCommandLinkId.CommandLink1,
                running ? "Abrir KubicBIM Web (ya vinculado)" : "Iniciar conector local ahora");
            td.AddCommandLink(
                TaskDialogCommandLinkId.CommandLink2,
                "Cambiar plantilla .rft por defecto (opcional)");
            td.AddCommandLink(
                TaskDialogCommandLinkId.CommandLink3,
                "Copiar token de sesión (uso manual)");
            if (running)
            {
                td.AddCommandLink(TaskDialogCommandLinkId.CommandLink4, "Pausar conector local");
            }

            var res = td.Show();
            if (res == TaskDialogResult.CommandLink1)
            {
                if (!running && server != null)
                {
                    server.Start(cfg.Port, allowPortFallback: true);
                    TaskDialog.Show("KubicBIM Live Connector", $"Conector iniciado en http://127.0.0.1:{server.BoundPort}");
                }
                else if (server != null)
                {
                    var baseUrl = (cfg.WebAppUrl ?? BridgeConfig.DefaultWebAppUrl).TrimEnd('/');
                    var url = $"{baseUrl}/#bridge-pair={Uri.EscapeDataString(server.SessionToken)}&port={server.BoundPort}";
                    Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                }
            }
            else if (res == TaskDialogResult.CommandLink2)
            {
                using (var dlg = new OpenFileDialog())
                {
                    dlg.Title = "Selecciona plantilla métrica por defecto (.rft)";
                    dlg.Filter = "Revit Family Templates (*.rft)|*.rft";
                    if (!string.IsNullOrWhiteSpace(cfg.DefaultRftPath) && Directory.Exists(Path.GetDirectoryName(cfg.DefaultRftPath)))
                    {
                        dlg.InitialDirectory = Path.GetDirectoryName(cfg.DefaultRftPath);
                    }
                    if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.FileName))
                    {
                        cfg.DefaultRftPath = dlg.FileName;
                        cfg.Save();
                        TaskDialog.Show("KubicBIM Live Connector", $"Plantilla .rft guardada:\n{dlg.FileName}");
                    }
                }
            }
            else if (res == TaskDialogResult.CommandLink3 && server != null)
            {
                try
                {
                    Clipboard.SetText(server.SessionToken);
                    TaskDialog.Show("KubicBIM Live Connector", "Token copiado al portapapeles.");
                }
                catch
                {
                    TaskDialog.Show("KubicBIM Live Connector", $"Token de sesión:\n{server.SessionToken}");
                }
            }
            else if (res == TaskDialogResult.CommandLink4 && server != null)
            {
                server.Stop();
                TaskDialog.Show("KubicBIM Live Connector", "Conector pausado correctamente.");
            }

            return Result.Succeeded;
        }
    }
}
