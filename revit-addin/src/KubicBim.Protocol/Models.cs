using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;

namespace KubicBim.Protocol
{
    public static class BridgeConstants
    {
        public const int ProtocolVersion = 1;
        public const string BridgeVersion = "1.1.0";
        public const string ServiceId = "mueblegen-revit-bridge";
        public const string DefaultHost = "127.0.0.1";
        public const int DefaultPort = 48621;
        public const int MinPort = 1024;
        public const int MaxPort = 65535;
        public const int MaxPayloadBytes = 2 * 1024 * 1024;
        public const int MaxPairPayloadBytes = 4096;
        public const double MinCurveMeters = 0.003;
        public const string TokenHeader = "X-MuebleGen-Token";
        public const string ProtocolHeader = "X-MuebleGen-Protocol";
        public static readonly int[] ScanPorts = { 48621, 48622, 48623, 48624, 48625 };
        public static readonly string[] ValidActions = { "generate_active_rfa", "create_and_load_rvt" };
    }

    public sealed class ProtocolValidationException : Exception
    {
        public string Code { get; }
        public string Field { get; }

        public ProtocolValidationException(string code, string message, string field = "payload")
            : base(message)
        {
            Code = code;
            Field = field;
        }
    }

    public sealed class BridgeSendRequest
    {
        [JsonPropertyName("protocolVersion")]
        public int ProtocolVersion { get; set; }

        [JsonPropertyName("requestId")]
        public string RequestId { get; set; } = string.Empty;

        [JsonPropertyName("action")]
        public string Action { get; set; } = string.Empty;

        [JsonPropertyName("model")]
        public ModelIrDto Model { get; set; } = new ModelIrDto();

        [JsonPropertyName("options")]
        public BridgeSendOptionsDto? Options { get; set; }
    }

    public sealed class BridgeSendOptionsDto
    {
        [JsonPropertyName("rftPath")]
        public string? RftPath { get; set; }

        [JsonPropertyName("saveDirectory")]
        public string? SaveDirectory { get; set; }

        [JsonPropertyName("familyFileName")]
        public string? FamilyFileName { get; set; }

        [JsonPropertyName("overwriteExisting")]
        public bool? OverwriteExisting { get; set; }

        [JsonPropertyName("overwriteParameterValues")]
        public bool? OverwriteParameterValues { get; set; }

        [JsonPropertyName("replaceExistingForms")]
        public bool? ReplaceExistingForms { get; set; }
    }

    public sealed class ModelIrDto
    {
        [JsonPropertyName("templateId")]
        public string TemplateId { get; set; } = string.Empty;

        [JsonPropertyName("typeName")]
        public string TypeName { get; set; } = string.Empty;

        [JsonPropertyName("category")]
        public string Category { get; set; } = "OST_Furniture";

        [JsonPropertyName("originMode")]
        public string? OriginMode { get; set; }

        [JsonPropertyName("frontSideLabel")]
        public string? FrontSideLabel { get; set; }

        [JsonPropertyName("primitives")]
        public List<PrimitiveDto> Primitives { get; set; } = new List<PrimitiveDto>();

        [JsonPropertyName("symbolicLines")]
        public List<SymbolicLineDto>? SymbolicLines { get; set; }

        [JsonPropertyName("connectors")]
        public List<MepConnectorDto>? Connectors { get; set; }

        [JsonPropertyName("materials")]
        public List<MaterialSpecDto> Materials { get; set; } = new List<MaterialSpecDto>();

        [JsonPropertyName("infoParams")]
        public List<InfoParamDto> InfoParams { get; set; } = new List<InfoParamDto>();

        [JsonPropertyName("visibilityParams")]
        public List<VisibilityParamDto> VisibilityParams { get; set; } = new List<VisibilityParamDto>();

        [JsonPropertyName("derivedParams")]
        public List<DerivedParamDto> DerivedParams { get; set; } = new List<DerivedParamDto>();

        [JsonPropertyName("identity")]
        public IdentityDto Identity { get; set; } = new IdentityDto();

        [JsonPropertyName("typeVariants")]
        public List<TypeVariantDto>? TypeVariants { get; set; }

        [JsonPropertyName("sharedParameters")]
        public SharedParametersDto? SharedParameters { get; set; }

        [JsonPropertyName("fullBounds")]
        public List<double> FullBounds { get; set; } = new List<double>();

        [JsonPropertyName("activeBounds")]
        public List<double> ActiveBounds { get; set; } = new List<double>();
    }

