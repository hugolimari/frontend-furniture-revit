using System;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using KubicBim.Protocol;
using Xunit;

namespace KubicBim.Protocol.Tests
{
    public sealed class LoopbackHttpServerTests
    {
        private sealed class FakeExecutor : IBridgeExecutor
        {
            public bool ApprovePairing { get; set; } = true;
            public int ExecutedCount { get; private set; }
            public bool SupportsPairing => true;

            public Task<RevitStatusSnapshot> GetRevitStatusAsync(CancellationToken ct) =>
                Task.FromResult(new RevitStatusSnapshot
                {
                    RevitVersion = "2027",
                    ActiveDocumentType = "project",
                    ActiveDocumentTitle = "Proyecto.rvt",
                    DetectedRftPath = @"C:\Templates\Mobiliario métrico.rft",
                });

            public Task<bool> RequestPairingApprovalAsync(string origin, string clientName, string pairingCode, CancellationToken ct) =>
                Task.FromResult(ApprovePairing);

            public Task<BridgeExecutionResult> ExecuteRequestAsync(BridgeSendRequest req, CancellationToken ct)
            {
                ExecutedCount++;
                return Task.FromResult(new BridgeExecutionResult
                {
                    Ok = true,
                    Message = "OK",
                    Summary = new BridgeExecutionSummary { Solids = 1, MaterialParams = 1, ReferencePlanes = 5 },
                });
            }
        }

        private static int FindFreeLoopbackPort()
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            return port;
        }

        [Fact]
        public async Task SupportsCorsPnaPairingAndAuthenticatedSend()
        {
            int port = FindFreeLoopbackPort();
            var cfg = new BridgeConfig { Port = port };
            cfg.AllowedOrigins.Add("https://app.kubicbim.example");
            var exec = new FakeExecutor();
            var token = BridgeConfig.GenerateSessionToken();

            using var server = new LoopbackHttpServer(cfg, exec, token);
            server.Start(port, allowPortFallback: false);

            using var http = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}") };

            // 1. Forbidden origin rejected with 403
            using (var badReq = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health"))
            {
                badReq.Headers.Add("Origin", "https://evil.example.com");
                var badResp = await http.SendAsync(badReq);
                Assert.Equal(HttpStatusCode.Forbidden, badResp.StatusCode);
            }

            // 2. Pair approved returns session token
            using (var pairReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/pair"))
            {
                pairReq.Headers.Add("Origin", "https://app.kubicbim.example");
                pairReq.Content = new StringContent(
                    @"{""protocolVersion"":1,""clientName"":""KubicBIM Web"",""pairingCode"":""123456""}",
                    Encoding.UTF8,
                    "application/json");
                var pairResp = await http.SendAsync(pairReq);
                Assert.Equal(HttpStatusCode.OK, pairResp.StatusCode);
                var doc = JsonDocument.Parse(await pairResp.Content.ReadAsStringAsync());
                Assert.True(doc.RootElement.GetProperty("ok").GetBoolean());
                Assert.Equal(token, doc.RootElement.GetProperty("token").GetString());
            }

            // 3. Send without token returns 401
            using (var unauthReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/send"))
            {
                unauthReq.Headers.Add("Origin", "http://localhost:5173");
                unauthReq.Content = new StringContent(ProtocolValidatorTests.BuildValidSendJson(), Encoding.UTF8, "application/json");
                var unauthResp = await http.SendAsync(unauthReq);
                Assert.Equal(HttpStatusCode.Unauthorized, unauthResp.StatusCode);
            }

            // 4. Send with paired token executes cleanly
            using (var sendReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/send"))
            {
                sendReq.Headers.Add("Origin", "https://app.kubicbim.example");
                sendReq.Headers.Add(BridgeConstants.TokenHeader, token);
                sendReq.Content = new StringContent(ProtocolValidatorTests.BuildValidSendJson(), Encoding.UTF8, "application/json");
                var sendResp = await http.SendAsync(sendReq);
                Assert.Equal(HttpStatusCode.OK, sendResp.StatusCode);
                Assert.Equal(1, exec.ExecutedCount);
            }
        }
    }
}
