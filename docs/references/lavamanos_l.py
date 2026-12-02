# -*- coding: utf-8 -*-
import math
from Autodesk.Revit.DB import (
    Transaction, XYZ, Plane, SketchPlane, Line, Arc,
    CurveArray, CurveArrArray, Material, Color,
    FilteredElementCollector, BuiltInParameter, BuiltInCategory,
    FamilyElementVisibility, FamilyElementVisibilityType
)

doc = __revit__.ActiveUIDocument.Document

if not doc.IsFamilyDocument:
    raise Exception("Abre primero una plantilla de Familia (.rft / .rfa) antes de correr el script.")

# ==============================================================================
# CONFIGURACIÓN DE MEDIDAS DEL BOCETO (en metros)
# ==============================================================================
ANCHO_TOTAL_X = 1.40           # 1.40 m en la base inferior
LARGO_TOTAL_Y = 1.58           # 1.58 m en el lateral derecho
FONDO_BRAZO_INF_Y = 0.60       # 0.60 m de profundidad en el brazo izquierdo
ANCHO_BRAZO_DER_X = 0.60       # 0.60 m de ancho en el brazo superior derecho
ALTURA_TOTAL = 0.90            # 0.90 m de altura estándar de lavamanos

def m_ft(metros):
    return metros * 3.280839895013123

def agregar_parametro(fam_mgr, nombre, tipo_dato, es_instancia):
    p_existente = fam_mgr.get_Parameter(nombre)
    if p_existente is not None:
        return p_existente

    try:
        from Autodesk.Revit.DB import SpecTypeId, GroupTypeId
        mapa_spec = {
            "length": SpecTypeId.Length,
            "yesno": SpecTypeId.Boolean.YesNo,
            "int": SpecTypeId.Int.Integer
        }
        mapa_grupo = {
            "length": GroupTypeId.Geometry,
            "yesno": GroupTypeId.Visibility,
            "int": GroupTypeId.Geometry
        }
        return fam_mgr.AddParameter(nombre, mapa_grupo[tipo_dato], mapa_spec[tipo_dato], es_instancia)
    except ImportError:
        from Autodesk.Revit.DB import ParameterType, BuiltInParameterGroup
        mapa_spec = {
            "length": ParameterType.Length,
            "yesno": ParameterType.YesNo,
            "int": ParameterType.Integer
        }
        mapa_grupo = {
            "length": BuiltInParameterGroup.PG_GEOMETRY,
            "yesno": BuiltInParameterGroup.PG_VISIBILITY,
            "int": BuiltInParameterGroup.PG_GEOMETRY
        }
        return fam_mgr.AddParameter(nombre, mapa_grupo[tipo_dato], mapa_spec[tipo_dato], es_instancia)

def obtener_o_crear_material(doc, nombre, r, g, b, brillo=80, suavidad=70):
    for m in FilteredElementCollector(doc).OfClass(Material):
        if m.Name == nombre:
            return m.Id
    mat_id = Material.Create(doc, nombre)
    mat = doc.GetElement(mat_id)
    mat.Color = Color(r, g, b)
    mat.Shininess = brillo
    mat.Smoothness = suavidad
    return mat_id

def loop_puntos(puntos_xyz):
    ca = CurveArray()
    n = len(puntos_xyz)
    for i in range(n):
        p1 = puntos_xyz[i]
        p2 = puntos_xyz[(i + 1) % n]
        ca.Append(Line.CreateBound(p1, p2))
    return ca

def loop_circulo(cx, cy, radio):
    c = XYZ(m_ft(cx), m_ft(cy), 0)
    r = m_ft(radio)
    ca = CurveArray()
    ca.Append(Arc.Create(c, r, 0.0, math.pi, XYZ.BasisX, XYZ.BasisY))
    ca.Append(Arc.Create(c, r, math.pi, 2.0 * math.pi, XYZ.BasisX, XYZ.BasisY))
    return ca

