using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace KubicBim.Protocol
{
    /// <summary>
    /// Loopback-only HTTP server (127.0.0.1:&lt;port&gt;) implementing KubicBIM Bridge Protocol v1:
    /// - OPTIONS /api/v1/* (strict CORS + Access-Control-Allow-Private-Network)
    /// - GET     /api/v1/health
    /// - POST    /api/v1/pair (1-click in-Revit modal confirmation, zero copy-paste)
    /// - POST    /api/v1/send (strict zero-RCE JSON ModelIR validation + execution)
    /// </summary>
    public sealed class LoopbackHttpServer : IDisposable
    {
        private readonly BridgeConfig _config;
        private readonly IBridgeExecutor _executor;
        private readonly string _sessionToken;
        private readonly SemaphoreSlim _pairingLock = new SemaphoreSlim(1, 1);
        private HttpListener? _listener;
        private CancellationTokenSource? _cts;
        private Task? _listenTask;

        public int BoundPort { get; private set; }
        public string SessionToken => _sessionToken;
        public bool IsRunning => _listener != null && _listener.IsListening;
        public BridgeConfig Config => _config;

        public LoopbackHttpServer(BridgeConfig config, IBridgeExecutor executor, string? sessionToken = null)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _executor = executor ?? throw new ArgumentNullException(nameof(executor));
            _sessionToken = string.IsNullOrWhiteSpace(sessionToken)
                ? BridgeConfig.LoadOrCreateProtectedToken()
                : sessionToken!.Trim();
        }

        public void Start(int? explicitPort = null, bool allowPortFallback = true)
        {
            if (IsRunning) return;

            var candidates = new List<int>();
            int primary = explicitPort ?? BridgeConfig.NormalizePort(_config.Port);
            candidates.Add(primary);
            if (allowPortFallback)
            {
                foreach (var p in BridgeConstants.ScanPorts)
                {
                    if (!candidates.Contains(p)) candidates.Add(p);
                }
            }

            Exception? lastError = null;
            foreach (var port in candidates)
            {
                var listener = new HttpListener();
                listener.Prefixes.Add($"http://{BridgeConstants.DefaultHost}:{port}/");
                try
                {
                    listener.Start();
                    _listener = listener;
                    BoundPort = port;
                    lastError = null;
                    break;
                }
                catch (Exception ex)
                {
                    lastError = ex;
                    try { listener.Close(); } catch { }
                }
            }

            if (_listener == null)
            {
                throw new InvalidOperationException(
                    $"No se pudo abrir ningún puerto loopback en {BridgeConstants.DefaultHost} ({string.Join(", ", candidates)}).",
                    lastError);
            }

            _cts = new CancellationTokenSource();
            _listenTask = Task.Run(() => AcceptLoopAsync(_cts.Token));
        }

        public void Stop()
        {
            try { _cts?.Cancel(); } catch { }
            try { _listener?.Stop(); } catch { }
            try { _listener?.Close(); } catch { }
            _listener = null;
            try { _listenTask?.Wait(TimeSpan.FromSeconds(2)); } catch { }
            _listenTask = null;
            _cts?.Dispose();
            _cts = null;
        }

        public void Dispose()
        {
            Stop();
            _pairingLock.Dispose();
        }

        private async Task AcceptLoopAsync(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested && _listener != null && _listener.IsListening)
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = await _listener.GetContextAsync().ConfigureAwait(false);
                }
                catch (ObjectDisposedException)
                {
                    break;
                }
                catch (HttpListenerException)
                {
                    break;
                }
                catch
                {
                    if (ct.IsCancellationRequested) break;
                    continue;
                }

                _ = Task.Run(() => HandleContextAsync(ctx, ct), ct);
            }
        }

        private async Task HandleContextAsync(HttpListenerContext ctx, CancellationToken ct)
        {
            try
            {
                var req = ctx.Request;
                var origin = (req.Headers["Origin"] ?? string.Empty).Trim();

                if (!BridgeConfig.IsOriginAllowed(origin, _config.AllowedOrigins))
                {
                    await WriteJsonAsync(ctx, 403, new
                    {
                        ok = false,
                        protocolVersion = BridgeConstants.ProtocolVersion,
                        code = "ORIGIN_FORBIDDEN",
                        message = $"Origin '{origin}' is not authorized by KubicBIM Live Connector CORS policy.",
                    }, includeCors: false).ConfigureAwait(false);
                    return;
                }

                if (string.Equals(req.HttpMethod, "OPTIONS", StringComparison.OrdinalIgnoreCase))
                {
                    WriteCorsHeaders(ctx);
                    ctx.Response.StatusCode = 204;
                    ctx.Response.ContentLength64 = 0;
                    ctx.Response.Close();
                    return;
                }

                var path = req.Url?.AbsolutePath ?? "/";

                if (string.Equals(req.HttpMethod, "GET", StringComparison.OrdinalIgnoreCase))
                {
                    if (path != "/api/v1/health")
                    {
                        await WriteErrorAsync(ctx, 404, "NOT_FOUND", "Endpoint not found.").ConfigureAwait(false);
                        return;
                    }
                    await HandleHealthAsync(ctx, ct).ConfigureAwait(false);
                    return;
                }

                if (string.Equals(req.HttpMethod, "POST", StringComparison.OrdinalIgnoreCase))
                {
                    if (path == "/api/v1/pair")
                    {
                        await HandlePairAsync(ctx, origin, ct).ConfigureAwait(false);
                        return;
                    }
                    if (path == "/api/v1/send")
                    {
                        await HandleSendAsync(ctx, ct).ConfigureAwait(false);
                        return;
                    }
                    await WriteErrorAsync(ctx, 404, "NOT_FOUND", "Endpoint not found.").ConfigureAwait(false);
                    return;
                }

                await WriteErrorAsync(ctx, 405, "METHOD_NOT_ALLOWED", "HTTP method not allowed.").ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                try
                {
                    await WriteErrorAsync(ctx, 500, "INTERNAL_ERROR", ex.Message).ConfigureAwait(false);
                }
                catch
                {
                    // Ignore disconnected client
                }
            }
        }

        private async Task HandleHealthAsync(HttpListenerContext ctx, CancellationToken ct)
        {
            var token = ExtractToken(ctx.Request);
            bool authenticated = BridgeConfig.ConstantTimeTokenEquals(token, _sessionToken);

            var payload = new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["service"] = BridgeConstants.ServiceId,
                ["protocolVersion"] = BridgeConstants.ProtocolVersion,
                ["bridgeVersion"] = BridgeConstants.BridgeVersion,
                ["supportedActions"] = BridgeConstants.ValidActions,
                ["authRequired"] = true,
                ["authenticated"] = authenticated,
                ["pairingSupported"] = _executor.SupportsPairing,
            };

            if (authenticated)
            {
                using (var statusCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    statusCts.CancelAfter(TimeSpan.FromSeconds(5));
                    var status = await _executor.GetRevitStatusAsync(statusCts.Token).ConfigureAwait(false);
                    if (!string.IsNullOrWhiteSpace(status.RevitVersion))
                        payload["revitVersion"] = status.RevitVersion;
                    if (!string.IsNullOrWhiteSpace(status.ActiveDocumentType))
                        payload["activeDocumentType"] = status.ActiveDocumentType;
                    if (!string.IsNullOrWhiteSpace(status.ActiveDocumentTitle))
                        payload["activeDocumentTitle"] = status.ActiveDocumentTitle;
                    if (!string.IsNullOrWhiteSpace(_config.DefaultRftPath))
                        payload["configuredRftPath"] = _config.DefaultRftPath;
                    if (!string.IsNullOrWhiteSpace(status.DetectedRftPath))
                        payload["detectedRftPath"] = status.DetectedRftPath;
                    if (!string.IsNullOrWhiteSpace(_config.DefaultSaveDirectory))
                        payload["configuredSaveDir"] = _config.DefaultSaveDirectory;
                }
            }

            await WriteJsonAsync(ctx, 200, payload).ConfigureAwait(false);
        }

        private async Task HandlePairAsync(HttpListenerContext ctx, string origin, CancellationToken ct)
        {
            if (!_executor.SupportsPairing)
            {
                await WriteErrorAsync(ctx, 501, "PAIRING_UNSUPPORTED", "Interactive pairing is not enabled.").ConfigureAwait(false);
                return;
            }

            string rawBody;
            try
            {
                rawBody = await ReadBodyLimitedAsync(ctx.Request, BridgeConstants.MaxPairPayloadBytes).ConfigureAwait(false);
            }
            catch (InvalidOperationException)
            {
                await WriteErrorAsync(ctx, 413, "PAYLOAD_TOO_LARGE", "Pair payload exceeds maximum size.").ConfigureAwait(false);
                return;
            }

            PairRequestDto pairReq;
            try
            {
                pairReq = ProtocolValidator.ValidatePairJson(rawBody);
            }
            catch (ProtocolValidationException vex)
            {
                await WriteErrorAsync(ctx, 400, vex.Code, $"{vex.Message} ({vex.Field})").ConfigureAwait(false);
                return;
            }

            if (!await _pairingLock.WaitAsync(0, ct).ConfigureAwait(false))
            {
                await WriteErrorAsync(ctx, 429, "PAIRING_BUSY", "A pairing confirmation dialog is already open in Revit.").ConfigureAwait(false);
                return;
            }

            try
            {
                var code = pairReq.PairingCode ?? BridgeConfig.GeneratePairingCode();
                using (var pairCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    pairCts.CancelAfter(TimeSpan.FromSeconds(35));
                    bool approved = await _executor.RequestPairingApprovalAsync(
                        string.IsNullOrEmpty(origin) ? "local" : origin,
                        pairReq.ClientName,
                        code,
                        pairCts.Token).ConfigureAwait(false);

                    if (!approved)
                    {
                        await WriteErrorAsync(ctx, 403, "PAIRING_DENIED", "Pairing request was declined in Revit.").ConfigureAwait(false);
                        return;
                    }
                }

                var status = await _executor.GetRevitStatusAsync(ct).ConfigureAwait(false);
                var resp = new Dictionary<string, object?>
                {
                    ["ok"] = true,
                    ["protocolVersion"] = BridgeConstants.ProtocolVersion,
                    ["token"] = _sessionToken,
                    ["pairingCode"] = code,
                    ["bridgeVersion"] = BridgeConstants.BridgeVersion,
                    ["message"] = "Paired with Revit successfully.",
                };
                if (!string.IsNullOrWhiteSpace(status.RevitVersion))
                    resp["revitVersion"] = status.RevitVersion;
                if (!string.IsNullOrWhiteSpace(status.ActiveDocumentType))
                    resp["activeDocumentType"] = status.ActiveDocumentType;
                if (!string.IsNullOrWhiteSpace(status.ActiveDocumentTitle))
                    resp["activeDocumentTitle"] = status.ActiveDocumentTitle;
                if (!string.IsNullOrWhiteSpace(status.DetectedRftPath))
                    resp["detectedRftPath"] = status.DetectedRftPath;

                await WriteJsonAsync(ctx, 200, resp).ConfigureAwait(false);
            }
            finally
            {
                _pairingLock.Release();
            }
        }

        private async Task HandleSendAsync(HttpListenerContext ctx, CancellationToken ct)
        {
            var token = ExtractToken(ctx.Request);
            if (!BridgeConfig.ConstantTimeTokenEquals(token, _sessionToken))
            {
                await WriteErrorAsync(ctx, 401, "UNAUTHORIZED", "Invalid or missing session token.").ConfigureAwait(false);
                return;
            }

            var contentType = (ctx.Request.ContentType ?? string.Empty).Split(';')[0].Trim().ToLowerInvariant();
            if (contentType != "application/json")
            {
                await WriteErrorAsync(ctx, 415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json.").ConfigureAwait(false);
                return;
            }

            string rawBody;
            try
            {
                rawBody = await ReadBodyLimitedAsync(ctx.Request, BridgeConstants.MaxPayloadBytes).ConfigureAwait(false);
            }
            catch (InvalidOperationException)
            {
                await WriteErrorAsync(ctx, 413, "PAYLOAD_TOO_LARGE", $"Payload exceeds {BridgeConstants.MaxPayloadBytes} bytes.").ConfigureAwait(false);
                return;
            }

            BridgeSendRequest validated;
            try
            {
                validated = ProtocolValidator.ValidateSendJson(rawBody);
            }
            catch (ProtocolValidationException vex)
            {
                await WriteErrorAsync(ctx, 400, vex.Code, $"{vex.Message} ({vex.Field})").ConfigureAwait(false);
                return;
            }

            try
            {
                using (var execCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    execCts.CancelAfter(TimeSpan.FromSeconds(_config.RequestTimeoutSeconds));
                    var res = await _executor.ExecuteRequestAsync(validated, execCts.Token).ConfigureAwait(false);
                    var body = new Dictionary<string, object?>
                    {
                        ["ok"] = res.Ok,
                        ["protocolVersion"] = BridgeConstants.ProtocolVersion,
                        ["requestId"] = validated.RequestId,
                        ["action"] = validated.Action,
                        ["message"] = string.IsNullOrWhiteSpace(res.Message) ? "Completed." : res.Message,
                    };
                    if (!string.IsNullOrWhiteSpace(res.Code)) body["code"] = res.Code;
                    if (res.Summary != null) body["summary"] = res.Summary;
                    await WriteJsonAsync(ctx, res.Ok ? 200 : 422, body).ConfigureAwait(false);
                }
            }
            catch (Exception ex)
            {
                await WriteJsonAsync(ctx, 500, new
                {
                    ok = false,
                    protocolVersion = BridgeConstants.ProtocolVersion,
                    requestId = validated.RequestId,
                    action = validated.Action,
                    code = "REVIT_EXECUTION_ERROR",
                    message = ex.Message,
                }).ConfigureAwait(false);
            }
        }

        private static string ExtractToken(HttpListenerRequest req)
        {
            var token = req.Headers[BridgeConstants.TokenHeader];
            if (!string.IsNullOrWhiteSpace(token)) return token.Trim();
            var auth = req.Headers["Authorization"] ?? string.Empty;
            if (auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                return auth.Substring(7).Trim();
            }
            return string.Empty;
        }

        private static async Task<string> ReadBodyLimitedAsync(HttpListenerRequest req, int maxBytes)
        {
            if (req.ContentLength64 > maxBytes)
            {
                throw new InvalidOperationException("PAYLOAD_TOO_LARGE");
            }
            using (var ms = new MemoryStream())
            {
                var buffer = new byte[8192];
                int read;
                while ((read = await req.InputStream.ReadAsync(buffer, 0, buffer.Length).ConfigureAwait(false)) > 0)
                {
                    if (ms.Length + read > maxBytes)
                    {
                        throw new InvalidOperationException("PAYLOAD_TOO_LARGE");
                    }
                    ms.Write(buffer, 0, read);
                }
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        private void WriteCorsHeaders(HttpListenerContext ctx)
        {
            var origin = (ctx.Request.Headers["Origin"] ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(origin) && BridgeConfig.IsOriginAllowed(origin, _config.AllowedOrigins))
            {
                ctx.Response.Headers["Access-Control-Allow-Origin"] = origin;
                ctx.Response.Headers["Vary"] = "Origin";
                ctx.Response.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
                ctx.Response.Headers["Access-Control-Allow-Headers"] =
                    $"Content-Type, {BridgeConstants.TokenHeader}, {BridgeConstants.ProtocolHeader}, Authorization";
                ctx.Response.Headers["Access-Control-Max-Age"] = "600";
                if (string.Equals(ctx.Request.Headers["Access-Control-Request-Private-Network"], "true", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
                }
            }
        }

        private Task WriteErrorAsync(HttpListenerContext ctx, int statusCode, string code, string message)
        {
            return WriteJsonAsync(ctx, statusCode, new
            {
                ok = false,
                protocolVersion = BridgeConstants.ProtocolVersion,
                code,
                message,
            });
        }

        private async Task WriteJsonAsync(HttpListenerContext ctx, int statusCode, object payload, bool includeCors = true)
        {
            var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload));
            ctx.Response.StatusCode = statusCode;
            if (includeCors) WriteCorsHeaders(ctx);
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.Headers["Cache-Control"] = "no-store";
            ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
            ctx.Response.ContentLength64 = bytes.Length;
            await ctx.Response.OutputStream.WriteAsync(bytes, 0, bytes.Length).ConfigureAwait(false);
            ctx.Response.Close();
        }
    }
}
