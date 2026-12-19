using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using Autodesk.Revit.ApplicationServices;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Electrical;
using Autodesk.Revit.DB.Plumbing;
using KubicBim.Protocol;

namespace KubicBim.RevitKernel
{
    /// <summary>
    /// Static embedded Revit 2024-2027 B-Rep &amp; BIM family kernel (UI-agnostic: usable both
    /// from the desktop Revit Add-in and future headless cloud workers).
    /// Zero-RCE by construction: executes only schema-validated <see cref="ModelIrDto"/> data.
    /// </summary>
    public static class FamilyKernelExecutor
    {
        private const double MetersToFeet = 1.0 / 0.3048;
        private const int StrongReferenceValue = 13;

        private static readonly string[] EnvelopeRefPlaneNames =
        {
            "MG_Ref_Izquierda",
            "MG_Ref_Derecha",
            "MG_Ref_Frente",
            "MG_Ref_Fondo",
            "MG_Ref_Superior",
        };

        private static double MFt(double meters) => meters * MetersToFeet;

        private static XYZ XyzFromM(IList<double> v) => new XYZ(MFt(v[0]), MFt(v[1]), MFt(v[2]));

        public static BridgeExecutionResult ExecuteAction(
            Application app,
            Document? activeDoc,
            BridgeSendRequest request,
            BridgeConfig bridgeConfig)
        {
            if (activeDoc == null)
            {
                throw new InvalidOperationException("No hay ningún documento activo abierto en Autodesk Revit 2024-2027.");
            }

            var model = request.Model;
            var options = request.Options ?? new BridgeSendOptionsDto();

            if (request.Action == "generate_active_rfa")
            {
                if (!activeDoc.IsFamilyDocument)
                {
                    throw new InvalidOperationException(
                        "El documento activo es un proyecto (.rvt). Abre una familia (.rfa/.rft) o usa 'Crear desde .rft y cargar en .rvt'.");
                }

                var summary = GenerateFamilyInDocument(
                    activeDoc,
                    model,
                    replaceExistingForms: options.ReplaceExistingForms == true);
                summary.FamilyName = activeDoc.Title;

                return new BridgeExecutionResult
                {
                    Ok = true,
                    Message = $"Familia generada en el documento .rfa activo ({summary.Solids} sólidos).",
                    Summary = summary,
                };
            }

            if (request.Action == "create_and_load_rvt")
            {
                if (activeDoc.IsFamilyDocument)
                {
                    throw new InvalidOperationException(
                        "El documento activo es una familia (.rfa). Abre un proyecto (.rvt) para cargar la familia.");
                }

                string famTplPath = string.Empty;
                try { famTplPath = app.FamilyTemplatePath ?? string.Empty; } catch { }

                var rftPath = RftDiscovery.ResolveRftTemplatePath(
                    model.Category,
                    options,
                    bridgeConfig,
                    revitFamilyTemplatePath: famTplPath,
                    revitVersion: app.VersionNumber);

                var (rfaPath, familyName) = RftDiscovery.ResolveRfaSavePath(model, options, bridgeConfig);

                Document famDoc = app.NewFamilyDocument(rftPath)
                    ?? throw new InvalidOperationException($"Revit no pudo crear la familia desde la plantilla: {rftPath}");

                BridgeExecutionSummary summary;
                try
                {
                    summary = GenerateFamilyInDocument(famDoc, model, replaceExistingForms: false);
                    var saveOpts = new SaveAsOptions { OverwriteExistingFile = true };
                    famDoc.SaveAs(rfaPath, saveOpts);
                }
                finally
                {
                    try { famDoc.Close(false); } catch { }
                }

                var loadOpts = new KubicFamilyLoadOptions(
                    overwriteExisting: options.OverwriteExisting ?? true,
                    overwriteParameters: options.OverwriteParameterValues ?? true);

                bool loaded;
                using (var tLoad = new Transaction(activeDoc, $"KubicBIM Bridge: Cargar {familyName}"))
                {
                    tLoad.Start();
                    try
                    {
                        loaded = activeDoc.LoadFamily(rfaPath, loadOpts, out _);
                        tLoad.Commit();
                    }
                    catch (Exception ex)
                    {
                        tLoad.RollBack();
                        throw new InvalidOperationException($"Error al cargar la familia en el proyecto .rvt: {ex.Message}", ex);
                    }
                }

                summary.SavedRfaPath = rfaPath;
                summary.LoadedIntoProject = loaded;
                summary.FamilyName = familyName;

                return new BridgeExecutionResult
                {
                    Ok = true,
                    Message = $"Familia '{familyName}' creada y cargada en el proyecto .rvt.",
                    Summary = summary,
                };
            }

            throw new InvalidOperationException($"Acción no soportada: {request.Action}");
        }