def loop_ovalo(cx, cy, r_menor, semi_recto, orientacion="H"):
    """
    Crea un bucle ovalado cerrado exacto (dos arcos semicirculares unidos por dos líneas)
    para representar las 3 bachas ovaladas del boceto sin errores de tolerancia.
    """
    r = m_ft(r_menor)
    d = m_ft(semi_recto)
    ca = CurveArray()

    if orientacion == "H":
        # Ovalo alargado en X
        c_der = XYZ(m_ft(cx) + d, m_ft(cy), 0)
        c_izq = XYZ(m_ft(cx) - d, m_ft(cy), 0)
        arc_der = Arc.Create(c_der, r, -math.pi / 2.0, math.pi / 2.0, XYZ.BasisX, XYZ.BasisY)
        arc_izq = Arc.Create(c_izq, r, math.pi / 2.0, 3.0 * math.pi / 2.0, XYZ.BasisX, XYZ.BasisY)
        ca.Append(arc_der)
        ca.Append(Line.CreateBound(arc_der.GetEndPoint(1), arc_izq.GetEndPoint(0)))
        ca.Append(arc_izq)
        ca.Append(Line.CreateBound(arc_izq.GetEndPoint(1), arc_der.GetEndPoint(0)))
    else:
        # Ovalo alargado en Y
        c_sup = XYZ(m_ft(cx), m_ft(cy) + d, 0)
        c_inf = XYZ(m_ft(cx), m_ft(cy) - d, 0)
        arc_sup = Arc.Create(c_sup, r, 0.0, math.pi, XYZ.BasisX, XYZ.BasisY)
        arc_inf = Arc.Create(c_inf, r, math.pi, 2.0 * math.pi, XYZ.BasisX, XYZ.BasisY)
        ca.Append(arc_sup)
        ca.Append(Line.CreateBound(arc_sup.GetEndPoint(1), arc_inf.GetEndPoint(0)))
        ca.Append(arc_inf)
        ca.Append(Line.CreateBound(arc_inf.GetEndPoint(1), arc_sup.GetEndPoint(0)))
    return ca

def crear_poligono_cerrado(puntos_xyz):
    caa = CurveArrArray()
    caa.Append(loop_puntos(puntos_xyz))
    return caa

def configurar_lod(elemento, ver_bajo, ver_medio, ver_alto, ver_planta=True):
    vis = FamilyElementVisibility(FamilyElementVisibilityType.Model)
    vis.IsShownInCoarse = ver_bajo
    vis.IsShownInMedium = ver_medio
    vis.IsShownInFine = ver_alto
    vis.IsShownInTopBottom = ver_planta
    vis.IsShownInFrontBack = True
    vis.IsShownInLeftRight = True
    elemento.SetVisibility(vis)

def asignar_material(elemento, mat_id):
    p = elemento.get_Parameter(BuiltInParameter.MATERIAL_ID_PARAM)
    if p:
        p.Set(mat_id)

def crear_caja(doc, sp, x1, y1, x2, y2, z_ini, z_fin, mat_id):
    pts = [
        XYZ(m_ft(x1), m_ft(y1), 0),
        XYZ(m_ft(x2), m_ft(y1), 0),
        XYZ(m_ft(x2), m_ft(y2), 0),
        XYZ(m_ft(x1), m_ft(y2), 0)
    ]
    ext = doc.FamilyCreate.NewExtrusion(True, crear_poligono_cerrado(pts), sp, m_ft(z_fin))
    ext.StartOffset = m_ft(z_ini)
    asignar_material(ext, mat_id)
    return ext

def crear_cilindro(doc, sp, cx, cy, radio, z_ini, z_fin, mat_id):
    caa = CurveArrArray()
    caa.Append(loop_circulo(cx, cy, radio))
    ext = doc.FamilyCreate.NewExtrusion(True, caa, sp, m_ft(z_fin))
    ext.StartOffset = m_ft(z_ini)
    asignar_material(ext, mat_id)
    return ext

