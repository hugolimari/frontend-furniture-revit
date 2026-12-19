using System.Text.Json;
using KubicBim.Protocol;
using Xunit;

namespace KubicBim.Protocol.Tests
{
    public sealed class ProtocolValidatorTests
    {
        public static string BuildValidSendJson(string action = "generate_active_rfa")
        {
            var payload = new
            {
                protocolVersion = 1,
                requestId = "req_xunit_001",
                action,
                model = new
                {
                    templateId = "estanteria",
                    typeName = "Estanteria_160x40x200",
                    category = "OST_Furniture",
                    originMode = "corner",
                    frontSideLabel = "-Y",
                    primitives = new object[]
                    {
                        new
                        {
                            kind = "box",
                            id = "base_panel",
                            x1 = 0.0,
                            y1 = 0.0,
                            x2 = 1.6,
                            y2 = 0.4,
                            zIni = 0.0,
                            zFin = 0.025,
                            materialId = "estructura",
                            lod = new { coarse = true, medium = true, fine = true, plan = true },
                        },
                        new
                        {
                            kind = "box",
                            id = "notch_void",
                            x1 = 0.4,
                            y1 = 0.1,
                            x2 = 0.6,
                            y2 = 0.3,
                            zIni = 0.0,
                            zFin = 0.025,
                            isVoid = true,
                            cutTargetIds = new[] { "base_panel" },
                            materialId = "estructura",
                            lod = new { coarse = true, medium = true, fine = true, plan = true },
                        },
                    },
                    materials = new[]
                    {
                        new
                        {
                            id = "estructura",
                            revitName = "Melamina Roble",
                            paramName = "Mat_Estructura",
                            rgb = new[] { 196, 164, 124 },
                            shininess = 45,
                            smoothness = 55,
                        },
                    },
                    infoParams = new[] { new { revitName = "Info_Ancho_Total_X", meters = 1.6 } },
                    visibilityParams = new object[0],
                    derivedParams = new object[0],
                    identity = new
                    {
                        description = "Estantería paramétrica",
                        typeComments = "Generada con KubicBIM",
                    },
                    fullBounds = new[] { 0.0, 1.6, 0.0, 0.4, 0.0, 2.0 },
                    activeBounds = new[] { 0.0, 1.6, 0.0, 0.4, 0.0, 2.0 },
                },
            };
            return JsonSerializer.Serialize(payload);
        }

        [Fact]
        public void AcceptsValidModelIrWithVoids()
        {
            var req = ProtocolValidator.ValidateSendJson(BuildValidSendJson());
            Assert.Equal("estanteria", req.Model.TemplateId);
            Assert.Equal(2, req.Model.Primitives.Count);
            Assert.True(req.Model.Primitives[1].IsVoid);
        }

        [Fact]
        public void RejectsUnknownOrRceFields()
        {
            var json = @"{""protocolVersion"":1,""requestId"":""req_1"",""action"":""generate_active_rfa"",""python"":""__import__('os').system('calc')"",""model"":{}}";
            var ex = Assert.Throws<ProtocolValidationException>(() => ProtocolValidator.ValidateSendJson(json));
            Assert.Equal("FORBIDDEN_FIELD", ex.Code);
        }

        [Fact]
        public void ValidatesPairRequestAndRejectsBadCode()
        {
            var ok = ProtocolValidator.ValidatePairJson(@"{""protocolVersion"":1,""clientName"":""KubicBIM Web"",""pairingCode"":""482-910""}");
            Assert.Equal("482910", ok.PairingCode);

            var ex = Assert.Throws<ProtocolValidationException>(() =>
                ProtocolValidator.ValidatePairJson(@"{""pairingCode"":""abc""}"));
            Assert.Equal("INVALID_PAIRING_CODE", ex.Code);
        }
    }
}