    public sealed class LodVisibilityDto
    {
        [JsonPropertyName("coarse")]
        public bool Coarse { get; set; } = true;

        [JsonPropertyName("medium")]
        public bool Medium { get; set; } = true;

        [JsonPropertyName("fine")]
        public bool Fine { get; set; } = true;

        [JsonPropertyName("plan")]
        public bool Plan { get; set; } = true;
    }

    public sealed class Loop2DDto
    {
        [JsonPropertyName("type")]
        public string Type { get; set; } = string.Empty;

        [JsonPropertyName("points")]
        public List<List<double>>? Points { get; set; }

        [JsonPropertyName("cx")]
        public double? Cx { get; set; }

        [JsonPropertyName("cy")]
        public double? Cy { get; set; }

        [JsonPropertyName("radius")]
        public double? Radius { get; set; }

        [JsonPropertyName("rMinor")]
        public double? RMinor { get; set; }

        [JsonPropertyName("halfStraight")]
        public double? HalfStraight { get; set; }

        [JsonPropertyName("orientation")]
        public string? Orientation { get; set; }
    }

    public sealed class InnerStadiumDto
    {
        [JsonPropertyName("rMinor")]
        public double RMinor { get; set; }

        [JsonPropertyName("halfStraight")]
        public double HalfStraight { get; set; }
    }

    public sealed class SweepPathSegmentDto
    {
        [JsonPropertyName("kind")]
        public string Kind { get; set; } = "line";

        [JsonPropertyName("start")]
        public List<double> Start { get; set; } = new List<double>();

        [JsonPropertyName("end")]
        public List<double> End { get; set; } = new List<double>();

        [JsonPropertyName("mid")]
        public List<double>? Mid { get; set; }
    }

    public sealed class PrimitiveDto
    {
        [JsonPropertyName("kind")]
        public string Kind { get; set; } = string.Empty;

        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("materialId")]
        public string MaterialId { get; set; } = string.Empty;

        [JsonPropertyName("lod")]
        public LodVisibilityDto Lod { get; set; } = new LodVisibilityDto();

        [JsonPropertyName("visibilityParamId")]
        public string? VisibilityParamId { get; set; }

        [JsonPropertyName("partRole")]
        public string? PartRole { get; set; }

        [JsonPropertyName("subcategory")]
        public string? Subcategory { get; set; }

        [JsonPropertyName("rotation")]
        public List<double>? Rotation { get; set; }

        [JsonPropertyName("pivot")]
        public List<double>? Pivot { get; set; }

        [JsonPropertyName("isVoid")]
        public bool IsVoid { get; set; }

        [JsonPropertyName("cutTargetIds")]
        public List<string>? CutTargetIds { get; set; }

        // Box
        [JsonPropertyName("x1")]
        public double? X1 { get; set; }

        [JsonPropertyName("y1")]
        public double? Y1 { get; set; }

        [JsonPropertyName("x2")]
        public double? X2 { get; set; }

        [JsonPropertyName("y2")]
        public double? Y2 { get; set; }

        // Shared Z bounds
        [JsonPropertyName("zIni")]
        public double? ZIni { get; set; }

        [JsonPropertyName("zFin")]
        public double? ZFin { get; set; }

        // Cylinder / Stadium / ArcBand
        [JsonPropertyName("cx")]
        public double? Cx { get; set; }

        [JsonPropertyName("cy")]
        public double? Cy { get; set; }

        [JsonPropertyName("cz")]
        public double? Cz { get; set; }

        [JsonPropertyName("radius")]
        public double? Radius { get; set; }

        [JsonPropertyName("axis")]
        public string? Axis { get; set; }

        [JsonPropertyName("xIni")]
        public double? XIni { get; set; }

        [JsonPropertyName("xFin")]
        public double? XFin { get; set; }

        [JsonPropertyName("yIni")]
        public double? YIni { get; set; }

        [JsonPropertyName("yFin")]
        public double? YFin { get; set; }

        // Polygon
        [JsonPropertyName("outer")]
        public List<List<double>>? Outer { get; set; }

        [JsonPropertyName("holes")]
        public List<Loop2DDto>? Holes { get; set; }

        // Stadium
        [JsonPropertyName("rMinor")]
        public double? RMinor { get; set; }

        [JsonPropertyName("halfStraight")]
        public double? HalfStraight { get; set; }

        [JsonPropertyName("orientation")]
        public string? Orientation { get; set; }

        [JsonPropertyName("innerHole")]
        public InnerStadiumDto? InnerHole { get; set; }