t = Transaction(doc, "Generar Lavamanos Público en L 1.40x1.58x0.90m")
t.Start()

try:
    # 1. CATEGORÍA Y MATERIALES ESTÁNDAR DE LAVAMANOS PÚBLICO
    try:
        cat_mob = doc.Settings.Categories.get_Item(BuiltInCategory.OST_Furniture)
        if cat_mob:
            doc.OwnerFamily.FamilyCategory = cat_mob
    except Exception:
        pass

    mat_mesada   = obtener_o_crear_material(doc, "Cuarzo / Piedra Gris Estándar - Encimera", 168, 172, 176, 85, 80)
    mat_porcelana = obtener_o_crear_material(doc, "Porcelana Sanitaria Blanca - Lavamanos", 245, 247, 250, 110, 90)
    mat_gabinete = obtener_o_crear_material(doc, "Gris Grafito / Melamina - Gabinete", 82, 86, 92, 45, 55)
    mat_cromo    = obtener_o_crear_material(doc, "Cromo / Acero Inoxidable - Grifería", 210, 215, 220, 115, 85)
    mat_oscuro   = obtener_o_crear_material(doc, "Gris Oscuro - Desagües y Zócalo", 50, 54, 58, 40, 40)

    sp_base = SketchPlane.Create(doc, Plane.CreateByNormalAndOrigin(XYZ.BasisZ, XYZ.Zero))

    # Coordenadas clave en X e Y según el boceto
    x0    = 0.00
    x_int = ANCHO_TOTAL_X - ANCHO_BRAZO_DER_X       # 0.80 m (1.40 - 0.60)
    x_tot = ANCHO_TOTAL_X                           # 1.40 m

    y0    = 0.00
    y_int = FONDO_BRAZO_INF_Y                       # 0.60 m
    y_tot = LARGO_TOTAL_Y                           # 1.58 m

    # Contorno en L de 6 vértices
    pts_contorno_l = [
        XYZ(m_ft(x0),    m_ft(y0),    0),
        XYZ(m_ft(x_tot), m_ft(y0),    0),
        XYZ(m_ft(x_tot), m_ft(y_tot), 0),
        XYZ(m_ft(x_int), m_ft(y_tot), 0),
        XYZ(m_ft(x_int), m_ft(y_int), 0),
        XYZ(m_ft(x0),    m_ft(y_int), 0)
    ]

    # 2. PLANOS DE REFERENCIA PRINCIPALES
    try:
        for px, nom in [(x_int, "Quiebre_Interior_X_0.80m"), (x_tot, "Ancho_Total_1.40m")]:
            rp = doc.FamilyCreate.NewReferencePlane(XYZ(m_ft(px), 0, 0), XYZ(m_ft(px), m_ft(y_tot), 0), XYZ.BasisZ, doc.ActiveView)
            rp.Name = nom
        for py, nom in [(y_int, "Quiebre_Interior_Y_0.60m"), (y_tot, "Largo_Total_1.58m")]:
            rp = doc.FamilyCreate.NewReferencePlane(XYZ(0, m_ft(py), 0), XYZ(m_ft(x_tot), m_ft(py), 0), XYZ.BasisZ, doc.ActiveView)
            rp.Name = nom
    except Exception:
        pass

    # 3. PARÁMETROS DE CONTROL
    fm = doc.FamilyManager
    if fm.CurrentType is None:
        fm.NewType("Lavamanos Público en L 1.40x1.58x0.90m (3 Bachas Ovaladas)")

    p_ancho_x = agregar_parametro(fm, "Ancho_Total_X", "length", False)
    p_largo_y = agregar_parametro(fm, "Largo_Total_Y", "length", False)
    p_fondo   = agregar_parametro(fm, "Profundidad_Meson", "length", False)
    p_altura  = agregar_parametro(fm, "Altura_Total", "length", False)

    p_vis_gabinete = agregar_parametro(fm, "Mostrar_Gabinete_Inferior", "yesno", True)
    p_vis_zocalo   = agregar_parametro(fm, "Mostrar_Zocalo_Superior_Muro", "yesno", True)

    fm.Set(p_ancho_x, m_ft(ANCHO_TOTAL_X))
    fm.Set(p_largo_y, m_ft(LARGO_TOTAL_Y))
    fm.Set(p_fondo,   m_ft(FONDO_BRAZO_INF_Y))
    fm.Set(p_altura,  m_ft(ALTURA_TOTAL))
    fm.Set(p_vis_gabinete, 1)
    fm.Set(p_vis_zocalo,   1)

    # ==========================================================================
    # 4. ENCIMERA CON FALDÓN FRONTAL (Z: 0.72 a 0.90 m) Y 3 PERFORACIONES OVALADAS
    # ==========================================================================
    datos_lavamanos = [
        (0.42, 0.34, "H", 0.42, 0.11), # Lavamanos 1 (brazo inferior, grifo abajo)
        (1.06, 0.80, "V", 1.29, 0.80), # Lavamanos 2 (brazo derecho medio, grifo a la derecha)
        (1.06, 1.30, "V", 1.29, 1.30)  # Lavamanos 3 (brazo derecho sup, grifo a la derecha)
    ]

    r_ov_int = 0.145 # Radio menor interior (29 cm de ancho libre)
    d_ov_int = 0.065 # Semitramo recto (42 cm de largo libre total)

    perf_encimera = CurveArrArray()
    perf_encimera.Append(loop_puntos(pts_contorno_l))
    for bx, by, ori, _, _ in datos_lavamanos:
        perf_encimera.Append(loop_ovalo(bx, by, r_ov_int, d_ov_int, ori))

    ext_encimera = doc.FamilyCreate.NewExtrusion(True, perf_encimera, sp_base, m_ft(ALTURA_TOTAL))
    ext_encimera.StartOffset = m_ft(0.76)
    asignar_material(ext_encimera, mat_mesada)
    configurar_lod(ext_encimera, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    # Zócalo sanitario contra muros inferior (Y = 0) y derecho (X = 1.40) (Z: 0.90 a 0.98 m)
    zoc_sur = crear_caja(doc, sp_base, x0, y0, x_tot, y0 + 0.02, ALTURA_TOTAL, ALTURA_TOTAL + 0.08, mat_mesada)
    zoc_der = crear_caja(doc, sp_base, x_tot - 0.02, y0 + 0.02, x_tot, y_tot, ALTURA_TOTAL, ALTURA_TOTAL + 0.08, mat_mesada)
    for zs in [zoc_sur, zoc_der]:
        configurar_lod(zs, ver_bajo=False, ver_medio=True, ver_alto=True, ver_planta=True)
        fm.AssociateElementParameterToFamilyParameter(zs.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_vis_zocalo)

    # ==========================================================================
    # 5. LAS 3 BACHAS OVALADAS DE PORCELANA Y SUS 3 GRIFERÍAS
    # ==========================================================================
    for bx, by, ori, gx, gy in datos_lavamanos:
        perf_pared_bacha = CurveArrArray()
        perf_pared_bacha.Append(loop_ovalo(bx, by, r_ov_int + 0.022, d_ov_int, ori))
        perf_pared_bacha.Append(loop_ovalo(bx, by, r_ov_int, d_ov_int, ori))

        pared_b = doc.FamilyCreate.NewExtrusion(True, perf_pared_bacha, sp_base, m_ft(ALTURA_TOTAL + 0.008))
        pared_b.StartOffset = m_ft(0.68)
        asignar_material(pared_b, mat_porcelana)
        configurar_lod(pared_b, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

        perf_fondo_bacha = CurveArrArray()
        perf_fondo_bacha.Append(loop_ovalo(bx, by, r_ov_int + 0.022, d_ov_int, ori))
        fondo_b = doc.FamilyCreate.NewExtrusion(True, perf_fondo_bacha, sp_base, m_ft(0.68))
        fondo_b.StartOffset = m_ft(0.66)
        asignar_material(fondo_b, mat_porcelana)
        configurar_lod(fondo_b, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

        desague = crear_cilindro(doc, sp_base, bx, by, 0.032, 0.68, 0.685, mat_oscuro)
        sifon   = crear_cilindro(doc, sp_base, bx, by, 0.022, 0.50, 0.66, mat_cromo)
        configurar_lod(desague, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)
        configurar_lod(sifon, ver_bajo=False, ver_medio=True, ver_alto=True, ver_planta=False)

        roseta_g  = crear_cilindro(doc, sp_base, gx, gy, 0.028, ALTURA_TOTAL, ALTURA_TOTAL + 0.012, mat_oscuro)
        cuerpo_g  = crear_cilindro(doc, sp_base, gx, gy, 0.020, ALTURA_TOTAL + 0.012, ALTURA_TOTAL + 0.14, mat_cromo)

        if ori == "H":
            pico_g = crear_caja(doc, sp_base, gx - 0.012, gy, gx + 0.012, gy + 0.13, ALTURA_TOTAL + 0.12, ALTURA_TOTAL + 0.145, mat_cromo)
        else:
            pico_g = crear_caja(doc, sp_base, gx - 0.13, gy - 0.012, gx, gy + 0.012, ALTURA_TOTAL + 0.12, ALTURA_TOTAL + 0.145, mat_cromo)

        for eg in [roseta_g, cuerpo_g, pico_g]:
            configurar_lod(eg, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    # ==========================================================================
    # 6. GABINETE INFERIOR RETRANQUEADO Y ZÓCALO (Z: 0.00 a 0.76 m)
    # ==========================================================================
    ret = 0.06
    pts_gabinete = [
        XYZ(m_ft(x0 + 0.02),  m_ft(y0),          0),
        XYZ(m_ft(x_tot),      m_ft(y0),          0),
        XYZ(m_ft(x_tot),      m_ft(y_tot - 0.02), 0),
        XYZ(m_ft(x_int + ret), m_ft(y_tot - 0.02), 0),
        XYZ(m_ft(x_int + ret), m_ft(y_int - ret),  0),
        XYZ(m_ft(x0 + 0.02),  m_ft(y_int - ret),  0)
    ]
    perf_gab = crear_poligono_cerrado(pts_gabinete)

    zocalo_inf = doc.FamilyCreate.NewExtrusion(True, perf_gab, sp_base, m_ft(0.10))
    zocalo_inf.StartOffset = m_ft(0.00)
    asignar_material(zocalo_inf, mat_oscuro)

    cuerpo_gab = doc.FamilyCreate.NewExtrusion(True, perf_gab, sp_base, m_ft(0.76))
    cuerpo_gab.StartOffset = m_ft(0.10)
    asignar_material(cuerpo_gab, mat_gabinete)

    for egab in [zocalo_inf, cuerpo_gab]:
        configurar_lod(egab, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=False)
        fm.AssociateElementParameterToFamilyParameter(egab.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_vis_gabinete)

    # 7. DATOS DE IDENTIDAD DEL TIPO
    p_desc = fm.get_Parameter(BuiltInParameter.ALL_MODEL_DESCRIPTION)
    if p_desc:
        fm.Set(p_desc, "Módulo de lavamanos público en L (1.40x1.58x0.90m) con 3 bachas ovaladas")
    p_comm = fm.get_Parameter(BuiltInParameter.ALL_MODEL_TYPE_COMMENTS)
    if p_comm:
        fm.Set(p_comm, "Encimera Gris Estándar + 3 Lavamanos Porcelana Blanca - Sin velo - Visible en Planta")

    t.Commit()
    print("Lavamanos público en L de 1.40m x 1.58m creado con éxito.")

except Exception as e:
    t.RollBack()
    raise e
