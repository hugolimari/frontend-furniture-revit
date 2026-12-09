export const REVIT_2027_KERNEL_PREFIX = `# -*- coding: utf-8 -*-
#! python2
from __future__ import division

import base64
import json
import math
import sys

if sys.version_info[0] != 2:
    raise Exception("Este script requiere el motor IronPython 2.7 (#! python2) dentro de pyRevit en Revit 2024-2027.")

from Autodesk.Revit.DB import (
    Arc,
    BuiltInCategory,
    BuiltInParameter,
    Category,
    Color,
    CurveArrArray,
    CurveArray,
    FamilyElementVisibility,
    FamilyElementVisibilityType,
    FilteredElementCollector,
    GenericForm,
    GraphicsStyleType,
    GroupTypeId,
    Line,
    Material,
    Plane,
    ReferencePlane,
    SketchPlane,
    SpecTypeId,
    Transaction,
    View,
    ViewType,
    XYZ,
)
from Autodesk.Revit.UI import (
    TaskDialog,
    TaskDialogCommonButtons,
    TaskDialogResult,
)

M_TO_FT = 1.0 / 0.3048
RP_IS_REFERENCE_STRONG = 13
ENVELOPE_REF_PLANE_NAMES = (
    "MG_Ref_Izquierda",
    "MG_Ref_Derecha",
    "MG_Ref_Frente",
    "MG_Ref_Fondo",
    "MG_Ref_Superior",
)
`;