        // ArcBand
        [JsonPropertyName("rInt")]
        public double? RInt { get; set; }

        [JsonPropertyName("rExt")]
        public double? RExt { get; set; }

        [JsonPropertyName("angIni")]
        public double? AngIni { get; set; }

        [JsonPropertyName("angFin")]
        public double? AngFin { get; set; }

        // Revolve / Sweep (profile is JsonElement because Revolve uses Vec2[] while Sweep uses Loop2D)
        [JsonPropertyName("profile")]
        public JsonElement? Profile { get; set; }

        [JsonPropertyName("axisOrigin")]
        public List<double>? AxisOrigin { get; set; }

        [JsonPropertyName("axisDirection")]
        public List<double>? AxisDirection { get; set; }

        [JsonPropertyName("angle")]
        public double? Angle { get; set; }

        [JsonPropertyName("startAngle")]
        public double? StartAngle { get; set; }

        // Sweep
        [JsonPropertyName("path")]
        public List<SweepPathSegmentDto>? Path { get; set; }

        [JsonPropertyName("profilePlaneLocation")]
        public string? ProfilePlaneLocation { get; set; }

        // Blend
        [JsonPropertyName("bottomProfile")]
        public Loop2DDto? BottomProfile { get; set; }

        [JsonPropertyName("topProfile")]
        public Loop2DDto? TopProfile { get; set; }