        public static BridgeExecutionSummary GenerateFamilyInDocument(
            Document doc,
            ModelIrDto model,
            bool replaceExistingForms = false)
        {
            if (!doc.IsFamilyDocument)
            {
                throw new InvalidOperationException("El documento destino debe ser una Familia (.rfa / .rft).");
            }

            string currentId = "<init>";
            using (var tx = new Transaction(doc, $"KubicBIM Bridge: {model.TypeName}"))
            {
                tx.Start();
                try
                {
                    if (replaceExistingForms)
                    {
                        var existingForms = new FilteredElementCollector(doc)
                            .OfClass(typeof(GenericForm))
                            .ToElementIds();
                        foreach (var eid in existingForms)
                        {
                            try { doc.Delete(eid); } catch { }
                        }
                    }

                    // Category
                    if (Enum.TryParse(model.Category, out BuiltInCategory bic))
                    {
                        var cat = Category.GetCategory(doc, bic);
                        if (cat != null && doc.OwnerFamily.IsAppropriateCategoryId(cat.Id))
                        {
                            doc.OwnerFamily.FamilyCategory = cat;
                        }
                    }

                    // Materials
                    var matMap = new Dictionary<string, ElementId>(StringComparer.Ordinal);
                    var baseMatSpecs = new Dictionary<string, MaterialSpecDto>(StringComparer.Ordinal);
                    foreach (var mspec in model.Materials)
                    {
                        matMap[mspec.Id] = GetOrCreateMaterial(doc, mspec);
                        baseMatSpecs[mspec.Id] = mspec;
                    }

                    // Shared Parameters
                    var sharedDefs = new Dictionary<string, ExternalDefinition>(StringComparer.Ordinal);
                    if (model.SharedParameters != null &&
                        !string.IsNullOrWhiteSpace(model.SharedParameters.FilePath) &&
                        (model.SharedParameters.BindInfoParams ?? true))
                    {
                        sharedDefs = LoadSharedParamDefinitions(doc, model.SharedParameters.FilePath!);
                    }

                    // Family Type
                    var fm = doc.FamilyManager;
                    var desiredType = string.IsNullOrWhiteSpace(model.TypeName) ? "Default" : model.TypeName.Trim();
                    EnsureActiveFamilyType(fm, desiredType);

                    // Material family parameters
                    var famMatParams = new Dictionary<string, FamilyParameter>(StringComparer.Ordinal);
                    foreach (var mspec in model.Materials)
                    {
                        var pname = string.IsNullOrWhiteSpace(mspec.ParamName) ? $"Mat_{mspec.Id}" : mspec.ParamName!;
                        var fp = EnsureFamilyParameter(fm, pname, GroupTypeId.Materials, SpecTypeId.Reference.Material, isInstance: false);
                        fm.Set(fp, matMap[mspec.Id]);
                        famMatParams[mspec.Id] = fp;
                    }

                    // Info length parameters
                    int sharedBoundCount = 0;
                    foreach (var ip in model.InfoParams ?? new List<InfoParamDto>())
                    {
                        var (fp, usedSp) = EnsureSharedOrFamilyParameter(
                            fm, ip.RevitName, GroupTypeId.IdentityData, SpecTypeId.Length, isInstance: false, sharedDefs);
                        if (usedSp) sharedBoundCount++;
                        fm.SetFormula(fp, $"{(int)Math.Round(ip.Meters * 1000.0)} mm");
                    }

                    // Visibility & Derived parameters
                    var famVisParams = new Dictionary<string, FamilyParameter>(StringComparer.Ordinal);
                    foreach (var vp in model.VisibilityParams ?? new List<VisibilityParamDto>())
                    {
                        var fp = EnsureFamilyParameter(fm, vp.RevitName, GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, isInstance: true);
                        fm.Set(fp, vp.DefaultValue ? 1 : 0);
                        famVisParams[vp.Id] = fp;
                    }
                    foreach (var dp in model.DerivedParams ?? new List<DerivedParamDto>())
                    {
                        var fp = EnsureFamilyParameter(fm, dp.RevitName, GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, isInstance: true);
                        string formula = (dp.Op == "and" && dp.SourceRevitNames != null && dp.SourceRevitNames.Count > 0)
                            ? $"and({string.Join(", ", dp.SourceRevitNames)})"
                            : $"not({dp.SourceRevitName})";
                        fm.SetFormula(fp, formula);
                        famVisParams[dp.Id] = fp;
                    }

                    // Classification shared/family parameter if needed
                    bool hasClassification = !string.IsNullOrWhiteSpace(model.Identity?.ClassificationCode) ||
                        (model.TypeVariants?.Any(tv => !string.IsNullOrWhiteSpace(tv.Identity?.ClassificationCode)) ?? false);
                    FamilyParameter? clsParam = null;
                    if (hasClassification)
                    {
                        var (fp, usedSp) = EnsureSharedOrFamilyParameter(
                            fm, "MuebleGen_ClassificationCode", GroupTypeId.IdentityData, SpecTypeId.String.Text, isInstance: false, sharedDefs);
                        clsParam = fp;
                        if (usedSp) sharedBoundCount++;
                    }

                    // Build 3D Geometry (all 8 primitives + rotations + boolean voids)
                    var spCache = new Dictionary<string, SketchPlane>(StringComparer.Ordinal);
                    var subcatCache = new Dictionary<string, Category>(StringComparer.OrdinalIgnoreCase);
                    var createdForms = new Dictionary<string, GenericForm>(StringComparer.Ordinal);
                    var voidPrims = new List<PrimitiveDto>();
                    int solidCount = 0;

                    foreach (var prim in model.Primitives)
                    {
                        currentId = prim.Id;
                        bool isSolid = !prim.IsVoid;
                        GenericForm form = CreatePrimitiveForm(doc, spCache, prim, isSolid);
                        ApplyLocalRotation(doc, form, prim);
                        createdForms[prim.Id] = form;

                        if (prim.IsVoid)
                        {
                            voidPrims.Add(prim);
                            continue;
                        }

                        solidCount++;
                        var pMat = form.get_Parameter(BuiltInParameter.MATERIAL_ID_PARAM);
                        if (pMat != null)
                        {
                            if (famMatParams.TryGetValue(prim.MaterialId, out var matFp))
                            {
                                fm.AssociateElementParameterToFamilyParameter(pMat, matFp);
                            }
                            else if (matMap.TryGetValue(prim.MaterialId, out var matId))
                            {
                                pMat.Set(matId);
                            }
                        }

                        if (!string.IsNullOrWhiteSpace(prim.Subcategory))
                        {
                            var subcat = GetOrCreateSubcategory(doc, subcatCache, prim.Subcategory!);
                            if (subcat != null) form.Subcategory = subcat;
                        }

                        ConfigureModelLod(form, prim.Lod);

                        if (!string.IsNullOrWhiteSpace(prim.VisibilityParamId) &&
                            famVisParams.TryGetValue(prim.VisibilityParamId!, out var visFp))
                        {
                            var pVis = form.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM);
                            if (pVis != null) fm.AssociateElementParameterToFamilyParameter(pVis, visFp);
                        }
                    }

                    if (voidPrims.Count > 0)
                    {
                        doc.Regenerate();
                        foreach (var vprim in voidPrims)
                        {
                            currentId = vprim.Id;
                            if (!createdForms.TryGetValue(vprim.Id, out var voidElem)) continue;
                            foreach (var tid in vprim.CutTargetIds ?? new List<string>())
                            {
                                if (createdForms.TryGetValue(tid, out var solidElem))
                                {
                                    ApplyVoidCut(doc, solidElem, voidElem);
                                }
                            }
                        }
                    }

                    // Symbolic 2D lines
                    var symLines = model.SymbolicLines ?? new List<SymbolicLineDto>();
                    foreach (var sym in symLines)
                    {
                        currentId = sym.Id;
                        var (sp, zFt) = GetOrCreateSketchPlane(doc, spCache, sym.Z ?? 0.0, "Z");
                        var symCurve = doc.FamilyCreate.NewSymbolicCurve(BuildSymbolicCurve(sym, zFt), sp);
                        if (!string.IsNullOrWhiteSpace(sym.Subcategory))
                        {
                            var subcat = GetOrCreateSubcategory(doc, subcatCache, sym.Subcategory!);
                            var gs = subcat?.GetGraphicsStyle(GraphicsStyleType.Projection);
                            if (gs != null) symCurve.LineStyle = gs;
                        }
                        ConfigureSymbolicLod(symCurve, sym.Lod);
                        if (!string.IsNullOrWhiteSpace(sym.VisibilityParamId) &&
                            famVisParams.TryGetValue(sym.VisibilityParamId!, out var visFp))
                        {
                            var pVis = symCurve.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM);
                            if (pVis != null) fm.AssociateElementParameterToFamilyParameter(pVis, visFp);
                        }
                    }

                    // Envelope strong reference planes
                    currentId = "<reference_planes>";
                    int refPlanesCount = SyncEnvelopeReferencePlanes(doc, model);

                    // MEP connectors
                    currentId = "<mep_connectors>";
                    int mepCount = CreateMepConnectors(doc, subcatCache, model.Connectors ?? new List<MepConnectorDto>());

                    // Identity & Multi-type variants
                    currentId = "<identity>";
                    ApplyTypeIdentity(doc, fm, model.Identity, clsParam);

                    currentId = "<type_variants>";
                    int variantsCount = 0;
                    var primaryType = fm.CurrentType;
                    foreach (var tv in model.TypeVariants ?? new List<TypeVariantDto>())
                    {
                        EnsureOrCreateType(fm, tv.TypeName);
                        if (tv.VisibilityOverrides != null)
                        {
                            foreach (var kv in tv.VisibilityOverrides)
                            {
                                if (famVisParams.TryGetValue(kv.Key, out var fp))
                                {
                                    fm.Set(fp, kv.Value ? 1 : 0);
                                }
                            }
                        }
                        if (tv.MaterialOverrides != null)
                        {
                            foreach (var kv in tv.MaterialOverrides)
                            {
                                if (famMatParams.TryGetValue(kv.Key, out var fp) && baseMatSpecs.TryGetValue(kv.Key, out var baseSpec))
                                {
                                    var ovSpec = new MaterialSpecDto
                                    {
                                        Id = kv.Key,
                                        RevitName = string.IsNullOrWhiteSpace(kv.Value.RevitName)
                                            ? $"{baseSpec.RevitName} - {tv.TypeName}"
                                            : kv.Value.RevitName!,
                                        Rgb = kv.Value.Rgb,
                                        Shininess = kv.Value.Shininess ?? baseSpec.Shininess,
                                        Smoothness = kv.Value.Smoothness ?? baseSpec.Smoothness,
                                    };
                                    fm.Set(fp, GetOrCreateMaterial(doc, ovSpec));
                                }
                            }
                        }
                        var mergedIdentity = MergeIdentity(model.Identity, tv.Identity);
                        ApplyTypeIdentity(doc, fm, mergedIdentity, clsParam);
                        variantsCount++;
                    }
                    if (primaryType != null) fm.CurrentType = primaryType;

                    tx.Commit();

                    return new BridgeExecutionSummary
                    {
                        Solids = solidCount,
                        MaterialParams = famMatParams.Count,
                        ReferencePlanes = refPlanesCount,
                        SymbolicLines = symLines.Count,
                        MepConnectors = mepCount,
                        FamilyTypes = 1 + variantsCount,
                        SharedParams = sharedBoundCount,
                    };
                }
                catch (Exception ex)
                {
                    tx.RollBack();
                    throw new InvalidOperationException($"Fallo en '{currentId}': {ex.Message}", ex);
                }
            }
        }

        private static GenericForm CreatePrimitiveForm(
            Document doc,
            Dictionary<string, SketchPlane> spCache,
            PrimitiveDto prim,
            bool isSolid)
        {
            switch (prim.Kind)
            {
                case "revolve":
                    return BuildRevolution(doc, prim, isSolid);
                case "sweep":
                    return BuildSweep(doc, prim, isSolid);
                case "blend":
                    return BuildBlend(doc, spCache, prim, isSolid);
                default:
                {
                    string axis = prim.Kind == "cylinder" ? (prim.Axis ?? "Z") : "Z";
                    double iniM, finM;
                    if (axis == "X")
                    {
                        iniM = prim.XIni ?? ((prim.Cx ?? 0.0) - 0.1);
                        finM = prim.XFin ?? ((prim.Cx ?? 0.0) + 0.1);
                    }
                    else if (axis == "Y")
                    {
                        iniM = prim.YIni ?? ((prim.Cy ?? 0.0) - 0.1);
                        finM = prim.YFin ?? ((prim.Cy ?? 0.0) + 0.1);
                    }
                    else
                    {
                        iniM = prim.ZIni ?? 0.0;
                        finM = prim.ZFin ?? 0.02;
                    }

                    var (sp, iniFt) = GetOrCreateSketchPlane(doc, spCache, iniM, axis);
                    var profile = BuildExtrusionProfile(prim, iniFt);
                    return doc.FamilyCreate.NewExtrusion(isSolid, profile, sp, MFt(finM) - iniFt);
                }
            }
        }

        private static (SketchPlane Plane, double OffsetFt) GetOrCreateSketchPlane(
            Document doc,
            Dictionary<string, SketchPlane> cache,
            double offsetMeters,
            string axis)
        {
            double offsetFt = MFt(offsetMeters);
            string key = $"{axis}:{Math.Round(offsetFt, 6)}";
            if (cache.TryGetValue(key, out var existing))
            {
                return (existing, offsetFt);
            }
            Plane plane = axis == "X"
                ? Plane.CreateByNormalAndOrigin(XYZ.BasisX, new XYZ(offsetFt, 0, 0))
                : (axis == "Y"
                    ? Plane.CreateByNormalAndOrigin(XYZ.BasisY, new XYZ(0, offsetFt, 0))
                    : Plane.CreateByNormalAndOrigin(XYZ.BasisZ, new XYZ(0, 0, offsetFt)));
            var sp = SketchPlane.Create(doc, plane);
            cache[key] = sp;
            return (sp, offsetFt);
        }

        private static CurveArray LoopPoints(IList<List<double>> pts2d, double zFt, double ox = 0, double oy = 0)
        {
            var ca = new CurveArray();
            var pts = pts2d.Select(pt => new XYZ(MFt(pt[0] + ox), MFt(pt[1] + oy), zFt)).ToList();
            for (int i = 0; i < pts.Count; i++)
            {
                ca.Append(Line.CreateBound(pts[i], pts[(i + 1) % pts.Count]));
            }
            return ca;
        }

        private static CurveArray LoopCircle(double cx, double cy, double radius, double zFt)
        {
            var c = new XYZ(MFt(cx), MFt(cy), zFt);
            double r = MFt(radius);
            var ca = new CurveArray();
            var arc1 = Arc.Create(c, r, 0.0, Math.PI, XYZ.BasisX, XYZ.BasisY);
            var arc2 = Arc.Create(arc1.GetEndPoint(1), arc1.GetEndPoint(0), new XYZ(c.X, c.Y - r, zFt));
            ca.Append(arc1);
            ca.Append(arc2);
            return ca;
        }

        private static CurveArray LoopCircleAxis(PrimitiveDto p, double originFt)
        {
            string axis = p.Axis ?? "Z";
            double r = MFt(p.Radius ?? 0.01);
            if (axis == "Z") return LoopCircle(p.Cx ?? 0, p.Cy ?? 0, p.Radius ?? 0.01, originFt);

            double cz = p.Cz ?? (((p.ZIni ?? 0) + (p.ZFin ?? 0)) * 0.5);
            var ca = new CurveArray();
            Arc arc1;
            XYZ pMid;
            if (axis == "X")
            {
                var c = new XYZ(originFt, MFt(p.Cy ?? 0), MFt(cz));
                arc1 = Arc.Create(c, r, 0.0, Math.PI, XYZ.BasisY, XYZ.BasisZ);
                pMid = new XYZ(originFt, c.Y, c.Z - r);
            }
            else
            {
                var c = new XYZ(MFt(p.Cx ?? 0), originFt, MFt(cz));
                arc1 = Arc.Create(c, r, 0.0, Math.PI, XYZ.BasisX, XYZ.BasisZ);
                pMid = new XYZ(c.X, originFt, c.Z - r);
            }
            var arc2 = Arc.Create(arc1.GetEndPoint(1), arc1.GetEndPoint(0), pMid);
            ca.Append(arc1);
            ca.Append(arc2);
            return ca;
        }

        private static CurveArray LoopStadium(double cx, double cy, double rMinor, double halfStraight, string orientation, double zFt)
        {
            if (halfStraight < 0.0015) return LoopCircle(cx, cy, rMinor, zFt);
            double r = MFt(rMinor);
            double d = MFt(halfStraight);
            double cxFt = MFt(cx);
            double cyFt = MFt(cy);
            var ca = new CurveArray();
            if (orientation == "H")
            {
                var arcR = Arc.Create(new XYZ(cxFt + d, cyFt, zFt), r, -Math.PI / 2.0, Math.PI / 2.0, XYZ.BasisX, XYZ.BasisY);
                var arcL = Arc.Create(new XYZ(cxFt - d, cyFt, zFt), r, Math.PI / 2.0, 1.5 * Math.PI, XYZ.BasisX, XYZ.BasisY);
                ca.Append(arcR);
                ca.Append(Line.CreateBound(arcR.GetEndPoint(1), arcL.GetEndPoint(0)));
                ca.Append(arcL);
                ca.Append(Line.CreateBound(arcL.GetEndPoint(1), arcR.GetEndPoint(0)));
            }
            else
            {
                var arcT = Arc.Create(new XYZ(cxFt, cyFt + d, zFt), r, 0.0, Math.PI, XYZ.BasisX, XYZ.BasisY);
                var arcB = Arc.Create(new XYZ(cxFt, cyFt - d, zFt), r, Math.PI, 2.0 * Math.PI, XYZ.BasisX, XYZ.BasisY);
                ca.Append(arcT);
                ca.Append(Line.CreateBound(arcT.GetEndPoint(1), arcB.GetEndPoint(0)));
                ca.Append(arcB);
                ca.Append(Line.CreateBound(arcB.GetEndPoint(1), arcT.GetEndPoint(0)));
            }
            return ca;
        }

        private static CurveArray LoopFromDescriptor(Loop2DDto desc, double zFt, double ox = 0, double oy = 0)
        {
            if (desc.Type == "points" && desc.Points != null)
            {
                return LoopPoints(desc.Points, zFt, ox, oy);
            }
            if (desc.Type == "circle")
            {
                return LoopCircle((desc.Cx ?? 0) + ox, (desc.Cy ?? 0) + oy, desc.Radius ?? 0.01, zFt);
            }
            return LoopStadium(
                (desc.Cx ?? 0) + ox,
                (desc.Cy ?? 0) + oy,
                desc.RMinor ?? 0.01,
                desc.HalfStraight ?? 0,
                desc.Orientation ?? "H",
                zFt);
        }

        private static CurveArrArray BuildExtrusionProfile(PrimitiveDto p, double zFt)
        {
            var caa = new CurveArrArray();
            switch (p.Kind)
            {
                case "box":
                    caa.Append(LoopPoints(new List<List<double>>
                    {
                        new List<double> { p.X1 ?? 0, p.Y1 ?? 0 },
                        new List<double> { p.X2 ?? 0, p.Y1 ?? 0 },
                        new List<double> { p.X2 ?? 0, p.Y2 ?? 0 },
                        new List<double> { p.X1 ?? 0, p.Y2 ?? 0 },
                    }, zFt));
                    return caa;
                case "cylinder":
                    caa.Append(LoopCircleAxis(p, zFt));
                    return caa;
                case "polygon":
                    caa.Append(LoopPoints(p.Outer!, zFt));
                    if (p.Holes != null)
                    {
                        foreach (var hole in p.Holes) caa.Append(LoopFromDescriptor(hole, zFt));
                    }
                    return caa;
                case "stadium":
                    caa.Append(LoopStadium(p.Cx ?? 0, p.Cy ?? 0, p.RMinor ?? 0.01, p.HalfStraight ?? 0, p.Orientation ?? "H", zFt));
                    if (p.InnerHole != null)
                    {
                        caa.Append(LoopStadium(p.Cx ?? 0, p.Cy ?? 0, p.InnerHole.RMinor, p.InnerHole.HalfStraight, p.Orientation ?? "H", zFt));
                    }
                    return caa;
                case "arc_band":
                    return BuildArcBandProfile(p, zFt);
                default:
                    throw new InvalidOperationException($"Primitiva de extrusión no soportada: {p.Kind}");
            }
        }

        private static CurveArrArray BuildArcBandProfile(PrimitiveDto p, double zFt)
        {
            var c = new XYZ(MFt(p.Cx ?? 0), MFt(p.Cy ?? 0), zFt);
            double rInt = MFt(p.RInt ?? 0.1);
            double rExt = MFt(p.RExt ?? 0.2);
            double angIni = p.AngIni ?? 0;
            double angFin = p.AngFin ?? Math.PI * 0.5;
            double sweep = angFin - angIni;
            var ca = new CurveArray();

            if (sweep <= Math.PI)
            {
                var arcExt = Arc.Create(c, rExt, angIni, angFin, XYZ.BasisX, XYZ.BasisY);
                var arcInt = Arc.Create(c, rInt, angIni, angFin, XYZ.BasisX, XYZ.BasisY);
                ca.Append(arcExt);
                ca.Append(Line.CreateBound(arcExt.GetEndPoint(1), arcInt.GetEndPoint(1)));
                ca.Append(arcInt.CreateReversed());
                ca.Append(Line.CreateBound(arcInt.GetEndPoint(0), arcExt.GetEndPoint(0)));
            }
            else
            {
                double angMid = (angIni + angFin) * 0.5;
                double angQ3 = (angMid + angFin) * 0.5;
                var arcExt1 = Arc.Create(c, rExt, angIni, angMid, XYZ.BasisX, XYZ.BasisY);
                var arcExt2 = Arc.Create(
                    arcExt1.GetEndPoint(1),
                    new XYZ(c.X + rExt * Math.Cos(angFin), c.Y + rExt * Math.Sin(angFin), zFt),
                    new XYZ(c.X + rExt * Math.Cos(angQ3), c.Y + rExt * Math.Sin(angQ3), zFt));
                var arcInt1 = Arc.Create(c, rInt, angIni, angMid, XYZ.BasisX, XYZ.BasisY);
                var arcInt2 = Arc.Create(
                    arcInt1.GetEndPoint(1),
                    new XYZ(c.X + rInt * Math.Cos(angFin), c.Y + rInt * Math.Sin(angFin), zFt),
                    new XYZ(c.X + rInt * Math.Cos(angQ3), c.Y + rInt * Math.Sin(angQ3), zFt));
                ca.Append(arcExt1);
                ca.Append(arcExt2);
                ca.Append(Line.CreateBound(arcExt2.GetEndPoint(1), arcInt2.GetEndPoint(1)));
                ca.Append(arcInt2.CreateReversed());
                ca.Append(arcInt1.CreateReversed());
                ca.Append(Line.CreateBound(arcInt1.GetEndPoint(0), arcExt1.GetEndPoint(0)));
            }

            var caa = new CurveArrArray();
            caa.Append(ca);
            return caa;
        }

        private static (XYZ U, XYZ V, XYZ W) ComputeOrthonormalBasis(IList<double> dir)
        {
            var w = new XYZ(dir[0], dir[1], dir[2]).Normalize();
            if (Math.Sqrt(w.X * w.X + w.Y * w.Y) < 1e-6)
            {
                var u = XYZ.BasisX;
                var v = w.Z >= 0 ? XYZ.BasisY : new XYZ(0, -1, 0);
                return (u, v, w);
            }
            var u2 = XYZ.BasisZ.CrossProduct(w).Normalize();
            var v2 = w.CrossProduct(u2).Normalize();
            return (u2, v2, w);
        }

        private static GenericForm BuildRevolution(Document doc, PrimitiveDto prim, bool isSolid)
        {
            var originFt = XyzFromM(prim.AxisOrigin!);
            var axisDir = prim.AxisDirection ?? new List<double> { 0, 0, 1 };
            var (uVec, _, wVec) = ComputeOrthonormalBasis(axisDir);
            var sp = SketchPlane.Create(doc, Plane.CreateByOriginAndBasis(originFt, uVec, wVec));

            var pts3d = new List<XYZ>();
            double minH = double.MaxValue, maxH = double.MinValue;
            foreach (var ptEl in prim.Profile!.Value.EnumerateArray())
            {
                double rFt = MFt(ptEl[0].GetDouble());
                double hFt = MFt(ptEl[1].GetDouble());
                if (hFt < minH) minH = hFt;
                if (hFt > maxH) maxH = hFt;
                pts3d.Add(originFt.Add(uVec.Multiply(rFt)).Add(wVec.Multiply(hFt)));
            }

            var ca = new CurveArray();
            for (int i = 0; i < pts3d.Count; i++)
            {
                ca.Append(Line.CreateBound(pts3d[i], pts3d[(i + 1) % pts3d.Count]));
            }
            var caa = new CurveArrArray();
            caa.Append(ca);

            double padFt = MFt(0.02);
            var axisLine = Line.CreateBound(
                originFt.Add(wVec.Multiply(minH - padFt)),
                originFt.Add(wVec.Multiply(maxH + padFt)));

            double startAng = prim.StartAngle ?? 0.0;
            double endAng = startAng + (prim.Angle ?? (2.0 * Math.PI));
            return doc.FamilyCreate.NewRevolution(isSolid, caa, sp, axisLine, startAng, endAng);
        }

        private static GenericForm BuildSweep(Document doc, PrimitiveDto prim, bool isSolid)
        {
            var loopDesc = JsonSerializer.Deserialize<Loop2DDto>(prim.Profile!.Value.GetRawText())
                ?? throw new InvalidOperationException("Sweep profile inválido.");
            var profCaa = new CurveArrArray();
            profCaa.Append(LoopFromDescriptor(loopDesc, 0.0));
            var sweepProfile = doc.Application.Create.NewCurveLoopsProfile(profCaa);

            var profLoc = prim.ProfilePlaneLocation == "mid"
                ? ProfilePlaneLocation.MidPoint
                : (prim.ProfilePlaneLocation == "end" ? ProfilePlaneLocation.End : ProfilePlaneLocation.Start);

            var curves = new List<Curve>();
            foreach (var seg in prim.Path!)
            {
                var s = XyzFromM(seg.Start);
                var e = XyzFromM(seg.End);
                curves.Add(seg.Kind == "arc" ? (Curve)Arc.Create(s, e, XyzFromM(seg.Mid!)) : Line.CreateBound(s, e));
            }

            var coplanar = ResolveCoplanarPathPlane(prim.Path!);
            if (coplanar != null)
            {
                var pathSp = SketchPlane.Create(doc, coplanar);
                var pathCa = new CurveArray();
                foreach (var c in curves) pathCa.Append(c);
                return doc.FamilyCreate.NewSweep(isSolid, pathCa, pathSp, sweepProfile, 0, profLoc);
            }

            var refArray = new ReferenceArray();
            foreach (var c in curves)
            {
                Plane segPlane;
                if (c is Arc arc)
                {
                    segPlane = Plane.CreateByNormalAndOrigin(arc.Normal, arc.Center);
                }
                else
                {
                    var p0 = c.GetEndPoint(0);
                    var dirV = c.GetEndPoint(1).Subtract(p0).Normalize();
                    var (uVec, _, _) = ComputeOrthonormalBasis(new[] { dirV.X, dirV.Y, dirV.Z });
                    segPlane = Plane.CreateByNormalAndOrigin(uVec, p0);
                }
                var mc = doc.FamilyCreate.NewModelCurve(c, SketchPlane.Create(doc, segPlane));
                refArray.Append(mc.GeometryCurve.Reference);
            }
            return doc.FamilyCreate.NewSweep(isSolid, refArray, sweepProfile, 0, profLoc);
        }

        private static Plane? ResolveCoplanarPathPlane(IList<SweepPathSegmentDto> segments)
        {
            var pts = new List<XYZ>();
            foreach (var seg in segments)
            {
                pts.Add(XyzFromM(seg.Start));
                if (seg.Kind == "arc" && seg.Mid != null) pts.Add(XyzFromM(seg.Mid));
                pts.Add(XyzFromM(seg.End));
            }
            if (pts.Count < 2) return null;
            var p0 = pts[0];
            XYZ? v1 = null;
            for (int i = 1; i < pts.Count; i++)
            {
                var d = pts[i].Subtract(p0);
                if (d.GetLength() > 1e-6) { v1 = d.Normalize(); break; }
            }
            if (v1 == null) return null;

            XYZ? normal = null;
            for (int i = 1; i < pts.Count; i++)
            {
                var cr = v1.CrossProduct(pts[i].Subtract(p0));
                if (cr.GetLength() > 1e-6) { normal = cr.Normalize(); break; }
            }
            if (normal == null)
            {
                var (uVec, _, _) = ComputeOrthonormalBasis(new[] { v1.X, v1.Y, v1.Z });
                return Plane.CreateByNormalAndOrigin(uVec, p0);
            }
            foreach (var pt in pts)
            {
                if (Math.Abs(pt.Subtract(p0).DotProduct(normal)) > 1e-4) return null;
            }
            return Plane.CreateByNormalAndOrigin(normal, p0);
        }

        private static GenericForm BuildBlend(Document doc, Dictionary<string, SketchPlane> spCache, PrimitiveDto prim, bool isSolid)
        {
            double iniM = prim.ZIni ?? 0;
            double finM = prim.ZFin ?? 0.1;
            var (sp, iniFt) = GetOrCreateSketchPlane(doc, spCache, iniM, "Z");
            double ox = (prim.TopOffset != null && prim.TopOffset.Count >= 2) ? prim.TopOffset[0] : 0.0;
            double oy = (prim.TopOffset != null && prim.TopOffset.Count >= 2) ? prim.TopOffset[1] : 0.0;
            var baseCa = LoopFromDescriptor(prim.BottomProfile!, iniFt, 0, 0);
            var topCa = LoopFromDescriptor(prim.TopProfile!, iniFt, ox, oy);
            var blend = doc.FamilyCreate.NewBlend(isSolid, topCa, baseCa, sp);
            blend.BottomOffset = 0.0;
            blend.TopOffset = MFt(finM) - iniFt;
            return blend;
        }

        private static void ApplyLocalRotation(Document doc, Element elem, PrimitiveDto prim)
        {
            if (prim.Rotation == null || prim.Rotation.Count != 3) return;
            double rx = prim.Rotation[0], ry = prim.Rotation[1], rz = prim.Rotation[2];
            if (Math.Abs(rx) < 1e-7 && Math.Abs(ry) < 1e-7 && Math.Abs(rz) < 1e-7) return;

            XYZ pivFt = (prim.Pivot != null && prim.Pivot.Count == 3)
                ? XyzFromM(prim.Pivot)
                : EstimateCenterFt(prim);

            if (Math.Abs(rx) >= 1e-7)
                ElementTransformUtils.RotateElement(doc, elem.Id, Line.CreateBound(pivFt, pivFt.Add(XYZ.BasisX)), rx);
            if (Math.Abs(ry) >= 1e-7)
                ElementTransformUtils.RotateElement(doc, elem.Id, Line.CreateBound(pivFt, pivFt.Add(XYZ.BasisY)), ry);
            if (Math.Abs(rz) >= 1e-7)
                ElementTransformUtils.RotateElement(doc, elem.Id, Line.CreateBound(pivFt, pivFt.Add(XYZ.BasisZ)), rz);
        }

        private static XYZ EstimateCenterFt(PrimitiveDto p)
        {
            if (p.Kind == "box")
                return new XYZ(MFt(((p.X1 ?? 0) + (p.X2 ?? 0)) * 0.5), MFt(((p.Y1 ?? 0) + (p.Y2 ?? 0)) * 0.5), MFt(((p.ZIni ?? 0) + (p.ZFin ?? 0)) * 0.5));
            if (p.Kind == "revolve" && p.AxisOrigin != null && p.AxisOrigin.Count == 3)
                return XyzFromM(p.AxisOrigin);
            return new XYZ(MFt(p.Cx ?? 0), MFt(p.Cy ?? 0), MFt(((p.ZIni ?? 0) + (p.ZFin ?? 0)) * 0.5));
        }

        private static void ApplyVoidCut(Document doc, Element solidElem, Element voidElem)
        {
            try
            {
                if (InstanceVoidCutUtils.CanBeCutWithVoid(solidElem) && InstanceVoidCutUtils.IsVoidInstanceCuttingElement(voidElem))
                {
                    if (!InstanceVoidCutUtils.InstanceVoidCutExists(solidElem, voidElem))
                        InstanceVoidCutUtils.AddInstanceVoidCut(doc, solidElem, voidElem);
                    return;
                }
            }
            catch { }

            try
            {
                if (SolidSolidCutUtils.IsAllowedForSolidCut(solidElem))
                {
                    SolidSolidCutUtils.AddCutBetweenSolids(doc, solidElem, voidElem);
                    return;
                }
            }
            catch { }

            try
            {
                var comb = new CombinableElementArray();
                comb.Append(solidElem as CombinableElement);
                comb.Append(voidElem as CombinableElement);
                doc.CombineElements(comb);
            }
            catch { }
        }

        private static Curve BuildSymbolicCurve(SymbolicLineDto sym, double zFt)
        {
            if (sym.Kind == "line")
            {
                return Line.CreateBound(
                    new XYZ(MFt(sym.X1 ?? 0), MFt(sym.Y1 ?? 0), zFt),
                    new XYZ(MFt(sym.X2 ?? 0), MFt(sym.Y2 ?? 0), zFt));
            }
            if (sym.Kind == "arc")
            {
                return Arc.Create(
                    new XYZ(MFt(sym.Cx ?? 0), MFt(sym.Cy ?? 0), zFt),
                    MFt(sym.Radius ?? 0.1),
                    sym.AngIni ?? 0,
                    sym.AngFin ?? Math.PI * 0.5,
                    XYZ.BasisX,
                    XYZ.BasisY);
            }
            throw new InvalidOperationException($"Línea simbólica no soportada: {sym.Kind}");
        }

        private static void ConfigureModelLod(GenericForm element, LodVisibilityDto lod)
        {
            var vis = new FamilyElementVisibility(FamilyElementVisibilityType.Model)
            {
                IsShownInCoarse = lod.Coarse,
                IsShownInMedium = lod.Medium,
                IsShownInFine = lod.Fine,
                IsShownInTopBottom = lod.Plan,
                IsShownInFrontBack = true,
                IsShownInLeftRight = true,
            };
            element.SetVisibility(vis);
        }

        private static void ConfigureSymbolicLod(SymbolicCurve element, LodVisibilityDto? lod)
        {
            var vis = new FamilyElementVisibility(FamilyElementVisibilityType.ViewSpecific)
            {
                IsShownInCoarse = lod?.Coarse ?? true,
                IsShownInMedium = lod?.Medium ?? true,
                IsShownInFine = lod?.Fine ?? true,
            };
            element.SetVisibility(vis);
        }

        private static ElementId GetOrCreateMaterial(Document doc, MaterialSpecDto spec)
        {
            var existing = new FilteredElementCollector(doc)
                .OfClass(typeof(Material))
                .Cast<Material>()
                .FirstOrDefault(m => string.Equals(m.Name, spec.RevitName, StringComparison.OrdinalIgnoreCase));

            var matId = existing?.Id ?? Material.Create(doc, spec.RevitName);
            if (doc.GetElement(matId) is Material mat)
            {
                mat.Color = new Color((byte)spec.Rgb[0], (byte)spec.Rgb[1], (byte)spec.Rgb[2]);
                mat.Shininess = spec.Shininess;
                mat.Smoothness = spec.Smoothness;
            }
            return matId;
        }

        private static Category? GetOrCreateSubcategory(Document doc, Dictionary<string, Category> cache, string name)
        {
            if (cache.TryGetValue(name, out var cached)) return cached;
            var parentCat = doc.OwnerFamily?.FamilyCategory;
            if (parentCat == null) return null;
            foreach (Category sub in parentCat.SubCategories)
            {
                if (string.Equals(sub.Name, name, StringComparison.OrdinalIgnoreCase))
                {
                    cache[name] = sub;
                    return sub;
                }
            }
            var created = doc.Settings.Categories.NewSubcategory(parentCat, name);
            cache[name] = created;
            return created;
        }

        private static void EnsureActiveFamilyType(FamilyManager fm, string typeName)
        {
            if (fm.CurrentType == null)
            {
                fm.NewType(typeName);
                return;
            }
            foreach (FamilyType ft in fm.Types)
            {
                if (string.Equals(ft.Name, typeName, StringComparison.OrdinalIgnoreCase))
                {
                    fm.CurrentType = ft;
                    return;
                }
            }
            try { fm.RenameCurrentType(typeName); }
            catch { fm.NewType(typeName); }
        }

        private static void EnsureOrCreateType(FamilyManager fm, string typeName)
        {
            foreach (FamilyType ft in fm.Types)
            {
                if (string.Equals(ft.Name, typeName, StringComparison.OrdinalIgnoreCase))
                {
                    fm.CurrentType = ft;
                    return;
                }
            }
            fm.NewType(typeName);
        }

        private static FamilyParameter EnsureFamilyParameter(
            FamilyManager fm, string name, ForgeTypeId groupId, ForgeTypeId specId, bool isInstance)
        {
            foreach (FamilyParameter fp in fm.Parameters)
            {
                if (fp.Definition.Name == name) return fp;
            }
            return fm.AddParameter(name, groupId, specId, isInstance);
        }

        private static Dictionary<string, ExternalDefinition> LoadSharedParamDefinitions(Document doc, string spPath)
        {
            var defs = new Dictionary<string, ExternalDefinition>(StringComparer.Ordinal);
            if (!File.Exists(spPath)) return defs;
            var app = doc.Application;
            var prev = app.SharedParametersFilename;
            try
            {
                app.SharedParametersFilename = spPath;
                var spFile = app.OpenSharedParameterFile();
                if (spFile == null) return defs;
                foreach (DefinitionGroup grp in spFile.Groups)
                {
                    foreach (Definition def in grp.Definitions)
                    {
                        if (def is ExternalDefinition extDef) defs[extDef.Name] = extDef;
                    }
                }
            }
            catch { }
            finally
            {
                try { if (prev != null) app.SharedParametersFilename = prev; } catch { }
            }
            return defs;
        }

        private static (FamilyParameter Param, bool UsedShared) EnsureSharedOrFamilyParameter(
            FamilyManager fm,
            string name,
            ForgeTypeId groupId,
            ForgeTypeId specId,
            bool isInstance,
            Dictionary<string, ExternalDefinition> sharedDefs)
        {
            if (sharedDefs.Count > 0)
            {
                var spName = name.StartsWith("MuebleGen_", StringComparison.Ordinal) ? name : $"MuebleGen_{name}";
                if (sharedDefs.TryGetValue(spName, out var extDef))
                {
                    foreach (FamilyParameter fp in fm.Parameters)
                    {
                        if (fp.Definition.Name == spName) return (fp, true);
                    }
                    return (fm.AddParameter(extDef, groupId, isInstance), true);
                }
            }
            return (EnsureFamilyParameter(fm, name, groupId, specId, isInstance), false);
        }

        private static IdentityDto MergeIdentity(IdentityDto? primary, IdentityDto? ov)
        {
            return new IdentityDto
            {
                Description = !string.IsNullOrEmpty(ov?.Description) ? ov!.Description : primary?.Description,
                TypeComments = !string.IsNullOrEmpty(ov?.TypeComments) ? ov!.TypeComments : primary?.TypeComments,
                Manufacturer = !string.IsNullOrEmpty(ov?.Manufacturer) ? ov!.Manufacturer : primary?.Manufacturer,
                ModelCode = !string.IsNullOrEmpty(ov?.ModelCode) ? ov!.ModelCode : primary?.ModelCode,
                Keynote = !string.IsNullOrEmpty(ov?.Keynote) ? ov!.Keynote : primary?.Keynote,
                ClassificationCode = !string.IsNullOrEmpty(ov?.ClassificationCode) ? ov!.ClassificationCode : primary?.ClassificationCode,
                UnitCost = ov?.UnitCost ?? primary?.UnitCost,
                Url = !string.IsNullOrEmpty(ov?.Url) ? ov!.Url : primary?.Url,
            };
        }

        private static void ApplyTypeIdentity(Document doc, FamilyManager fm, IdentityDto? ident, FamilyParameter? clsParam)
        {
            if (ident == null) return;
            var bindings = new (BuiltInParameter Bip, string? Val)[]
            {
                (BuiltInParameter.ALL_MODEL_DESCRIPTION, ident.Description),
                (BuiltInParameter.ALL_MODEL_TYPE_COMMENTS, ident.TypeComments),
                (BuiltInParameter.ALL_MODEL_MANUFACTURER, ident.Manufacturer),
                (BuiltInParameter.ALL_MODEL_MODEL, ident.ModelCode),
                (BuiltInParameter.KEYNOTE_PARAM, ident.Keynote),
                (BuiltInParameter.ALL_MODEL_URL, ident.Url),
            };
            foreach (var (bip, val) in bindings)
            {
                if (string.IsNullOrEmpty(val)) continue;
                var p = fm.get_Parameter(bip);
                if (p != null && !p.IsReadOnly) fm.Set(p, val);
            }
            if (ident.UnitCost.HasValue)
            {
                var pCost = fm.get_Parameter(BuiltInParameter.ALL_MODEL_COST);
                if (pCost != null && !pCost.IsReadOnly) fm.Set(pCost, ident.UnitCost.Value);
            }
            if (!string.IsNullOrEmpty(ident.ClassificationCode))
            {
                if (clsParam != null) fm.Set(clsParam, ident.ClassificationCode);
                try
                {
                    var pOmni = doc.OwnerFamily.get_Parameter(BuiltInParameter.OMNICLASS_CODE);
                    if (pOmni != null && !pOmni.IsReadOnly) pOmni.Set(ident.ClassificationCode);
                }
                catch { }
            }
        }

        private static int SyncEnvelopeReferencePlanes(Document doc, ModelIrDto model)
        {
            var bounds = (model.ActiveBounds != null && model.ActiveBounds.Count == 6) ? model.ActiveBounds : model.FullBounds;
            if (bounds == null || bounds.Count != 6) return 0;
            if ((bounds[1] - bounds[0]) < 0.003 || (bounds[3] - bounds[2]) < 0.003 || (bounds[5] - bounds[4]) < 0.003) return 0;

            var targetSet = new HashSet<string>(EnvelopeRefPlaneNames, StringComparer.OrdinalIgnoreCase);
            var toDelete = new FilteredElementCollector(doc)
                .OfClass(typeof(ReferencePlane))
                .Cast<ReferencePlane>()
                .Where(rp => targetSet.Contains((rp.Name ?? string.Empty).Trim()))
                .Select(rp => rp.Id)
                .ToList();
            foreach (var eid in toDelete)
            {
                try { doc.Delete(eid); } catch { }
            }

            double padFt = MFt(0.15);
            double x1 = MFt(bounds[0]), x2 = MFt(bounds[1]);
            double y1 = MFt(bounds[2]), y2 = MFt(bounds[3]);
            double z2 = MFt(bounds[5]);
            double cx = (x1 + x2) * 0.5, cy = (y1 + y2) * 0.5;
            bool frontPosY = model.FrontSideLabel == "+Y";
            double yFront = frontPosY ? y2 : y1;
            double yBack = frontPosY ? y1 : y2;

            int created = 0;
            var planView = FindViewForCutVec(doc, XYZ.BasisZ);
            if (planView != null)
            {
                var specs = new[]
                {
                    ("MG_Ref_Izquierda", new XYZ(x1, y1 - padFt, 0), new XYZ(x1, y2 + padFt, 0)),
                    ("MG_Ref_Derecha", new XYZ(x2, y1 - padFt, 0), new XYZ(x2, y2 + padFt, 0)),
                    ("MG_Ref_Frente", new XYZ(x1 - padFt, yFront, 0), new XYZ(x2 + padFt, yFront, 0)),
                    ("MG_Ref_Fondo", new XYZ(x1 - padFt, yBack, 0), new XYZ(x2 + padFt, yBack, 0)),
                };
                foreach (var (name, p1, p2) in specs)
                {
                    if (CreateStrongRefPlane(doc, name, p1, p2, XYZ.BasisZ, planView) != null) created++;
                }
            }

            var elevY = FindViewForCutVec(doc, XYZ.BasisY);
            if (elevY != null)
            {
                if (CreateStrongRefPlane(doc, "MG_Ref_Superior", new XYZ(x1 - padFt, cy, z2), new XYZ(x2 + padFt, cy, z2), XYZ.BasisY, elevY) != null) created++;
            }
            else
            {
                var elevX = FindViewForCutVec(doc, XYZ.BasisX);
                if (elevX != null &&
                    CreateStrongRefPlane(doc, "MG_Ref_Superior", new XYZ(cx, y1 - padFt, z2), new XYZ(cx, y2 + padFt, z2), XYZ.BasisX, elevX) != null)
                {
                    created++;
                }
            }
            return created;
        }

        private static View? FindViewForCutVec(Document doc, XYZ cutVec)
        {
            var preferred = new[] { ViewType.FloorPlan, ViewType.Elevation, ViewType.Section, ViewType.CeilingPlan };
            var views = new FilteredElementCollector(doc).OfClass(typeof(View)).Cast<View>().Where(v => !v.IsTemplate).ToList();
            foreach (var vt in preferred)
            {
                foreach (var v in views)
                {
                    if (v.ViewType != vt) continue;
                    try
                    {
                        if (Math.Abs(v.ViewDirection.DotProduct(cutVec)) > 0.99) return v;
                    }
                    catch { }
                }
            }
            return null;
        }

        private static ReferencePlane? CreateStrongRefPlane(Document doc, string name, XYZ p1, XYZ p2, XYZ cutVec, View view)
        {
            var rp = doc.FamilyCreate.NewReferencePlane(p1, p2, cutVec, view);
            if (rp == null) return null;
            rp.Name = name;
            var pRef = rp.get_Parameter(BuiltInParameter.ELEM_REFERENCE_NAME);
            if (pRef != null && !pRef.IsReadOnly) pRef.Set(StrongReferenceValue);
            return rp;
        }

        private static int CreateMepConnectors(Document doc, Dictionary<string, Category> subcatCache, IList<MepConnectorDto> connectors)
        {
            if (connectors.Count == 0) return 0;
            var hosts = new List<(MepConnectorDto Conn, Extrusion Ext, XYZ Normal)>();

            foreach (var conn in connectors)
            {
                var pFt = XyzFromM(conn.Position);
                var nVec = new XYZ(conn.Normal[0], conn.Normal[1], conn.Normal[2]).Normalize();
                var refUp = Math.Abs(nVec.Z) < 0.9 ? XYZ.BasisZ : XYZ.BasisX;
                var uVec = refUp.CrossProduct(nVec).Normalize();
                var vVec = nVec.CrossProduct(uVec).Normalize();
                double diamM = conn.DiameterMeters ?? 0.024;
                double halfW = MFt(Math.Max(0.012, diamM * 0.5));
                double thickFt = MFt(0.008);
                var originBack = pFt.Subtract(nVec.Multiply(thickFt));
                var sp = SketchPlane.Create(doc, Plane.CreateByNormalAndOrigin(nVec, originBack));

                var c0 = originBack.Subtract(uVec.Multiply(halfW)).Subtract(vVec.Multiply(halfW));
                var c1 = originBack.Add(uVec.Multiply(halfW)).Subtract(vVec.Multiply(halfW));
                var c2 = originBack.Add(uVec.Multiply(halfW)).Add(vVec.Multiply(halfW));
                var c3 = originBack.Subtract(uVec.Multiply(halfW)).Add(vVec.Multiply(halfW));
                var ca = new CurveArray();
                ca.Append(Line.CreateBound(c0, c1));
                ca.Append(Line.CreateBound(c1, c2));
                ca.Append(Line.CreateBound(c2, c3));
                ca.Append(Line.CreateBound(c3, c0));
                var caa = new CurveArrArray();
                caa.Append(ca);

                var ext = doc.FamilyCreate.NewExtrusion(true, caa, sp, thickFt);
                var subcat = GetOrCreateSubcategory(doc, subcatCache, "Conectores_MEP");
                if (subcat != null) ext.Subcategory = subcat;
                ConfigureModelLod(ext, new LodVisibilityDto { Coarse = false, Medium = false, Fine = true, Plan = false });
                hosts.Add((conn, ext, nVec));
            }

            doc.Regenerate();
            int created = 0;
            foreach (var (conn, ext, nVec) in hosts)
            {
                var geomOpt = new Options { ComputeReferences = true, IncludeNonVisibleObjects = true };
                var geom = ext.get_Geometry(geomOpt);
                Reference? faceRef = null;
                if (geom != null)
                {
                    foreach (var obj in geom)
                    {
                        if (obj is Solid solid && solid.Faces.Size > 0)
                        {
                            foreach (Face f in solid.Faces)
                            {
                                if (f is PlanarFace pf && pf.FaceNormal.DotProduct(nVec) > 0.99)
                                {
                                    faceRef = pf.Reference;
                                    break;
                                }
                            }
                        }
                        if (faceRef != null) break;
                    }
                }
                if (faceRef == null) continue;

                ConnectorElement? ce = null;
                if (conn.Kind == "cold_water" || conn.Kind == "hot_water" || conn.Kind == "sanitary")
                {
                    var psType = conn.Kind == "cold_water"
                        ? PipeSystemType.DomesticColdWater
                        : (conn.Kind == "hot_water" ? PipeSystemType.DomesticHotWater : PipeSystemType.Sanitary);
                    ce = ConnectorElement.CreatePipeConnector(doc, psType, faceRef);
                    double diamM = conn.DiameterMeters ?? (conn.Kind == "sanitary" ? 0.04 : 0.015);
                    var pDiam = ce.get_Parameter(BuiltInParameter.CONNECTOR_DIAMETER);
                    if (pDiam != null && !pDiam.IsReadOnly) pDiam.Set(MFt(diamM));
                    else
                    {
                        var pRad = ce.get_Parameter(BuiltInParameter.CONNECTOR_RADIUS);
                        if (pRad != null && !pRad.IsReadOnly) pRad.Set(MFt(diamM) * 0.5);
                    }
                }
                else if (conn.Kind == "electrical" || conn.Kind == "data")
                {
                    var esType = conn.Kind == "data" ? ElectricalSystemType.Data : ElectricalSystemType.PowerBalanced;
                    ce = ConnectorElement.CreateElectricalConnector(doc, esType, faceRef);
                    if (conn.Kind == "electrical")
                    {
                        if (conn.Voltage.HasValue)
                        {
                            var pVolt = ce.get_Parameter(BuiltInParameter.RBS_ELEC_VOLTAGE);
                            if (pVolt != null && !pVolt.IsReadOnly)
                                pVolt.Set(UnitUtils.ConvertToInternalUnits(conn.Voltage.Value, UnitTypeId.Volts));
                        }
                        if (conn.ApparentLoadVA.HasValue)
                        {
                            var pLoad = ce.get_Parameter(BuiltInParameter.RBS_ELEC_APPARENT_LOAD);
                            if (pLoad != null && !pLoad.IsReadOnly)
                                pLoad.Set(UnitUtils.ConvertToInternalUnits(conn.ApparentLoadVA.Value, UnitTypeId.VoltAmperes));
                        }
                    }
                }

                if (ce != null)
                {
                    var pDesc = ce.get_Parameter(BuiltInParameter.RBS_CONNECTOR_DESCRIPTION);
                    if (pDesc != null && !pDesc.IsReadOnly) pDesc.Set(conn.Label ?? conn.Id);
                    created++;
                }
            }
            return created;
        }

        private sealed class KubicFamilyLoadOptions : IFamilyLoadOptions
        {
            private readonly bool _overwriteExisting;
            private readonly bool _overwriteParameters;

            public KubicFamilyLoadOptions(bool overwriteExisting, bool overwriteParameters)
            {
                _overwriteExisting = overwriteExisting;
                _overwriteParameters = overwriteParameters;
            }

            public bool OnFamilyFound(bool familyInUse, out bool overwriteParameterValues)
            {
                overwriteParameterValues = _overwriteParameters;
                return _overwriteExisting;
            }

            public bool OnSharedFamilyFound(Family sharedFamily, bool familyInUse, out FamilySource source, out bool overwriteParameterValues)
            {
                source = FamilySource.Family;
                overwriteParameterValues = _overwriteParameters;
                return _overwriteExisting;
            }
        }
    }
}
