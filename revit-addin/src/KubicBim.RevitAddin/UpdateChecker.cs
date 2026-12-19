using System;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using KubicBim.Protocol;

namespace KubicBim.RevitAddin
{
    public sealed class UpdateManifestInfo
    {
        [JsonPropertyName("version")]
        public string Version { get; set; } = string.Empty;

        [JsonPropertyName("downloadUrl")]
        public string DownloadUrl { get; set; } = string.Empty;

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }
    }

    public static class UpdateChecker
    {
        private static readonly HttpClient Http = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(5),
        };

        public static async Task<UpdateManifestInfo?> CheckForUpdateAsync(string manifestUrl)
        {
            if (string.IsNullOrWhiteSpace(manifestUrl)) return null;
            if (!Uri.TryCreate(manifestUrl, UriKind.Absolute, out var uri) ||
                !string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            try
            {
                var json = await Http.GetStringAsync(uri).ConfigureAwait(false);
                var info = JsonSerializer.Deserialize<UpdateManifestInfo>(json);
                if (info == null || string.IsNullOrWhiteSpace(info.Version) || string.IsNullOrWhiteSpace(info.DownloadUrl))
                {
                    return null;
                }

                if (Version.TryParse(info.Version.Trim(), out var remoteVer) &&
                    Version.TryParse(BridgeConstants.BridgeVersion, out var localVer) &&
                    remoteVer > localVer)
                {
                    return info;
                }
            }
            catch
            {
                // Silent failure — never interrupt Revit startup
            }
            return null;
        }
    }
}