        [JsonPropertyName("topOffset")]
        public List<double>? TopOffset { get; set; }
    }

    public sealed class SymbolicLineDto
    {
        [JsonPropertyName("kind")]
        public string Kind { get; set; } = string.Empty;

        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("x1")]
        public double? X1 { get; set; }

        [JsonPropertyName("y1")]
        public double? Y1 { get; set; }

        [JsonPropertyName("x2")]
        public double? X2 { get; set; }

        [JsonPropertyName("y2")]
        public double? Y2 { get; set; }

        [JsonPropertyName("cx")]
        public double? Cx { get; set; }

        [JsonPropertyName("cy")]
        public double? Cy { get; set; }

        [JsonPropertyName("radius")]
        public double? Radius { get; set; }

        [JsonPropertyName("angIni")]
        public double? AngIni { get; set; }

        [JsonPropertyName("angFin")]
        public double? AngFin { get; set; }

        [JsonPropertyName("z")]
        public double? Z { get; set; }

        [JsonPropertyName("subcategory")]
        public string? Subcategory { get; set; }

        [JsonPropertyName("visibilityParamId")]
        public string? VisibilityParamId { get; set; }

        [JsonPropertyName("lod")]
        public LodVisibilityDto? Lod { get; set; }
    }

    public sealed class MepConnectorDto
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("kind")]
        public string Kind { get; set; } = string.Empty;

        [JsonPropertyName("label")]
        public string? Label { get; set; }

        [JsonPropertyName("position")]
        public List<double> Position { get; set; } = new List<double>();

        [JsonPropertyName("normal")]
        public List<double> Normal { get; set; } = new List<double>();

        [JsonPropertyName("diameterMeters")]
        public double? DiameterMeters { get; set; }

        [JsonPropertyName("voltage")]
        public double? Voltage { get; set; }

        [JsonPropertyName("apparentLoadVA")]
        public double? ApparentLoadVA { get; set; }

        [JsonPropertyName("visibilityParamId")]
        public string? VisibilityParamId { get; set; }
    }

    public sealed class MaterialSpecDto
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("revitName")]
        public string RevitName { get; set; } = string.Empty;

        [JsonPropertyName("paramName")]
        public string? ParamName { get; set; }

        [JsonPropertyName("rgb")]
        public List<int> Rgb { get; set; } = new List<int>();

        [JsonPropertyName("shininess")]
        public int Shininess { get; set; } = 60;

        [JsonPropertyName("smoothness")]
        public int Smoothness { get; set; } = 50;
    }

    public sealed class InfoParamDto
    {
        [JsonPropertyName("revitName")]
        public string RevitName { get; set; } = string.Empty;

        [JsonPropertyName("meters")]
        public double Meters { get; set; }
    }

    public sealed class VisibilityParamDto
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("revitName")]
        public string RevitName { get; set; } = string.Empty;

        [JsonPropertyName("defaultValue")]
        public bool DefaultValue { get; set; }
    }

    public sealed class DerivedParamDto
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("revitName")]
        public string RevitName { get; set; } = string.Empty;

        [JsonPropertyName("op")]
        public string Op { get; set; } = "not";

        [JsonPropertyName("sourceRevitName")]
        public string SourceRevitName { get; set; } = string.Empty;

        [JsonPropertyName("sourceRevitNames")]
        public List<string>? SourceRevitNames { get; set; }

        [JsonPropertyName("resolvedValue")]
        public bool ResolvedValue { get; set; }
    }

    public sealed class IdentityDto
    {
        [JsonPropertyName("description")]
        public string? Description { get; set; }

        [JsonPropertyName("typeComments")]
        public string? TypeComments { get; set; }

        [JsonPropertyName("manufacturer")]
        public string? Manufacturer { get; set; }

        [JsonPropertyName("modelCode")]
        public string? ModelCode { get; set; }

        [JsonPropertyName("keynote")]
        public string? Keynote { get; set; }

        [JsonPropertyName("classificationCode")]
        public string? ClassificationCode { get; set; }

        [JsonPropertyName("unitCost")]
        public double? UnitCost { get; set; }

        [JsonPropertyName("url")]
        public string? Url { get; set; }
    }

    public sealed class TypeVariantMaterialOverrideDto
    {
        [JsonPropertyName("revitName")]
        public string? RevitName { get; set; }

        [JsonPropertyName("rgb")]
        public List<int> Rgb { get; set; } = new List<int>();

        [JsonPropertyName("shininess")]
        public int? Shininess { get; set; }

        [JsonPropertyName("smoothness")]
        public int? Smoothness { get; set; }
    }

    public sealed class TypeVariantDto
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("typeName")]
        public string TypeName { get; set; } = string.Empty;

        [JsonPropertyName("visibilityOverrides")]
        public Dictionary<string, bool>? VisibilityOverrides { get; set; }

        [JsonPropertyName("materialOverrides")]
        public Dictionary<string, TypeVariantMaterialOverrideDto>? MaterialOverrides { get; set; }

        [JsonPropertyName("identity")]
        public IdentityDto? Identity { get; set; }
    }

    public sealed class SharedParametersDto
    {
        [JsonPropertyName("filePath")]
        public string? FilePath { get; set; }

        [JsonPropertyName("bindInfoParams")]
        public bool? BindInfoParams { get; set; }
    }

    public sealed class RevitStatusSnapshot
    {
        public string RevitVersion { get; set; } = string.Empty;
        public string ActiveDocumentType { get; set; } = "none";
        public string ActiveDocumentTitle { get; set; } = string.Empty;
        public string FamilyTemplatePath { get; set; } = string.Empty;
        public string DetectedRftPath { get; set; } = string.Empty;
    }

    public sealed class BridgeExecutionSummary
    {
        [JsonPropertyName("solids")]
        public int Solids { get; set; }

        [JsonPropertyName("materialParams")]
        public int MaterialParams { get; set; }

        [JsonPropertyName("referencePlanes")]
        public int ReferencePlanes { get; set; }

        [JsonPropertyName("symbolicLines")]
        public int SymbolicLines { get; set; }

        [JsonPropertyName("mepConnectors")]
        public int MepConnectors { get; set; }

        [JsonPropertyName("familyTypes")]
        public int FamilyTypes { get; set; }

        [JsonPropertyName("sharedParams")]
        public int SharedParams { get; set; }

        [JsonPropertyName("savedRfaPath")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? SavedRfaPath { get; set; }

        [JsonPropertyName("loadedIntoProject")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? LoadedIntoProject { get; set; }

        [JsonPropertyName("familyName")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? FamilyName { get; set; }
    }

    public sealed class BridgeExecutionResult
    {
        public bool Ok { get; set; }
        public string Message { get; set; } = string.Empty;
        public string? Code { get; set; }
        public BridgeExecutionSummary? Summary { get; set; }
    }

    public sealed class PairRequestDto
    {
        public int ProtocolVersion { get; set; } = BridgeConstants.ProtocolVersion;
        public string ClientName { get; set; } = "KubicBIM Web";
        public string? PairingCode { get; set; }
    }

    public interface IBridgeExecutor
    {
        bool SupportsPairing { get; }
        Task<RevitStatusSnapshot> GetRevitStatusAsync(CancellationToken cancellationToken);
        Task<bool> RequestPairingApprovalAsync(string origin, string clientName, string pairingCode, CancellationToken cancellationToken);
        Task<BridgeExecutionResult> ExecuteRequestAsync(BridgeSendRequest validatedRequest, CancellationToken cancellationToken);
    }
}