export const REVIT_2027_KERNEL_BODY = `
def m_ft(metros):
    return metros * M_TO_FT


def get_or_create_material(doc, mat_spec):
    name = mat_spec["revitName"]
    target_id = None
    for m in FilteredElementCollector(doc).OfClass(Material):
        if m.Name.lower() == name.lower():
            target_id = m.Id
            break
    if target_id is None:
        target_id = Material.Create(doc, name)
    mat = doc.GetElement(target_id)
    rgb = mat_spec["rgb"]
    mat.Color = Color(int(rgb[0]), int(rgb[1]), int(rgb[2]))
    mat.Shininess = int(mat_spec.get("shininess", 60))
    mat.Smoothness = int(mat_spec.get("smoothness", 50))
    return target_id


def get_or_create_subcategory(doc, cache, name):
    if not name:
        return None
    cache_key = name.lower()
    if cache_key in cache:
        return cache[cache_key]
    parent_cat = doc.OwnerFamily.FamilyCategory
    if parent_cat is None:
        return None
    for existing in parent_cat.SubCategories:
        if existing.Name.lower() == cache_key:
            cache[cache_key] = existing
            return existing
    subcat = doc.Settings.Categories.NewSubcategory(parent_cat, name)
    cache[cache_key] = subcat
    return subcat


def get_or_create_sketch_plane(doc, cache, offset_m, axis="Z"):
    offset_ft = m_ft(offset_m)
    key = (axis, round(offset_ft, 6))
    if key in cache:
        return cache[key], offset_ft
    if axis == "X":
        plane = Plane.CreateByNormalAndOrigin(XYZ.BasisX, XYZ(offset_ft, 0.0, 0.0))
    elif axis == "Y":
        plane = Plane.CreateByNormalAndOrigin(XYZ.BasisY, XYZ(0.0, offset_ft, 0.0))
    else:
        plane = Plane.CreateByNormalAndOrigin(XYZ.BasisZ, XYZ(0.0, 0.0, offset_ft))
    sp = SketchPlane.Create(doc, plane)
    cache[key] = sp
    return sp, offset_ft


def loop_points(points_2d, z_ft):
    ca = CurveArray()
    pts = [XYZ(m_ft(pt[0]), m_ft(pt[1]), z_ft) for pt in points_2d]
    n = len(pts)
    for i in range(n):
        ca.Append(Line.CreateBound(pts[i], pts[(i + 1) % n]))
    return ca


def loop_circle(cx, cy, radius, z_ft):
    c = XYZ(m_ft(cx), m_ft(cy), z_ft)
    r = m_ft(radius)
    ca = CurveArray()
    arc1 = Arc.Create(c, r, 0.0, math.pi, XYZ.BasisX, XYZ.BasisY)
    p_mid = XYZ(c.X, c.Y - r, z_ft)
    arc2 = Arc.Create(arc1.GetEndPoint(1), arc1.GetEndPoint(0), p_mid)
    ca.Append(arc1)
    ca.Append(arc2)
    return ca


def loop_circle_axis(p, origin_ft):
    axis = p.get("axis", "Z")
    r = m_ft(p["radius"])
    ca = CurveArray()
    if axis == "X":
        cz = p.get("cz", (p["zIni"] + p["zFin"]) * 0.5)
        c = XYZ(origin_ft, m_ft(p["cy"]), m_ft(cz))
        arc1 = Arc.Create(c, r, 0.0, math.pi, XYZ.BasisY, XYZ.BasisZ)
        p_mid = XYZ(origin_ft, c.Y, c.Z - r)
    elif axis == "Y":
        cz = p.get("cz", (p["zIni"] + p["zFin"]) * 0.5)
        c = XYZ(m_ft(p["cx"]), origin_ft, m_ft(cz))
        arc1 = Arc.Create(c, r, 0.0, math.pi, XYZ.BasisX, XYZ.BasisZ)
        p_mid = XYZ(c.X, origin_ft, c.Z - r)
    else:
        return loop_circle(p["cx"], p["cy"], p["radius"], origin_ft)
    arc2 = Arc.Create(arc1.GetEndPoint(1), arc1.GetEndPoint(0), p_mid)
    ca.Append(arc1)
    ca.Append(arc2)
    return ca


def loop_stadium(cx, cy, r_minor, half_straight, orientation, z_ft):
    if half_straight < 0.0015:
        return loop_circle(cx, cy, r_minor, z_ft)
    r = m_ft(r_minor)
    d = m_ft(half_straight)
    cx_ft = m_ft(cx)
    cy_ft = m_ft(cy)
    ca = CurveArray()
    if orientation == "H":
        c_der = XYZ(cx_ft + d, cy_ft, z_ft)
        c_izq = XYZ(cx_ft - d, cy_ft, z_ft)
        arc_der = Arc.Create(c_der, r, -math.pi / 2.0, math.pi / 2.0, XYZ.BasisX, XYZ.BasisY)
        arc_izq = Arc.Create(c_izq, r, math.pi / 2.0, 1.5 * math.pi, XYZ.BasisX, XYZ.BasisY)
        ca.Append(arc_der)
        ca.Append(Line.CreateBound(arc_der.GetEndPoint(1), arc_izq.GetEndPoint(0)))
        ca.Append(arc_izq)
        ca.Append(Line.CreateBound(arc_izq.GetEndPoint(1), arc_der.GetEndPoint(0)))
    else:
        c_sup = XYZ(cx_ft, cy_ft + d, z_ft)
        c_inf = XYZ(cx_ft, cy_ft - d, z_ft)
        arc_sup = Arc.Create(c_sup, r, 0.0, math.pi, XYZ.BasisX, XYZ.BasisY)
        arc_inf = Arc.Create(c_inf, r, math.pi, 2.0 * math.pi, XYZ.BasisX, XYZ.BasisY)
        ca.Append(arc_sup)
        ca.Append(Line.CreateBound(arc_sup.GetEndPoint(1), arc_inf.GetEndPoint(0)))
        ca.Append(arc_inf)
        ca.Append(Line.CreateBound(arc_inf.GetEndPoint(1), arc_sup.GetEndPoint(0)))
    return ca


def loop_from_descriptor(desc, z_ft):
    ltype = desc["type"]
    if ltype == "points":
        return loop_points(desc["points"], z_ft)
    if ltype == "circle":
        return loop_circle(desc["cx"], desc["cy"], desc["radius"], z_ft)
    return loop_stadium(
        desc["cx"],
        desc["cy"],
        desc["rMinor"],
        desc["halfStraight"],
        desc["orientation"],
        z_ft,
    )


def build_arc_band_profile(p, z_ft):
    c = XYZ(m_ft(p["cx"]), m_ft(p["cy"]), z_ft)
    r_int = m_ft(p["rInt"])
    r_ext = m_ft(p["rExt"])
    ang_ini = float(p["angIni"])
    ang_fin = float(p["angFin"])
    sweep = ang_fin - ang_ini
    ca = CurveArray()

    if sweep <= math.pi:
        arc_ext = Arc.Create(c, r_ext, ang_ini, ang_fin, XYZ.BasisX, XYZ.BasisY)
        arc_int = Arc.Create(c, r_int, ang_ini, ang_fin, XYZ.BasisX, XYZ.BasisY)
        ca.Append(arc_ext)
        ca.Append(Line.CreateBound(arc_ext.GetEndPoint(1), arc_int.GetEndPoint(1)))
        ca.Append(arc_int.CreateReversed())
        ca.Append(Line.CreateBound(arc_int.GetEndPoint(0), arc_ext.GetEndPoint(0)))
    else:
        ang_mid = (ang_ini + ang_fin) * 0.5
        ang_q3 = (ang_mid + ang_fin) * 0.5
        arc_ext_1 = Arc.Create(c, r_ext, ang_ini, ang_mid, XYZ.BasisX, XYZ.BasisY)
        p_ext_end = XYZ(c.X + r_ext * math.cos(ang_fin), c.Y + r_ext * math.sin(ang_fin), z_ft)
        p_ext_q3 = XYZ(c.X + r_ext * math.cos(ang_q3), c.Y + r_ext * math.sin(ang_q3), z_ft)
        arc_ext_2 = Arc.Create(arc_ext_1.GetEndPoint(1), p_ext_end, p_ext_q3)

        arc_int_1 = Arc.Create(c, r_int, ang_ini, ang_mid, XYZ.BasisX, XYZ.BasisY)
        p_int_end = XYZ(c.X + r_int * math.cos(ang_fin), c.Y + r_int * math.sin(ang_fin), z_ft)
        p_int_q3 = XYZ(c.X + r_int * math.cos(ang_q3), c.Y + r_int * math.sin(ang_q3), z_ft)
        arc_int_2 = Arc.Create(arc_int_1.GetEndPoint(1), p_int_end, p_int_q3)

        ca.Append(arc_ext_1)
        ca.Append(arc_ext_2)
        ca.Append(Line.CreateBound(arc_ext_2.GetEndPoint(1), arc_int_2.GetEndPoint(1)))
        ca.Append(arc_int_2.CreateReversed())
        ca.Append(arc_int_1.CreateReversed())
        ca.Append(Line.CreateBound(arc_int_1.GetEndPoint(0), arc_ext_1.GetEndPoint(0)))

    caa = CurveArrArray()
    caa.Append(ca)
    return caa


def build_profile(p, z_ft):
    kind = p["kind"]
    caa = CurveArrArray()
    if kind == "box":
        pts = [
            [p["x1"], p["y1"]],
            [p["x2"], p["y1"]],
            [p["x2"], p["y2"]],
            [p["x1"], p["y2"]],
        ]
        caa.Append(loop_points(pts, z_ft))
        return caa
    if kind == "cylinder":
        caa.Append(loop_circle_axis(p, z_ft))
        return caa
    if kind == "polygon":
        caa.Append(loop_points(p["outer"], z_ft))
        for hole in p.get("holes", []):
            caa.Append(loop_from_descriptor(hole, z_ft))
        return caa
    if kind == "stadium":
        caa.Append(loop_stadium(p["cx"], p["cy"], p["rMinor"], p["halfStraight"], p["orientation"], z_ft))
        inner = p.get("innerHole")
        if inner is not None:
            caa.Append(loop_stadium(p["cx"], p["cy"], inner["rMinor"], inner["halfStraight"], p["orientation"], z_ft))
        return caa
    if kind == "arc_band":
        return build_arc_band_profile(p, z_ft)
    raise Exception("Primitiva no soportada: %s" % kind)


def configure_lod(element, lod):
    vis = FamilyElementVisibility(FamilyElementVisibilityType.Model)
    vis.IsShownInCoarse = bool(lod["coarse"])
    vis.IsShownInMedium = bool(lod["medium"])
    vis.IsShownInFine = bool(lod["fine"])
    vis.IsShownInTopBottom = bool(lod["plan"])
    vis.IsShownInFrontBack = True
    vis.IsShownInLeftRight = True
    element.SetVisibility(vis)


def build_symbolic_curve(sym, z_ft):
    kind = sym["kind"]
    if kind == "line":
        p1 = XYZ(m_ft(sym["x1"]), m_ft(sym["y1"]), z_ft)
        p2 = XYZ(m_ft(sym["x2"]), m_ft(sym["y2"]), z_ft)
        return Line.CreateBound(p1, p2)
    if kind == "arc":
        c = XYZ(m_ft(sym["cx"]), m_ft(sym["cy"]), z_ft)
        r = m_ft(sym["radius"])
        return Arc.Create(c, r, float(sym["angIni"]), float(sym["angFin"]), XYZ.BasisX, XYZ.BasisY)
    raise Exception("Linea simbolica no soportada: %s" % kind)


def configure_symbolic_visibility(element, lod):
    vis = FamilyElementVisibility(FamilyElementVisibilityType.ViewSpecific)
    vis.IsShownInCoarse = bool(lod.get("coarse", True))
    vis.IsShownInMedium = bool(lod.get("medium", True))
    vis.IsShownInFine = bool(lod.get("fine", True))
    element.SetVisibility(vis)


def ensure_parameter(fm, name, group_id, spec_id, is_instance):
    for fp in fm.Parameters:
        if fp.Definition.Name == name:
            return fp
    return fm.AddParameter(name, group_id, spec_id, is_instance)


def find_view_for_cut_vec(doc, cut_vec):
    preferred_types = (
        ViewType.FloorPlan,
        ViewType.Elevation,
        ViewType.Section,
        ViewType.CeilingPlan,
    )
    for vtype in preferred_types:
        for v in FilteredElementCollector(doc).OfClass(View):
            if v.IsTemplate or v.ViewType != vtype:
                continue
            try:
                vdir = v.ViewDirection
                if vdir is not None and abs(vdir.DotProduct(cut_vec)) > 0.99:
                    return v
            except Exception:
                continue
    return None


def create_strong_reference_plane(doc, name, bubble_end, free_end, cut_vec, view):
    if view is None:
        return None
    rp = doc.FamilyCreate.NewReferencePlane(bubble_end, free_end, cut_vec, view)
    if rp is None:
        return None
    rp.Name = name
    p_ref = rp.get_Parameter(BuiltInParameter.ELEM_REFERENCE_NAME)
    if p_ref is not None and not p_ref.IsReadOnly:
        p_ref.Set(RP_IS_REFERENCE_STRONG)
    return rp


def sync_envelope_reference_planes(doc, payload):
    bounds = payload.get("activeBounds") or payload.get("fullBounds")
    if not bounds or len(bounds) != 6:
        return 0

    min_x, max_x, min_y, max_y, min_z, max_z = [float(v) for v in bounds]
    if (max_x - min_x) < 0.003 or (max_y - min_y) < 0.003 or (max_z - min_z) < 0.003:
        return 0

    target_lower = set([n.lower() for n in ENVELOPE_REF_PLANE_NAMES])
    existing_ids = []
    for rp in FilteredElementCollector(doc).OfClass(ReferencePlane):
        try:
            rp_name = (rp.Name or "").strip().lower()
        except Exception:
            rp_name = ""
        if rp_name in target_lower:
            existing_ids.append(rp.Id)
    for eid in existing_ids:
        try:
            doc.Delete(eid)
        except Exception:
            pass

    pad_ft = m_ft(0.15)
    x1 = m_ft(min_x)
    x2 = m_ft(max_x)
    y1 = m_ft(min_y)
    y2 = m_ft(max_y)
    z2 = m_ft(max_z)
    cx = (x1 + x2) * 0.5
    cy = (y1 + y2) * 0.5

    front_side = payload.get("frontSideLabel", "-Y")
    if front_side == "+Y":
        y_front = y2
        y_back = y1
    else:
        y_front = y1
        y_back = y2

    created = 0
    plan_view = find_view_for_cut_vec(doc, XYZ.BasisZ)
    if plan_view is not None:
        specs_xy = (
            ("MG_Ref_Izquierda", XYZ(x1, y1 - pad_ft, 0.0), XYZ(x1, y2 + pad_ft, 0.0)),
            ("MG_Ref_Derecha", XYZ(x2, y1 - pad_ft, 0.0), XYZ(x2, y2 + pad_ft, 0.0)),
            ("MG_Ref_Frente", XYZ(x1 - pad_ft, y_front, 0.0), XYZ(x2 + pad_ft, y_front, 0.0)),
            ("MG_Ref_Fondo", XYZ(x1 - pad_ft, y_back, 0.0), XYZ(x2 + pad_ft, y_back, 0.0)),
        )
        for rp_name, p_bubble, p_free in specs_xy:
            if create_strong_reference_plane(doc, rp_name, p_bubble, p_free, XYZ.BasisZ, plan_view) is not None:
                created += 1

    elev_y_view = find_view_for_cut_vec(doc, XYZ.BasisY)
    if elev_y_view is not None:
        if (
            create_strong_reference_plane(
                doc,
                "MG_Ref_Superior",
                XYZ(x1 - pad_ft, cy, z2),
                XYZ(x2 + pad_ft, cy, z2),
                XYZ.BasisY,
                elev_y_view,
            )
            is not None
        ):
            created += 1
    else:
        elev_x_view = find_view_for_cut_vec(doc, XYZ.BasisX)
        if elev_x_view is not None:
            if (
                create_strong_reference_plane(
                    doc,
                    "MG_Ref_Superior",
                    XYZ(cx, y1 - pad_ft, z2),
                    XYZ(cx, y2 + pad_ft, z2),
                    XYZ.BasisX,
                    elev_x_view,
                )
                is not None
            ):
                created += 1

    return created


def get_active_revit_doc():
    uiapp = None
    try:
        uiapp = __revit__
    except NameError:
        uiapp = None

    if uiapp is None:
        try:
            from pyrevit import HOST_APP
            uiapp = HOST_APP.uiapp
        except Exception:
            uiapp = None

    if uiapp is None or uiapp.ActiveUIDocument is None:
        raise Exception(u"No se encontró un documento activo de Revit 2024-2027 (__revit__).")

    try:
        revit_ver = int(uiapp.Application.VersionNumber)
    except Exception:
        revit_ver = None

    if revit_ver is not None and revit_ver < 2024:
        raise Exception(
            u"MuebleGen requiere Revit 2024-2027 (API 64-bit SpecTypeId/GroupTypeId). Versión detectada: Revit %d."
            % revit_ver
        )

    return uiapp.ActiveUIDocument.Document


def main():
    doc = get_active_revit_doc()
    if not doc.IsFamilyDocument:
        TaskDialog.Show("MuebleGen", u"Abre una plantilla de Familia (.rft / .rfa) en Revit 2024-2027 antes de ejecutar el script.")
        return

    existing_forms = FilteredElementCollector(doc).OfClass(GenericForm).GetElementCount()
    if existing_forms > 0:
        res = TaskDialog.Show(
            "MuebleGen",
            u"Esta familia ya contiene %d elemento(s) GenericForm. ¿Deseas generar la nueva geometría encima?" % existing_forms,
            TaskDialogCommonButtons.Yes | TaskDialogCommonButtons.No,
        )
        if res != TaskDialogResult.Yes:
            return

    raw_json = base64.b64decode(PAYLOAD_B64).decode("utf-8")
    payload = json.loads(raw_json)

    t = Transaction(doc, u"MuebleGen: %s" % payload["typeName"])
    t.Start()

    current_prim_id = "<init>"
    current_prim_kind = "<none>"
    current_z_range = "0..0"

    try:
        bic_name = payload["category"]
        bic = getattr(BuiltInCategory, bic_name, None)
        if bic is not None:
            cat = Category.GetCategory(doc, bic)
            if cat is not None and doc.OwnerFamily.IsAppropriateCategoryId(cat.Id):
                doc.OwnerFamily.FamilyCategory = cat

        mat_map = {}
        for mspec in payload["materials"]:
            mat_map[mspec["id"]] = get_or_create_material(doc, mspec)

        fm = doc.FamilyManager
        desired_type_name = payload.get("typeName") or "Default"
        if fm.CurrentType is None:
            fm.NewType(desired_type_name)
        else:
            existing_type = None
            for ft in fm.Types:
                if ft.Name.lower() == desired_type_name.lower():
                    existing_type = ft
                    break
            if existing_type is not None:
                fm.CurrentType = existing_type
            else:
                try:
                    fm.RenameCurrentType(desired_type_name)
                except Exception:
                    fm.NewType(desired_type_name)

        fam_mat_params = {}
        for mspec in payload["materials"]:
            mat_param_name = mspec.get("paramName") or ("Mat_%s" % mspec["id"])
            p_mat_fam = ensure_parameter(
                fm,
                mat_param_name,
                GroupTypeId.Materials,
                SpecTypeId.Reference.Material,
                False,
            )
            fm.Set(p_mat_fam, mat_map[mspec["id"]])
            fam_mat_params[mspec["id"]] = p_mat_fam

        for ip in payload.get("infoParams", []):
            p_info = ensure_parameter(fm, ip["revitName"], GroupTypeId.IdentityData, SpecTypeId.Length, False)
            mm_int = int(round(float(ip["meters"]) * 1000.0))
            fm.SetFormula(p_info, "%d mm" % mm_int)

        fam_vis_params = {}
        for vp in payload.get("visibilityParams", []):
            p_vis = ensure_parameter(fm, vp["revitName"], GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, True)
            fm.Set(p_vis, 1 if vp["defaultValue"] else 0)
            fam_vis_params[vp["id"]] = p_vis

        for dp in payload.get("derivedParams", []):
            p_der = ensure_parameter(fm, dp["revitName"], GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, True)
            if dp.get("op") == "and" and dp.get("sourceRevitNames"):
                fm.SetFormula(p_der, "and(%s)" % ", ".join(dp["sourceRevitNames"]))
            else:
                fm.SetFormula(p_der, "not(%s)" % dp["sourceRevitName"])
            fam_vis_params[dp["id"]] = p_der

        sp_cache = {}
        subcat_cache = {}
        for prim in payload["primitives"]:
            current_prim_id = prim["id"]
            current_prim_kind = prim["kind"]
            current_z_range = "%.4f..%.4f" % (prim["zIni"], prim["zFin"])

            axis = prim.get("axis", "Z") if prim["kind"] == "cylinder" else "Z"
            if axis == "X":
                ini_m = float(prim.get("xIni", prim["cx"] - 0.1))
                fin_m = float(prim.get("xFin", prim["cx"] + 0.1))
            elif axis == "Y":
                ini_m = float(prim.get("yIni", prim["cy"] - 0.1))
                fin_m = float(prim.get("yFin", prim["cy"] + 0.1))
            else:
                ini_m = float(prim["zIni"])
                fin_m = float(prim["zFin"])

            sp, ini_ft = get_or_create_sketch_plane(doc, sp_cache, ini_m, axis)
            depth_ft = m_ft(fin_m) - ini_ft
            caa = build_profile(prim, ini_ft)
            ext = doc.FamilyCreate.NewExtrusion(True, caa, sp, depth_ft)

            p_mat = ext.get_Parameter(BuiltInParameter.MATERIAL_ID_PARAM)
            if p_mat is not None:
                mat_fp = fam_mat_params.get(prim["materialId"])
                if mat_fp is not None:
                    fm.AssociateElementParameterToFamilyParameter(p_mat, mat_fp)
                else:
                    p_mat.Set(mat_map[prim["materialId"]])

            subcat_name = prim.get("subcategory")
            if subcat_name:
                subcat = get_or_create_subcategory(doc, subcat_cache, subcat_name)
                if subcat is not None:
                    ext.Subcategory = subcat

            configure_lod(ext, prim["lod"])

            vis_id = prim.get("visibilityParamId")
            if vis_id and vis_id in fam_vis_params:
                p_is_vis = ext.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM)
                if p_is_vis is not None:
                    fm.AssociateElementParameterToFamilyParameter(p_is_vis, fam_vis_params[vis_id])

        sym_lines = payload.get("symbolicLines", [])
        for sym in sym_lines:
            current_prim_id = sym["id"]
            current_prim_kind = "symbolic_%s" % sym["kind"]
            z_m = float(sym.get("z", 0.0))
            current_z_range = "%.4f" % z_m

            sp, z_ft = get_or_create_sketch_plane(doc, sp_cache, z_m)
            geom_curve = build_symbolic_curve(sym, z_ft)
            sym_curve = doc.FamilyCreate.NewSymbolicCurve(geom_curve, sp)

            subcat_name = sym.get("subcategory")
            if subcat_name:
                subcat = get_or_create_subcategory(doc, subcat_cache, subcat_name)
                if subcat is not None:
                    gs = subcat.GetGraphicsStyle(GraphicsStyleType.Projection)
                    if gs is not None:
                        sym_curve.LineStyle = gs

            configure_symbolic_visibility(sym_curve, sym.get("lod") or {})

            vis_id = sym.get("visibilityParamId")
            if vis_id and vis_id in fam_vis_params:
                p_is_vis = sym_curve.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM)
                if p_is_vis is not None:
                    fm.AssociateElementParameterToFamilyParameter(p_is_vis, fam_vis_params[vis_id])

        current_prim_id = "<reference_planes>"
        current_prim_kind = "reference_plane"
        current_z_range = "envelope"
        ref_planes_count = sync_envelope_reference_planes(doc, payload)

        ident = payload.get("identity", {})
        p_desc = fm.get_Parameter(BuiltInParameter.ALL_MODEL_DESCRIPTION)
        if p_desc is not None and ident.get("description"):
            fm.Set(p_desc, ident["description"])
        p_comm = fm.get_Parameter(BuiltInParameter.ALL_MODEL_TYPE_COMMENTS)
        if p_comm is not None and ident.get("typeComments"):
            fm.Set(p_comm, ident["typeComments"])

        t.Commit()
        if len(sym_lines) > 0:
            TaskDialog.Show(
                "MuebleGen",
                u"Familia generada con éxito (%d sólidos, %d líneas simbólicas 2D, %d parámetros de material, %d planos de referencia fuertes)."
                % (len(payload["primitives"]), len(sym_lines), len(fam_mat_params), ref_planes_count),
            )
        else:
            TaskDialog.Show(
                "MuebleGen",
                u"Familia generada con éxito (%d sólidos, %d parámetros de material, %d planos de referencia fuertes)."
                % (len(payload["primitives"]), len(fam_mat_params), ref_planes_count),
            )
    except Exception as ex:
        t.RollBack()
        try:
            err_msg = unicode(ex)
        except Exception:
            err_msg = repr(ex)
        TaskDialog.Show(
            "MuebleGen Error",
            u"Fallo en primitiva '%s' (%s, Z=%s): %s" % (current_prim_id, current_prim_kind, current_z_range, err_msg),
        )
        raise


main()
`;
