using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace KubicBim.Protocol
{
    /// <summary>
    /// Strict zero-RCE JSON ModelIR validator enforcing allowlisted keys, Revit naming safety,
    /// B-Rep tolerances (>= 3 mm), and valid void cut references before deserializing or executing.
    /// </summary>
    public static class ProtocolValidator
    {
        private static readonly HashSet<string> TopLevelAllowedKeys = new HashSet<string>(StringComparer.Ordinal)
        {
            "protocolVersion", "requestId", "action", "model", "options",
        };

        private static readonly HashSet<string> OptionsAllowedKeys = new HashSet<string>(StringComparer.Ordinal)
        {
            "rftPath", "saveDirectory", "familyFileName", "overwriteExisting", "overwriteParameterValues", "replaceExistingForms",
        };

        private static readonly HashSet<string> ModelAllowedKeys = new HashSet<string>(StringComparer.Ordinal)
        {
            "templateId", "typeName", "category", "originMode", "frontSideLabel",
            "primitives", "symbolicLines", "connectors", "materials",
            "infoParams", "visibilityParams", "derivedParams", "identity",
            "typeVariants", "sharedParameters", "fullBounds", "activeBounds",
        };

        private static readonly HashSet<string> IdentityAllowedKeys = new HashSet<string>(StringComparer.Ordinal)
        {
            "description", "typeComments", "manufacturer", "modelCode", "keynote", "classificationCode", "unitCost", "url",
        };

        private static readonly HashSet<string> PairAllowedKeys = new HashSet<string>(StringComparer.Ordinal)
        {
            "protocolVersion", "clientName", "pairingCode",
        };

        private static readonly HashSet<string> ValidActions = new HashSet<string>(StringComparer.Ordinal)
        {
            "generate_active_rfa", "create_and_load_rvt",
        };

        private static readonly HashSet<string> ValidCategories = new HashSet<string>(StringComparer.Ordinal)
        {
            "OST_Furniture", "OST_Casework", "OST_PlumbingFixtures", "OST_GenericModel",
        };

        private static readonly HashSet<string> ValidOriginModes = new HashSet<string>(StringComparer.Ordinal)
        {
            "corner", "back-center", "center",
        };

        private static readonly HashSet<string> ValidFrontLabels = new HashSet<string>(StringComparer.Ordinal)
        {
            "+Y", "-Y", "+X", "-X",
        };

        private static readonly HashSet<string> ValidPrimitiveKinds = new HashSet<string>(StringComparer.Ordinal)
        {
            "box", "cylinder", "polygon", "stadium", "arc_band", "revolve", "sweep", "blend",
        };

        private static readonly HashSet<string> ValidMepKinds = new HashSet<string>(StringComparer.Ordinal)
        {
            "cold_water", "hot_water", "sanitary", "electrical", "data",
        };

        private static readonly Regex RevitNameRegex = new Regex(@"^[A-Za-z_][A-Za-z0-9_]*$", RegexOptions.Compiled);
        private static readonly Regex RequestIdRegex = new Regex(@"^[A-Za-z0-9_-]{4,64}$", RegexOptions.Compiled);
        private static readonly Regex PairingCodeRegex = new Regex(@"^[0-9]{6}$", RegexOptions.Compiled);
        private static readonly Regex ForbiddenRevitCharsRegex = new Regex(@"[\\:{}\[\]|;<>?`~]", RegexOptions.Compiled);
        private static readonly Regex ControlCharsRegex = new Regex(@"[\x00-\x1f\x7f]", RegexOptions.Compiled);

        private static readonly JsonSerializerOptions JsonOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = false,
            ReadCommentHandling = JsonCommentHandling.Disallow,
            AllowTrailingCommas = false,
        };

        public static PairRequestDto ValidatePairJson(string? rawJson)
        {
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                return new PairRequestDto();
            }

            JsonDocument doc;
            try
            {
                doc = JsonDocument.Parse(rawJson!);
            }
            catch
            {
                throw new ProtocolValidationException("INVALID_JSON", "Pair request body is not valid UTF-8 JSON.");
            }

            using (doc)
            {
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                {
                    throw new ProtocolValidationException("INVALID_PAYLOAD", "Pair request body must be a JSON object.");
                }
                EnsureAllowedKeys(root, PairAllowedKeys, "pair");

                var res = new PairRequestDto();
                if (root.TryGetProperty("protocolVersion", out var pv))
                {
                    if (pv.ValueKind != JsonValueKind.Number || !pv.TryGetInt32(out int v) || v != BridgeConstants.ProtocolVersion)
                    {
                        throw new ProtocolValidationException("UNSUPPORTED_PROTOCOL", "Unsupported protocolVersion.", "protocolVersion");
                    }
                }
                if (root.TryGetProperty("clientName", out var cn) && cn.ValueKind != JsonValueKind.Null)
                {
                    res.ClientName = CheckNonEmptyString(cn.ValueKind == JsonValueKind.String ? cn.GetString() : null, "clientName", 64);
                }
                if (root.TryGetProperty("pairingCode", out var pc) && pc.ValueKind != JsonValueKind.Null)
                {
                    var rawCode = CheckNonEmptyString(pc.ValueKind == JsonValueKind.String ? pc.GetString() : null, "pairingCode", 16)
                        .Replace("-", string.Empty)
                        .Replace(" ", string.Empty);
                    if (!PairingCodeRegex.IsMatch(rawCode))
                    {
                        throw new ProtocolValidationException("INVALID_PAIRING_CODE", "pairingCode must be 6 digits.", "pairingCode");
                    }
                    res.PairingCode = rawCode;
                }
                return res;
            }
        }

        public static BridgeSendRequest ValidateSendJson(string rawJson)
        {
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                throw new ProtocolValidationException("INVALID_JSON", "Request body cannot be empty.");
            }

            JsonDocument doc;
            try
            {
                doc = JsonDocument.Parse(rawJson);
            }
            catch
            {
                throw new ProtocolValidationException("INVALID_JSON", "Request body is not valid UTF-8 JSON.");
            }

            using (doc)
            {
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                {
                    throw new ProtocolValidationException("INVALID_PAYLOAD", "Request body must be a JSON object.");
                }
                EnsureAllowedKeys(root, TopLevelAllowedKeys, "request");

                if (root.TryGetProperty("options", out var optsEl) && optsEl.ValueKind != JsonValueKind.Null)
                {
                    if (optsEl.ValueKind != JsonValueKind.Object)
                    {
                        throw new ProtocolValidationException("INVALID_OPTIONS", "Field 'options' must be an object.", "options");
                    }
                    EnsureAllowedKeys(optsEl, OptionsAllowedKeys, "options");
                }

                if (!root.TryGetProperty("model", out var modelEl) || modelEl.ValueKind != JsonValueKind.Object)
                {
                    throw new ProtocolValidationException("INVALID_MODEL", "Field 'model' must be a JSON object.", "model");
                }
                EnsureAllowedKeys(modelEl, ModelAllowedKeys, "model");

                if (modelEl.TryGetProperty("identity", out var identEl) && identEl.ValueKind == JsonValueKind.Object)
                {
                    EnsureAllowedKeys(identEl, IdentityAllowedKeys, "model.identity");
                }

                BridgeSendRequest? req;
                try
                {
                    req = JsonSerializer.Deserialize<BridgeSendRequest>(rawJson, JsonOptions);
                }
                catch (Exception ex)
                {
                    throw new ProtocolValidationException("INVALID_PAYLOAD", "Failed to deserialize BridgeSendRequest: " + ex.Message);
                }

                if (req == null)
                {
                    throw new ProtocolValidationException("INVALID_PAYLOAD", "Deserialized request is null.");
                }

                ValidateRequestObject(req);
                return req;
            }
        }

        public static void ValidateRequestObject(BridgeSendRequest req)
        {
            if (req.ProtocolVersion != BridgeConstants.ProtocolVersion)
            {
                throw new ProtocolValidationException("UNSUPPORTED_PROTOCOL", "Unsupported protocolVersion.", "protocolVersion");
            }
            var reqId = CheckNonEmptyString(req.RequestId, "requestId", 64);
            if (!RequestIdRegex.IsMatch(reqId))
            {
                throw new ProtocolValidationException("INVALID_REQUEST_ID", "Invalid requestId format.", "requestId");
            }
            req.RequestId = reqId;

            if (!ValidActions.Contains(req.Action))
            {
                throw new ProtocolValidationException("INVALID_ACTION", $"Unsupported action '{req.Action}'.", "action");
            }

            if (req.Options != null)
            {
                ValidateOptions(req.Options);
            }

            var model = req.Model ?? throw new ProtocolValidationException("INVALID_MODEL", "Model is required.", "model");
            model.TemplateId = CheckNonEmptyString(model.TemplateId, "model.templateId", 80);
            model.TypeName = CheckNonEmptyString(model.TypeName, "model.typeName", 128, disallowRevitChars: true);

            if (!ValidCategories.Contains(model.Category))
            {
                throw new ProtocolValidationException("INVALID_CATEGORY", $"Category '{model.Category}' is not allowed.", "model.category");
            }
            if (!string.IsNullOrEmpty(model.OriginMode) && !ValidOriginModes.Contains(model.OriginMode!))
            {
                throw new ProtocolValidationException("INVALID_ORIGIN_MODE", "Invalid originMode.", "model.originMode");
            }
            if (!string.IsNullOrEmpty(model.FrontSideLabel) && !ValidFrontLabels.Contains(model.FrontSideLabel!))
            {
                throw new ProtocolValidationException("INVALID_FRONT_LABEL", "Invalid frontSideLabel.", "model.frontSideLabel");
            }

            // Materials
            if (model.Materials == null || model.Materials.Count == 0 || model.Materials.Count > 128)
            {
                throw new ProtocolValidationException("INVALID_MATERIALS", "model.materials must be a non-empty list.", "model.materials");
            }
            var matIds = new HashSet<string>(StringComparer.Ordinal);
            var matParamNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < model.Materials.Count; i++)
            {
                var mat = model.Materials[i];
                var mfield = $"model.materials[{i}]";
                var mid = CheckNonEmptyString(mat.Id, mfield + ".id", 80);
                if (!matIds.Add(mid))
                {
                    throw new ProtocolValidationException("DUPLICATE_MATERIAL_ID", $"Duplicate material id '{mid}'.", mfield);
                }
                mat.RevitName = CheckNonEmptyString(mat.RevitName, mfield + ".revitName", 128, disallowRevitChars: true);
                if (!string.IsNullOrWhiteSpace(mat.ParamName))
                {
                    var pname = CheckNonEmptyString(mat.ParamName, mfield + ".paramName", 128);
                    if (!RevitNameRegex.IsMatch(pname))
                    {
                        throw new ProtocolValidationException("INVALID_PARAM_NAME", "Invalid material paramName.", mfield);
                    }
                    if (!matParamNames.Add(pname))
                    {
                        throw new ProtocolValidationException("DUPLICATE_PARAM_NAME", "Duplicate material paramName.", mfield);
                    }
                }
                ValidateRgb(mat.Rgb, mfield + ".rgb");
                if (mat.Shininess < 0 || mat.Shininess > 128)
                {
                    throw new ProtocolValidationException("INVALID_MATERIAL", "shininess out of [0, 128].", mfield);
                }
                if (mat.Smoothness < 0 || mat.Smoothness > 100)
                {
                    throw new ProtocolValidationException("INVALID_MATERIAL", "smoothness out of [0, 100].", mfield);
                }
            }

            // Info / Visibility / Derived params
            if (model.InfoParams != null)
            {
                for (int i = 0; i < model.InfoParams.Count; i++)
                {
                    var ip = model.InfoParams[i];
                    var rname = CheckNonEmptyString(ip.RevitName, $"model.infoParams[{i}].revitName", 128);
                    if (!RevitNameRegex.IsMatch(rname))
                    {
                        throw new ProtocolValidationException("INVALID_PARAM_NAME", $"Invalid infoParam revitName '{rname}'.");
                    }
                    EnsureFinite(ip.Meters, $"model.infoParams[{i}].meters");
                }
            }

            var visIds = new HashSet<string>(StringComparer.Ordinal);
            var baseVisIds = new HashSet<string>(StringComparer.Ordinal);
            if (model.VisibilityParams != null)
            {
                for (int i = 0; i < model.VisibilityParams.Count; i++)
                {
                    var vp = model.VisibilityParams[i];
                    var vid = CheckNonEmptyString(vp.Id, $"model.visibilityParams[{i}].id", 120);
                    var rname = CheckNonEmptyString(vp.RevitName, $"model.visibilityParams[{i}].revitName", 128);
                    if (!RevitNameRegex.IsMatch(rname))
                    {
                        throw new ProtocolValidationException("INVALID_PARAM_NAME", $"Invalid visibility revitName '{rname}'.");
                    }
                    baseVisIds.Add(vid);
                    visIds.Add(vid);
                }
            }

            if (model.DerivedParams != null)
            {
                for (int i = 0; i < model.DerivedParams.Count; i++)
                {
                    var dp = model.DerivedParams[i];
                    var did = CheckNonEmptyString(dp.Id, $"model.derivedParams[{i}].id", 120);
                    var rname = CheckNonEmptyString(dp.RevitName, $"model.derivedParams[{i}].revitName", 128);
                    if (!RevitNameRegex.IsMatch(rname))
                    {
                        throw new ProtocolValidationException("INVALID_PARAM_NAME", $"Invalid derived revitName '{rname}'.");
                    }
                    if (dp.Op != "not" && dp.Op != "and")
                    {
                        throw new ProtocolValidationException("INVALID_DERIVED_PARAMS", "derived op must be 'not' or 'and'.");
                    }
                    if (!RevitNameRegex.IsMatch(CheckNonEmptyString(dp.SourceRevitName, $"model.derivedParams[{i}].sourceRevitName", 128)))
                    {
                        throw new ProtocolValidationException("INVALID_PARAM_NAME", "Invalid sourceRevitName.");
                    }
                    visIds.Add(did);
                }
            }

            // Primitives
            if (model.Primitives == null || model.Primitives.Count == 0 || model.Primitives.Count > 2000)
            {
                throw new ProtocolValidationException("INVALID_PRIMITIVES", "model.primitives must be non-empty (max 2000).", "model.primitives");
            }
            var solidIds = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < model.Primitives.Count; i++)
            {
                var prim = model.Primitives[i];
                ValidatePrimitive(prim, i, matIds, visIds);
                if (!prim.IsVoid) solidIds.Add(prim.Id);
            }
            for (int i = 0; i < model.Primitives.Count; i++)
            {
                var prim = model.Primitives[i];
                if (prim.IsVoid && prim.CutTargetIds != null)
                {
                    foreach (var tid in prim.CutTargetIds)
                    {
                        if (tid == prim.Id || !solidIds.Contains(tid))
                        {
                            throw new ProtocolValidationException("INVALID_VOID_CUT", $"Void '{prim.Id}' references invalid cutTargetId '{tid}'.", $"model.primitives[{i}].cutTargetIds");
                        }
                    }
                }
            }

            // Connectors
            if (model.Connectors != null)
            {
                if (model.Connectors.Count > 128)
                {
                    throw new ProtocolValidationException("INVALID_CONNECTORS", "Too many MEP connectors.", "model.connectors");
                }
                var seenConn = new HashSet<string>(StringComparer.Ordinal);
                for (int i = 0; i < model.Connectors.Count; i++)
                {
                    var c = model.Connectors[i];
                    var cf = $"model.connectors[{i}]";
                    var cid = CheckNonEmptyString(c.Id, cf + ".id", 120);
                    if (!seenConn.Add(cid))
                    {
                        throw new ProtocolValidationException("DUPLICATE_CONNECTOR_ID", $"Duplicate connector '{cid}'.", cf);
                    }
                    if (!ValidMepKinds.Contains(c.Kind))
                    {
                        throw new ProtocolValidationException("INVALID_CONNECTOR_KIND", "Unsupported MEP connector kind.", cf);
                    }
                    ValidateVec3(c.Position, cf + ".position");
                    ValidateVec3(c.Normal, cf + ".normal");
                    double nLen = Math.Sqrt(c.Normal[0] * c.Normal[0] + c.Normal[1] * c.Normal[1] + c.Normal[2] * c.Normal[2]);
                    if (nLen < 1e-6)
                    {
                        throw new ProtocolValidationException("ZERO_NORMAL", "Connector normal cannot be zero.", cf);
                    }
                }
            }

            // Bounds
            ValidateBounds(model.FullBounds, "model.fullBounds");
            ValidateBounds(model.ActiveBounds, "model.activeBounds");

            // Shared parameters
            if (model.SharedParameters != null && !string.IsNullOrWhiteSpace(model.SharedParameters.FilePath))
            {
                var spPath = CheckNonEmptyString(model.SharedParameters.FilePath, "model.sharedParameters.filePath", 512);
                if (!spPath.EndsWith(".txt", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ProtocolValidationException("INVALID_SHARED_PARAMS", "sharedParameters.filePath must end with .txt.", "model.sharedParameters.filePath");
                }
            }
        }

        private static void ValidateOptions(BridgeSendOptionsDto options)
        {
            if (!string.IsNullOrWhiteSpace(options.RftPath))
            {
                var rft = CheckNonEmptyString(options.RftPath, "options.rftPath", 512);
                if (!rft.EndsWith(".rft", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ProtocolValidationException("INVALID_RFT_EXTENSION", "rftPath must end with .rft.", "options.rftPath");
                }
                options.RftPath = rft;
            }
            if (!string.IsNullOrWhiteSpace(options.SaveDirectory))
            {
                options.SaveDirectory = CheckNonEmptyString(options.SaveDirectory, "options.saveDirectory", 512);
            }
            if (!string.IsNullOrWhiteSpace(options.FamilyFileName))
            {
                var fname = CheckNonEmptyString(options.FamilyFileName, "options.familyFileName", 120, disallowRevitChars: true);
                if (fname.Contains("..") || fname.Contains("/") || fname.Contains("\\"))
                {
                    throw new ProtocolValidationException("INVALID_FAMILY_FILENAME", "familyFileName cannot contain path separators or '..'.", "options.familyFileName");
                }
                if (fname.EndsWith(".rfa", StringComparison.OrdinalIgnoreCase))
                {
                    fname = fname.Substring(0, fname.Length - 4);
                }
                options.FamilyFileName = fname;
            }
        }

        private static void ValidatePrimitive(PrimitiveDto p, int idx, HashSet<string> matIds, HashSet<string> visIds)
        {
            var field = $"model.primitives[{idx}]";
            if (!ValidPrimitiveKinds.Contains(p.Kind))
            {
                throw new ProtocolValidationException("INVALID_PRIMITIVE_KIND", $"Unsupported primitive kind '{p.Kind}'.", field);
            }
            p.Id = CheckNonEmptyString(p.Id, field + ".id", 120);
            p.MaterialId = CheckNonEmptyString(p.MaterialId, field + ".materialId", 80);
            if (!matIds.Contains(p.MaterialId))
            {
                throw new ProtocolValidationException("UNKNOWN_MATERIAL", $"Unknown materialId '{p.MaterialId}'.", field + ".materialId");
            }
            if (!string.IsNullOrWhiteSpace(p.VisibilityParamId) && !visIds.Contains(p.VisibilityParamId!))
            {
                throw new ProtocolValidationException("UNKNOWN_VISIBILITY_PARAM", $"Unknown visibilityParamId '{p.VisibilityParamId}'.", field);
            }
            if (!string.IsNullOrWhiteSpace(p.Subcategory))
            {
                CheckNonEmptyString(p.Subcategory, field + ".subcategory", 80, disallowRevitChars: true);
            }
            if (p.Rotation != null) ValidateVec3(p.Rotation, field + ".rotation");
            if (p.Pivot != null) ValidateVec3(p.Pivot, field + ".pivot");
            if (!p.IsVoid && p.CutTargetIds != null && p.CutTargetIds.Count > 0)
            {
                throw new ProtocolValidationException("INVALID_VOID_CUT", "cutTargetIds requires isVoid=true.", field + ".cutTargetIds");
            }

            if (p.Kind != "revolve" && p.Kind != "sweep")
            {
                if (!p.ZIni.HasValue || !p.ZFin.HasValue)
                {
                    throw new ProtocolValidationException("INVALID_Z", "zIni/zFin required.", field);
                }
                EnsureFinite(p.ZIni.Value, field + ".zIni");
                EnsureFinite(p.ZFin.Value, field + ".zFin");
                var axis = p.Kind == "cylinder" ? (p.Axis ?? "Z") : "Z";
                if (axis == "Z" && (p.ZFin.Value - p.ZIni.Value) < BridgeConstants.MinCurveMeters)
                {
                    throw new ProtocolValidationException("SHORT_HEIGHT", "Primitive height below 3mm tolerance.", field);
                }
            }

            switch (p.Kind)
            {
                case "box":
                    if (!p.X1.HasValue || !p.Y1.HasValue || !p.X2.HasValue || !p.Y2.HasValue)
                        throw new ProtocolValidationException("INVALID_BOX", "Box requires x1,y1,x2,y2.", field);
                    if ((p.X2.Value - p.X1.Value) < BridgeConstants.MinCurveMeters || (p.Y2.Value - p.Y1.Value) < BridgeConstants.MinCurveMeters)
                        throw new ProtocolValidationException("SHORT_BOX_DIM", "Box dimensions below 3mm tolerance.", field);
                    break;
                case "cylinder":
                    if (!p.Cx.HasValue || !p.Cy.HasValue || !p.Radius.HasValue || p.Radius.Value < BridgeConstants.MinCurveMeters)
                        throw new ProtocolValidationException("SHORT_RADIUS", "Cylinder radius below 3mm.", field);
                    break;
                case "polygon":
                    if (p.Outer == null || p.Outer.Count < 3 || p.Outer.Count > 512)
                        throw new ProtocolValidationException("INVALID_POLYGON", "Polygon requires 3..512 outer points.", field);
                    break;
                case "stadium":
                    if (!p.Cx.HasValue || !p.Cy.HasValue || !p.RMinor.HasValue || !p.HalfStraight.HasValue || p.RMinor.Value < BridgeConstants.MinCurveMeters || p.HalfStraight.Value < 0)
                        throw new ProtocolValidationException("INVALID_STADIUM", "Invalid stadium dimensions.", field);
                    if (p.Orientation != "H" && p.Orientation != "V")
                        throw new ProtocolValidationException("INVALID_STADIUM", "Stadium orientation must be H or V.", field);
                    break;
                case "arc_band":
                    if (!p.Cx.HasValue || !p.Cy.HasValue || !p.RInt.HasValue || !p.RExt.HasValue || !p.AngIni.HasValue || !p.AngFin.HasValue)
                        throw new ProtocolValidationException("INVALID_ARC_BAND", "Missing arc_band fields.", field);
                    if (p.RInt.Value < BridgeConstants.MinCurveMeters || (p.RExt.Value - p.RInt.Value) < BridgeConstants.MinCurveMeters)
                        throw new ProtocolValidationException("INVALID_ARC_RADII", "arc_band radii below 3mm.", field);
                    break;
                case "revolve":
                    if (!p.Profile.HasValue || p.Profile.Value.ValueKind != JsonValueKind.Array || p.Profile.Value.GetArrayLength() < 3)
                        throw new ProtocolValidationException("INVALID_REVOLVE", "Revolve requires 2D profile array.", field);
                    ValidateVec3(p.AxisOrigin, field + ".axisOrigin");
                    if (!p.Angle.HasValue || p.Angle.Value < 0.05 || p.Angle.Value > (2.0 * Math.PI + 1e-4))
                        throw new ProtocolValidationException("INVALID_REVOLVE", "Revolve angle out of bounds.", field);
                    break;
                case "sweep":
                    if (!p.Profile.HasValue || p.Profile.Value.ValueKind != JsonValueKind.Object)
                        throw new ProtocolValidationException("INVALID_SWEEP", "Sweep requires Loop2D profile object.", field);
                    if (p.Path == null || p.Path.Count == 0 || p.Path.Count > 256)
                        throw new ProtocolValidationException("INVALID_SWEEP", "Sweep requires non-empty path.", field);
                    break;
                case "blend":
                    if (p.BottomProfile == null || p.TopProfile == null)
                        throw new ProtocolValidationException("INVALID_BLEND", "Blend requires bottomProfile and topProfile.", field);
                    break;
            }
        }

        private static void EnsureAllowedKeys(JsonElement obj, HashSet<string> allowed, string context)
        {
            foreach (var prop in obj.EnumerateObject())
            {
                if (!allowed.Contains(prop.Name))
                {
                    throw new ProtocolValidationException(
                        "FORBIDDEN_FIELD",
                        $"Unexpected or forbidden field '{prop.Name}' in {context}.",
                        $"{context}.{prop.Name}");
                }
            }
        }

        private static string CheckNonEmptyString(string? value, string field, int maxLen = 256, bool disallowRevitChars = false)
        {
            if (value == null)
                throw new ProtocolValidationException("INVALID_TYPE", $"Field '{field}' must be a string.", field);
            var trimmed = value.Trim();
            if (trimmed.Length == 0)
                throw new ProtocolValidationException("EMPTY_STRING", $"Field '{field}' cannot be empty.", field);
            if (trimmed.Length > maxLen)
                throw new ProtocolValidationException("STRING_TOO_LONG", $"Field '{field}' exceeds max length {maxLen}.", field);
            if (ControlCharsRegex.IsMatch(trimmed))
                throw new ProtocolValidationException("INVALID_CHARS", $"Field '{field}' contains control characters.", field);
            if (disallowRevitChars && ForbiddenRevitCharsRegex.IsMatch(trimmed))
                throw new ProtocolValidationException("FORBIDDEN_REVIT_CHARS", $"Field '{field}' contains forbidden Revit characters.", field);
            return trimmed;
        }

        private static void ValidateRgb(List<int>? rgb, string field)
        {
            if (rgb == null || rgb.Count != 3 || rgb[0] < 0 || rgb[0] > 255 || rgb[1] < 0 || rgb[1] > 255 || rgb[2] < 0 || rgb[2] > 255)
            {
                throw new ProtocolValidationException("INVALID_RGB", $"Field '{field}' must be [R, G, B] in [0, 255].", field);
            }
        }

        private static void ValidateVec3(List<double>? vec, string field)
        {
            if (vec == null || vec.Count != 3)
            {
                throw new ProtocolValidationException("INVALID_VECTOR", $"Field '{field}' must be [x, y, z].", field);
            }
            EnsureFinite(vec[0], field);
            EnsureFinite(vec[1], field);
            EnsureFinite(vec[2], field);
        }

        private static void ValidateBounds(List<double>? bounds, string field)
        {
            if (bounds == null || bounds.Count != 6)
            {
                throw new ProtocolValidationException("INVALID_BOUNDS", $"Field '{field}' must have 6 finite numbers.", field);
            }
            for (int i = 0; i < 6; i++) EnsureFinite(bounds[i], field);
        }

        private static void EnsureFinite(double value, string field)
        {
            if (double.IsNaN(value) || double.IsInfinity(value))
            {
                throw new ProtocolValidationException("INVALID_NUMBER", $"Field '{field}' must be a finite number.", field);
            }
        }
    }
}
