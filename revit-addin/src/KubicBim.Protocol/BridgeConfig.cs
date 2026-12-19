using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace KubicBim.Protocol
{
    public sealed class BridgeConfig
    {
        [JsonIgnore]
        public string Host { get; private set; } = BridgeConstants.DefaultHost;

        [JsonPropertyName("port")]
        public int Port { get; set; } = BridgeConstants.DefaultPort;

        [JsonPropertyName("allowedOrigins")]
        public List<string> AllowedOrigins { get; set; } = new List<string>(DefaultAllowedOrigins);

        [JsonPropertyName("webAppUrl")]
        public string WebAppUrl { get; set; } = DefaultWebAppUrl;

        [JsonPropertyName("defaultRftPath")]
        public string DefaultRftPath { get; set; } = string.Empty;

        [JsonPropertyName("categoryRftPaths")]
        public Dictionary<string, string> CategoryRftPaths { get; set; } = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        [JsonPropertyName("defaultSaveDirectory")]
        public string DefaultSaveDirectory { get; set; } = GetDefaultSaveDirectory();

        [JsonPropertyName("requestTimeoutSeconds")]
        public int RequestTimeoutSeconds { get; set; } = 45;

        [JsonPropertyName("updateManifestUrl")]
        public string UpdateManifestUrl { get; set; } = string.Empty;

        [JsonPropertyName("autoStart")]
        public bool AutoStart { get; set; } = true;

        public const string DefaultWebAppUrl = "http://localhost:5173";
        public const string ExtraOriginsEnvVar = "KUBICBIM_BRIDGE_ALLOWED_ORIGINS";

        public static readonly string[] DefaultAllowedOrigins =
        {
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        };

        public static string GetDefaultConfigPath()
        {
            var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (string.IsNullOrWhiteSpace(appData))
            {
                appData = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            }
            return Path.Combine(appData, "MuebleGen", "revit_bridge_config.json");
        }

        public static string GetDefaultTokenPath()
        {
            var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (string.IsNullOrWhiteSpace(appData))
            {
                appData = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            }
            return Path.Combine(appData, "MuebleGen", "revit_bridge_token.dpapi");
        }

        public static string GetDefaultSaveDirectory()
        {
            var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            return Path.Combine(docs, "MuebleGen_Families");
        }

        public static int NormalizePort(int port)
        {
            return (port >= BridgeConstants.MinPort && port <= BridgeConstants.MaxPort)
                ? port
                : BridgeConstants.DefaultPort;
        }

        public static string NormalizeOrigin(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
            var trimmed = raw!.Trim().TrimEnd('/');
            if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)) return string.Empty;
            if (!string.Equals(uri.Scheme, "http", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase))
            {
                return string.Empty;
            }
            return uri.GetLeftPart(UriPartial.Authority).TrimEnd('/');
        }

        public static string GenerateSessionToken(int numBytes = 24)
        {
            var bytes = new byte[numBytes];
            using (var rng = RandomNumberGenerator.Create())
            {
                rng.GetBytes(bytes);
            }
            var sb = new StringBuilder(numBytes * 2);
            foreach (var b in bytes)
            {
                sb.Append(b.ToString("x2"));
            }
            return sb.ToString();
        }

        public static string GeneratePairingCode()
        {
            var bytes = new byte[4];
            using (var rng = RandomNumberGenerator.Create())
            {
                rng.GetBytes(bytes);
            }
            uint value = BitConverter.ToUInt32(bytes, 0) % 1000000u;
            return value.ToString("D6");
        }

        public static bool ConstantTimeTokenEquals(string? provided, string? expected)
        {
            if (string.IsNullOrWhiteSpace(provided) || string.IsNullOrWhiteSpace(expected))
            {
                return false;
            }
            var a = Encoding.UTF8.GetBytes(provided!.Trim());
            var b = Encoding.UTF8.GetBytes(expected!.Trim());
            if (a.Length != b.Length)
            {
                return false;
            }
            int diff = 0;
            for (int i = 0; i < a.Length; i++)
            {
                diff |= a[i] ^ b[i];
            }
            return diff == 0;
        }

        public static bool IsOriginAllowed(string? origin, IEnumerable<string> allowedOrigins)
        {
            if (string.IsNullOrWhiteSpace(origin))
            {
                return true;
            }
            var norm = NormalizeOrigin(origin);
            if (string.IsNullOrEmpty(norm))
            {
                return false;
            }
            foreach (var candidate in allowedOrigins)
            {
                if (string.Equals(NormalizeOrigin(candidate), norm, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        public static BridgeConfig Load(string? configPath = null)
        {
            var path = string.IsNullOrWhiteSpace(configPath) ? GetDefaultConfigPath() : configPath!;
            var cfg = new BridgeConfig();

            if (File.Exists(path))
            {
                try
                {
                    var raw = File.ReadAllText(path, Encoding.UTF8);
                    var loaded = JsonSerializer.Deserialize<BridgeConfig>(raw);
                    if (loaded != null)
                    {
                        cfg.Port = NormalizePort(loaded.Port);
                        cfg.WebAppUrl = string.IsNullOrWhiteSpace(loaded.WebAppUrl)
                            ? DefaultWebAppUrl
                            : loaded.WebAppUrl.Trim().Split('#')[0];
                        cfg.DefaultRftPath = (loaded.DefaultRftPath ?? string.Empty).Trim();
                        cfg.DefaultSaveDirectory = string.IsNullOrWhiteSpace(loaded.DefaultSaveDirectory)
                            ? GetDefaultSaveDirectory()
                            : loaded.DefaultSaveDirectory.Trim();
                        cfg.RequestTimeoutSeconds = (loaded.RequestTimeoutSeconds >= 5 && loaded.RequestTimeoutSeconds <= 300)
                            ? loaded.RequestTimeoutSeconds
                            : 45;
                        cfg.UpdateManifestUrl = (loaded.UpdateManifestUrl ?? string.Empty).Trim();
                        cfg.AutoStart = loaded.AutoStart;

                        if (loaded.AllowedOrigins != null && loaded.AllowedOrigins.Count > 0)
                        {
                            var cleaned = new List<string>();
                            foreach (var orig in loaded.AllowedOrigins)
                            {
                                var norm = NormalizeOrigin(orig);
                                if (!string.IsNullOrEmpty(norm) && !cleaned.Contains(norm))
                                {
                                    cleaned.Add(norm);
                                }
                            }
                            if (cleaned.Count > 0)
                            {
                                cfg.AllowedOrigins = cleaned;
                            }
                        }

                        if (loaded.CategoryRftPaths != null)
                        {
                            cfg.CategoryRftPaths = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                            foreach (var kv in loaded.CategoryRftPaths)
                            {
                                if (!string.IsNullOrWhiteSpace(kv.Key) && !string.IsNullOrWhiteSpace(kv.Value))
                                {
                                    cfg.CategoryRftPaths[kv.Key.Trim()] = kv.Value.Trim();
                                }
                            }
                        }
                    }
                }
                catch
                {
                    // Fall back to safe defaults if user config JSON is corrupted
                }
            }

            var envOrigins = Environment.GetEnvironmentVariable(ExtraOriginsEnvVar);
            if (!string.IsNullOrWhiteSpace(envOrigins))
            {
                foreach (var item in envOrigins.Split(','))
                {
                    var norm = NormalizeOrigin(item);
                    if (!string.IsNullOrEmpty(norm) && !cfg.AllowedOrigins.Contains(norm))
                    {
                        cfg.AllowedOrigins.Add(norm);
                    }
                }
            }

            var webOrigin = NormalizeOrigin(cfg.WebAppUrl);
            if (!string.IsNullOrEmpty(webOrigin) && !cfg.AllowedOrigins.Contains(webOrigin))
            {
                cfg.AllowedOrigins.Add(webOrigin);
            }

            cfg.Host = BridgeConstants.DefaultHost;
            return cfg;
        }

        public string Save(string? configPath = null)
        {
            var path = string.IsNullOrWhiteSpace(configPath) ? GetDefaultConfigPath() : configPath!;
            var dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
            {
                Directory.CreateDirectory(dir);
            }
            Host = BridgeConstants.DefaultHost;
            Port = NormalizePort(Port);
            var json = JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true });
            File.WriteAllText(path, json, Encoding.UTF8);
            return path;
        }

        /// <summary>
        /// Loads or creates a DPAPI-protected per-user pairing token on Windows so approved browsers
        /// stay paired smoothly across Revit restarts while preventing other local users from reading it.
        /// </summary>
        public static string LoadOrCreateProtectedToken(string? tokenPath = null)
        {
            var path = string.IsNullOrWhiteSpace(tokenPath) ? GetDefaultTokenPath() : tokenPath!;
            try
            {
                if (File.Exists(path))
                {
                    var encrypted = File.ReadAllBytes(path);
                    var raw = ProtectedData.Unprotect(encrypted, null, DataProtectionScope.CurrentUser);
                    var decoded = Encoding.UTF8.GetString(raw).Trim();
                    if (decoded.Length >= 32)
                    {
                        return decoded;
                    }
                }
            }
            catch
            {
                // Regenerate below if DPAPI blob is unreadable or on non-Windows host
            }

            var fresh = GenerateSessionToken();
            try
            {
                var dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }
                var encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(fresh), null, DataProtectionScope.CurrentUser);
                File.WriteAllBytes(path, encrypted);
            }
            catch
            {
                // Fallback to ephemeral in-memory token if DPAPI is unavailable
            }
            return fresh;
        }
    }
}
