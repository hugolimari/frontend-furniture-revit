using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace KubicBim.Protocol
{
    public static class RftDiscovery
    {
        private static readonly Dictionary<string, string[]> CategoryFilenames =
            new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
            {
                ["OST_Furniture"] = new[]
                {
                    "Mobiliario métrico.rft",
                    "Mobiliario metrico.rft",
                    "Metric Furniture.rft",
                    "Furniture.rft",
                },
                ["OST_Casework"] = new[]
                {
                    "Muebles de obra métricos.rft",
                    "Muebles de obra metricos.rft",
                    "Mobiliario de obra métrico.rft",
                    "Metric Casework.rft",
                    "Casework.rft",
                },
                ["OST_PlumbingFixtures"] = new[]
                {
                    "Aparato sanitario métrico.rft",
                    "Aparato sanitario metrico.rft",
                    "Aparatos sanitarios métricos.rft",
                    "Metric Plumbing Fixture.rft",
                    "Plumbing Fixture.rft",
                },
                ["OST_GenericModel"] = new[]
                {
                    "Modelo genérico métrico.rft",
                    "Modelo generico metrico.rft",
                    "Metric Generic Model.rft",
                    "Generic Model.rft",
                },
            };

        private static readonly string[] FallbackFilenames =
        {
            "Modelo genérico métrico.rft",
            "Modelo generico metrico.rft",
            "Metric Generic Model.rft",
            "Mobiliario métrico.rft",
            "Metric Furniture.rft",
            "Generic Model.rft",
        };

        private static readonly Regex BadFilenameChars = new Regex(@"[\\/:*?""<>|{}\[\];`~\r\n\t]+", RegexOptions.Compiled);

        public static string SanitizeFilenameStem(string? rawName, string fallback = "MuebleGen_Family")
        {
            var cleaned = BadFilenameChars.Replace((rawName ?? string.Empty).Trim(), "_").Trim(' ', '.');
            if (string.IsNullOrEmpty(cleaned)) return fallback;
            return cleaned.Length > 96 ? cleaned.Substring(0, 96) : cleaned;
        }

        public static string? DiscoverRftTemplatePath(
            string? category,
            string? revitFamilyTemplatePath = null,
            string? revitVersion = null,
            IEnumerable<string>? extraSearchDirs = null)
        {
            var searchDirs = CollectSearchDirectories(revitFamilyTemplatePath, revitVersion, extraSearchDirs);
            if (searchDirs.Count == 0) return null;

            var preferred = new List<string>();
            if (!string.IsNullOrWhiteSpace(category) && CategoryFilenames.TryGetValue(category!, out var catNames))
            {
                preferred.AddRange(catNames);
            }
            foreach (var fb in FallbackFilenames)
            {
                if (!preferred.Contains(fb)) preferred.Add(fb);
            }

            // Pass 1: accent-insensitive exact match in priority order
            foreach (var target in preferred)
            {
                var targetNorm = NormalizeAccentInsensitive(target);
                foreach (var dir in searchDirs)
                {
                    string[] files;
                    try
                    {
                        files = Directory.GetFiles(dir, "*.rft");
                    }
                    catch
                    {
                        continue;
                    }
                    foreach (var file in files)
                    {
                        if (NormalizeAccentInsensitive(Path.GetFileName(file)) == targetNorm)
                        {
                            return file;
                        }
                    }
                }
            }

            // Pass 2: fuzzy metric fallback
            foreach (var dir in searchDirs)
            {
                string[] files;
                try
                {
                    files = Directory.GetFiles(dir, "*.rft");
                    Array.Sort(files, StringComparer.OrdinalIgnoreCase);
                }
                catch
                {
                    continue;
                }
                foreach (var file in files)
                {
                    var norm = NormalizeAccentInsensitive(Path.GetFileName(file));
                    if (norm.Contains("metric") || norm.Contains("generico") || norm.Contains("mobiliario"))
                    {
                        return file;
                    }
                }
            }

            return null;
        }

        public static string ResolveRftTemplatePath(
            string? category,
            BridgeSendOptionsDto? options,
            BridgeConfig bridgeCfg,
            string? revitFamilyTemplatePath = null,
            string? revitVersion = null,
            IEnumerable<string>? extraSearchDirs = null)
        {
            var explicitCandidates = new List<string>();
            if (options != null && !string.IsNullOrWhiteSpace(options.RftPath))
            {
                explicitCandidates.Add(options.RftPath!.Trim());
            }
            if (!string.IsNullOrWhiteSpace(category) &&
                bridgeCfg.CategoryRftPaths.TryGetValue(category!, out var catPath) &&
                !string.IsNullOrWhiteSpace(catPath))
            {
                explicitCandidates.Add(catPath.Trim());
            }
            if (!string.IsNullOrWhiteSpace(bridgeCfg.DefaultRftPath))
            {
                explicitCandidates.Add(bridgeCfg.DefaultRftPath.Trim());
            }

            foreach (var path in explicitCandidates)
            {
                if (path.EndsWith(".rft", StringComparison.OrdinalIgnoreCase) && File.Exists(path))
                {
                    return path;
                }
            }

            var discovered = DiscoverRftTemplatePath(category, revitFamilyTemplatePath, revitVersion, extraSearchDirs);
            if (!string.IsNullOrEmpty(discovered))
            {
                return discovered!;
            }

            if (explicitCandidates.Count > 0)
            {
                throw new InvalidOperationException("No se encontró la plantilla .rft configurada en disco: " + explicitCandidates[0]);
            }
            throw new InvalidOperationException("No se encontró automáticamente ninguna plantilla métrica (.rft) de Revit. Configura una ruta manual en Ajustes.");
        }

        public static (string RfaPath, string FamilyName) ResolveRfaSavePath(
            ModelIrDto model,
            BridgeSendOptionsDto? options,
            BridgeConfig bridgeCfg)
        {
            var saveDir = !string.IsNullOrWhiteSpace(options?.SaveDirectory)
                ? options!.SaveDirectory!.Trim()
                : (!string.IsNullOrWhiteSpace(bridgeCfg.DefaultSaveDirectory)
                    ? bridgeCfg.DefaultSaveDirectory.Trim()
                    : BridgeConfig.GetDefaultSaveDirectory());

            if (!Directory.Exists(saveDir))
            {
                Directory.CreateDirectory(saveDir);
            }

            var rawStem = !string.IsNullOrWhiteSpace(options?.FamilyFileName)
                ? options!.FamilyFileName!
                : $"{model.TemplateId}_{model.TypeName}";
            var stem = SanitizeFilenameStem(rawStem);
            return (Path.Combine(saveDir, stem + ".rfa"), stem);
        }

        private static List<string> CollectSearchDirectories(
            string? revitFamilyTemplatePath,
            string? revitVersion,
            IEnumerable<string>? extraSearchDirs)
        {
            var dirs = new List<string>();
            void Push(string? d)
            {
                if (string.IsNullOrWhiteSpace(d)) return;
                var trimmed = d!.Trim();
                if (Directory.Exists(trimmed) && !dirs.Contains(trimmed))
                {
                    dirs.Add(trimmed);
                }
            }

            Push(revitFamilyTemplatePath);
            if (extraSearchDirs != null)
            {
                foreach (var d in extraSearchDirs) Push(d);
            }

            var programData = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            if (string.IsNullOrWhiteSpace(programData)) programData = @"C:\ProgramData";

            var versions = new List<string>();
            if (!string.IsNullOrWhiteSpace(revitVersion)) versions.Add(revitVersion!.Trim());
            foreach (var v in new[] { "2027", "2026", "2025", "2024" })
            {
                if (!versions.Contains(v)) versions.Add(v);
            }

            var subdirs = new[] { "Spanish", "English", "English-Metric", "English_I", "English-Imperial", "Metric", "Generic", "" };
            foreach (var v in versions)
            {
                var baseDir = Path.Combine(programData, "Autodesk", "RVT " + v, "Family Templates");
                if (!Directory.Exists(baseDir)) continue;
                foreach (var sub in subdirs)
                {
                    Push(string.IsNullOrEmpty(sub) ? baseDir : Path.Combine(baseDir, sub));
                }
                try
                {
                    foreach (var child in Directory.GetDirectories(baseDir)) Push(child);
                }
                catch
                {
                    // Ignore permission issues
                }
            }

            return dirs;
        }

        private static string NormalizeAccentInsensitive(string input)
        {
            var normalized = input.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(normalized.Length);
            foreach (var ch in normalized)
            {
                if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
                {
                    sb.Append(char.ToLowerInvariant(ch));
                }
            }
            return sb.ToString().Normalize(NormalizationForm.FormC);
        }
    }
}
