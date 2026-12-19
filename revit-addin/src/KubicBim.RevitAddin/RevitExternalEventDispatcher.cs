using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using Autodesk.Revit.UI;
using KubicBim.Protocol;
using KubicBim.RevitKernel;

namespace KubicBim.RevitAddin
{
    /// <summary>
    /// Thread-safe bridge between the background <see cref="LoopbackHttpServer"/> thread
    /// and Autodesk Revit's UI thread via <see cref="ExternalEvent"/>.
    /// </summary>
    public sealed class RevitExternalEventDispatcher : IBridgeExecutor, IExternalEventHandler
    {
        private sealed class QueuedJob
        {
            public Func<UIApplication, object?> Work { get; }
            public TaskCompletionSource<object?> Completion { get; }

            public QueuedJob(Func<UIApplication, object?> work)
            {
                Work = work;
                Completion = new TaskCompletionSource<object?>(TaskCreationOptions.RunContinuationsAsynchronously);
            }
        }

        private readonly BridgeConfig _config;
        private readonly ConcurrentQueue<QueuedJob> _queue = new ConcurrentQueue<QueuedJob>();
        private readonly ExternalEvent _externalEvent;

        public bool SupportsPairing => true;

        public RevitExternalEventDispatcher(BridgeConfig config)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _externalEvent = ExternalEvent.Create(this);
        }

        public string GetName() => "KubicBIM Live Connector ExternalEvent Handler";

        public void Execute(UIApplication app)
        {
            while (_queue.TryDequeue(out var job))
            {
                try
                {
                    var result = job.Work(app);
                    job.Completion.TrySetResult(result);
                }
                catch (Exception ex)
                {
                    job.Completion.TrySetException(ex);
                }
            }
        }

        private async Task<T> DispatchAsync<T>(Func<UIApplication, T> work, CancellationToken ct)
        {
            var job = new QueuedJob(app => work(app));
            _queue.Enqueue(job);

            var raiseResult = _externalEvent.Raise();
            if (raiseResult != ExternalEventRequest.Accepted && raiseResult != ExternalEventRequest.Pending)
            {
                throw new InvalidOperationException($"Revit rechazó el evento externo ({raiseResult}). ¿Hay un cuadro de diálogo abierto?");
            }

            using (ct.Register(() => job.Completion.TrySetCanceled()))
            {
                var raw = await job.Completion.Task.ConfigureAwait(false);
                return (T)raw!;
            }
        }

        public async Task<RevitStatusSnapshot> GetRevitStatusAsync(CancellationToken ct)
        {
            try
            {
                return await DispatchAsync(app =>
                {
                    var uidoc = app.ActiveUIDocument;
                    string docType = "none";
                    string docTitle = string.Empty;
                    if (uidoc?.Document != null)
                    {
                        docType = uidoc.Document.IsFamilyDocument ? "family" : "project";
                        docTitle = uidoc.Document.Title ?? string.Empty;
                    }
                    string revitVer = app.Application.VersionNumber ?? string.Empty;
                    string famTplPath = string.Empty;
                    try { famTplPath = app.Application.FamilyTemplatePath ?? string.Empty; } catch { }
                    string detected = RftDiscovery.DiscoverRftTemplatePath("OST_Furniture", famTplPath, revitVer) ?? string.Empty;
                    return new RevitStatusSnapshot
                    {
                        RevitVersion = revitVer,
                        ActiveDocumentType = docType,
                        ActiveDocumentTitle = docTitle,
                        FamilyTemplatePath = famTplPath,
                        DetectedRftPath = detected,
                    };
                }, ct).ConfigureAwait(false);
            }
            catch
            {
                return new RevitStatusSnapshot();
            }
        }

        public Task<bool> RequestPairingApprovalAsync(string origin, string clientName, string pairingCode, CancellationToken ct)
        {
            return DispatchAsync(_ =>
            {
                var formatted = pairingCode.Length == 6
                    ? $"{pairingCode.Substring(0, 3)}-{pairingCode.Substring(3)}"
                    : pairingCode;

                var td = new TaskDialog("Autorizar conexión con KubicBIM")
                {
                    MainInstruction = $"¿Autorizar a {clientName} a enviar muebles a este Revit?",
                    MainContent =
                        $"Origen web: {origin}\n" +
                        $"Código de verificación: {formatted}\n\n" +
                        "Solo se enviará geometría JSON ModelIR validada (cero ejecución de código remoto). " +
                        "Pulsa Sí si acabas de solicitar la vinculación desde tu navegador.",
                    CommonButtons = TaskDialogCommonButtons.Yes | TaskDialogCommonButtons.No,
                    DefaultButton = TaskDialogResult.Yes,
                };
                return td.Show() == TaskDialogResult.Yes;
            }, ct);
        }

        public Task<BridgeExecutionResult> ExecuteRequestAsync(BridgeSendRequest validatedRequest, CancellationToken ct)
        {
            return DispatchAsync(
                app => FamilyKernelExecutor.ExecuteAction(app.Application, app.ActiveUIDocument?.Document, validatedRequest, _config),
                ct);
        }
    }
}
