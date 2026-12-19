using System;
using System.Reflection;
using System.Threading.Tasks;
using Autodesk.Revit.UI;
using KubicBim.Protocol;

namespace KubicBim.RevitAddin
{
    /// <summary>
    /// Native Revit IExternalApplication that creates the KubicBIM Ribbon tab and
    /// automatically starts the local loopback connector on Revit startup (zero pyRevit).
    /// </summary>
    public sealed class KubicBimApplication : IExternalApplication
    {
        private const string TabName = "KubicBIM";
        private const string PanelName = "Live Connector";

        public static BridgeConfig Config { get; private set; } = new BridgeConfig();
        public static LoopbackHttpServer? Server { get; private set; }
        public static RevitExternalEventDispatcher? Dispatcher { get; private set; }
        public static string? AvailableUpdateVersion { get; private set; }
        public static string? AvailableUpdateUrl { get; private set; }

        public Result OnStartup(UIControlledApplication application)
        {
            try
            {
                Config = BridgeConfig.Load();
                BuildRibbon(application);

                Dispatcher = new RevitExternalEventDispatcher(Config);
                Server = new LoopbackHttpServer(Config, Dispatcher);

                if (Config.AutoStart)
                {
                    try
                    {
                        Server.Start(Config.Port, allowPortFallback: true);
                    }
                    catch
                    {
                        // Leave controllable via Ribbon button if all loopback ports are busy
                    }
                }

                if (!string.IsNullOrWhiteSpace(Config.UpdateManifestUrl))
                {
                    _ = Task.Run(async () =>
                    {
                        var update = await UpdateChecker.CheckForUpdateAsync(Config.UpdateManifestUrl).ConfigureAwait(false);
                        if (update != null)
                        {
                            AvailableUpdateVersion = update.Version;
                            AvailableUpdateUrl = update.DownloadUrl;
                        }
                    });
                }

                return Result.Succeeded;
            }
            catch (Exception ex)
            {
                TaskDialog.Show("KubicBIM Live Connector", $"Error al iniciar el conector:\n{ex.Message}");
                return Result.Failed;
            }
        }

        public Result OnShutdown(UIControlledApplication application)
        {
            try
            {
                Server?.Stop();
                Server?.Dispose();
                Server = null;
            }
            catch { }
            return Result.Succeeded;
        }

        private static void BuildRibbon(UIControlledApplication application)
        {
            try { application.CreateRibbonTab(TabName); } catch { }
            var panel = application.CreateRibbonPanel(TabName, PanelName);
            var asmPath = Assembly.GetExecutingAssembly().Location;

            var statusBtn = new PushButtonData(
                "KubicBimStatusCmd",
                "Live\nConnector",
                asmPath,
                typeof(ConnectorStatusCommand).FullName!)
            {
                ToolTip = "Ver estado del conector local KubicBIM, pausarlo o configurar plantilla .rft.",
            };
            panel.AddItem(statusBtn);

            var openWebBtn = new PushButtonData(
                "KubicBimOpenWebCmd",
                "Abrir\nKubicBIM Web",
                asmPath,
                typeof(OpenWebPairedCommand).FullName!)
            {
                ToolTip = "Abre KubicBIM Web en tu navegador ya vinculado con este Revit (sin copiar tokens).",
            };
            panel.AddItem(openWebBtn);
        }
    }
}
