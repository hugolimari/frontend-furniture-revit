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
LARGO_TOTAL_X       = 5.40     # 5.40 m de largo total (4.20 m mostrador + 1.20 m caja)
LARGO_MODULO_CAJA_X = 1.20     # 1.20 m de ancho del módulo de CAJA a la derecha
FONDO_MOSTRADOR_Y   = 0.80     # 0.80 m de profundidad general

# Alturas estándar de Caja de Restaurante
ALTURA_ATENCION     = 1.10     # 1.10 m en barra alta frontal y protector de caja
ALTURA_TRABAJO      = 0.90     # 0.90 m en mesón de servicio y módulo de caja
ALTURA_ESCRITORIO   = 0.78     # 0.78 m en bandeja de teclado / gaveta de cajero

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

def asignar_formula_segura(fam_mgr, param, formula_str):
    try:
        fam_mgr.SetFormula(param, formula_str)
    except Exception:
        fam_mgr.SetFormula(param, formula_str.replace(",", ";"))

def obtener_o_crear_material(doc, nombre, r, g, b, brillo=75, suavidad=60):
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

t = Transaction(doc, "Generar Mostrador y Caja Registradora de Restaurante 5.40x0.80m")
t.Start()

try:
    try:
        cat_mob = doc.Settings.Categories.get_Item(BuiltInCategory.OST_Furniture)
        if cat_mob:
            doc.OwnerFamily.FamilyCategory = cat_mob
    except Exception:
        pass

    mat_nogal    = obtener_o_crear_material(doc, "Madera Nogal Oscuro - Mostrador Caja", 68, 46, 34, 45, 60)
    mat_marmol   = obtener_o_crear_material(doc, "Mármol Negro Marquina - Cubierta Caja", 34, 37, 40, 120, 90)
    mat_laton    = obtener_o_crear_material(doc, "Latón Dorado Cepillado - Zócalo y Perfiles", 196, 164, 98, 110, 85)
    mat_pos_neg  = obtener_o_crear_material(doc, "Gris Antracita / Negro Mate - Equipo POS", 40, 43, 47, 55, 65)
    mat_pantalla = obtener_o_crear_material(doc, "Pantalla Táctil POS - Cristal Oscuro", 22, 34, 46, 115, 90)
    mat_acero    = obtener_o_crear_material(doc, "Stainless Steel - Matte/Satin", 198, 203, 208, 96, 75)
    mat_cuero    = obtener_o_crear_material(doc, "Cuero Cognac - Silla Cajero", 125, 68, 42, 40, 50)

    sp_base = SketchPlane.Create(doc, Plane.CreateByNormalAndOrigin(XYZ.BasisZ, XYZ.Zero))

    x0 = 0.00
    x_quiebre_izq = 0.80
    x_ini_caja    = LARGO_TOTAL_X - LARGO_MODULO_CAJA_X # 4.20 m
    x_div_caja    = x_ini_caja + 0.34                   # 4.54 m
    x_tot         = LARGO_TOTAL_X                       # 5.40 m

    y0    = 0.00
    y_med = FONDO_MOSTRADOR_Y / 2.0                     # 0.40 m
    y_tot = FONDO_MOSTRADOR_Y                           # 0.80 m

    try:
        for px, nom in [(x_ini_caja, "Inicio_Modulo_Caja_4.20m"), (x_div_caja, "Division_Interna_Caja"), (x_tot, "Largo_Total_5.40m")]:
            rp = doc.FamilyCreate.NewReferencePlane(XYZ(m_ft(px), 0, 0), XYZ(m_ft(px), m_ft(y_tot), 0), XYZ.BasisZ, doc.ActiveView)
            rp.Name = nom
        for py, nom in [(y0, "Borde_Interior_0.00m"), (y_med, "Eje_Medio_0.40m"), (y_tot, "Frente_Superior_0.80m")]:
            rp = doc.FamilyCreate.NewReferencePlane(XYZ(0, m_ft(py), 0), XYZ(m_ft(x_tot), m_ft(py), 0), XYZ.BasisZ, doc.ActiveView)
            rp.Name = nom
    except Exception:
        pass

    fm = doc.FamilyManager
    if fm.CurrentType is None:
        fm.NewType("Mostrador con Caja Registradora 5.40x0.80m (Módulo Caja 1.20m)")

    p_largo_tot  = agregar_parametro(fm, "Largo_Total_X", "length", False)
    p_largo_caja = agregar_parametro(fm, "Largo_Modulo_Caja_X", "length", False)
    p_fondo_y    = agregar_parametro(fm, "Profundidad_Mostrador_Y", "length", False)
    p_alt_most   = agregar_parametro(fm, "Altura_Mostrador_Atencion", "length", False)
    p_alt_trab   = agregar_parametro(fm, "Altura_Mesa_Trabajo", "length", False)

    p_abrir_gav  = agregar_parametro(fm, "Abrir_Gaveta_Dinero", "yesno", True)
    p_vis_silla  = agregar_parametro(fm, "Mostrar_Silla_Cajero", "yesno", True)
    p_vis_muro   = agregar_parametro(fm, "Mostrar_Tabique_Lateral_Rojo", "yesno", True)
    p_cerr_gav   = agregar_parametro(fm, "Vis_Gaveta_Cerrada", "yesno", True)

    fm.Set(p_largo_tot,  m_ft(LARGO_TOTAL_X))
    fm.Set(p_largo_caja, m_ft(LARGO_MODULO_CAJA_X))
    fm.Set(p_fondo_y,    m_ft(FONDO_MOSTRADOR_Y))
    fm.Set(p_alt_most,   m_ft(ALTURA_ATENCION))
    fm.Set(p_alt_trab,   m_ft(ALTURA_TRABAJO))

    fm.Set(p_abrir_gav, 0)
    fm.Set(p_vis_silla, 1)
    fm.Set(p_vis_muro,  1)

    asignar_formula_segura(fm, p_cerr_gav, "not(Abrir_Gaveta_Dinero)")

    zocalo_gen = crear_caja(doc, sp_base, x0 + 0.02, y0 + 0.02, x_tot - 0.02, y_tot - 0.02, 0.00, 0.08, mat_laton)
    configurar_lod(zocalo_gen, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=False)

    cuerpo_bajo_izq = crear_caja(doc, sp_base, x_quiebre_izq, y0, x_ini_caja, y_med, 0.08, ALTURA_TRABAJO - 0.04, mat_nogal)
    tope_bajo_izq   = crear_caja(doc, sp_base, x_quiebre_izq, y0, x_ini_caja, y_med, ALTURA_TRABAJO - 0.04, ALTURA_TRABAJO, mat_acero)
    configurar_lod(cuerpo_bajo_izq, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)
    configurar_lod(tope_bajo_izq, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    pts_barra_alta_izq = [
        XYZ(m_ft(x0),            m_ft(y0),    0),
        XYZ(m_ft(x_quiebre_izq), m_ft(y0),    0),
        XYZ(m_ft(x_quiebre_izq), m_ft(y_med), 0),
        XYZ(m_ft(x_ini_caja),    m_ft(y_med), 0),
        XYZ(m_ft(x_ini_caja),    m_ft(y_tot), 0),
        XYZ(m_ft(x0),            m_ft(y_tot), 0)
    ]
    perf_alta_izq = crear_poligono_cerrado(pts_barra_alta_izq)

    cuerpo_alto_izq = doc.FamilyCreate.NewExtrusion(True, perf_alta_izq, sp_base, m_ft(ALTURA_ATENCION - 0.05))
    cuerpo_alto_izq.StartOffset = m_ft(0.08)
    asignar_material(cuerpo_alto_izq, mat_nogal)

    canto_laton_izq = doc.FamilyCreate.NewExtrusion(True, perf_alta_izq, sp_base, m_ft(ALTURA_ATENCION - 0.035))
    canto_laton_izq.StartOffset = m_ft(ALTURA_ATENCION - 0.05)
    asignar_material(canto_laton_izq, mat_laton)

    tope_marmol_izq = doc.FamilyCreate.NewExtrusion(True, perf_alta_izq, sp_base, m_ft(ALTURA_ATENCION))
    tope_marmol_izq.StartOffset = m_ft(ALTURA_ATENCION - 0.035)
    asignar_material(tope_marmol_izq, mat_marmol)

    for ea in [cuerpo_alto_izq, canto_laton_izq, tope_marmol_izq]:
        configurar_lod(ea, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    n_listones = 28
    paso_l = (x_ini_caja - 0.10) / float(n_listones)
    for il in range(n_listones + 1):
        lx = 0.04 + il * paso_l
        liston = crear_caja(doc, sp_base, lx, y0 - 0.015, lx + 0.02, y0, 0.08, ALTURA_TRABAJO, mat_nogal)
        configurar_lod(liston, ver_bajo=False, ver_medio=True, ver_alto=True, ver_planta=True)

    esp_borde = 0.035
    borde_izq_c = crear_caja(doc, sp_base, x_ini_caja, y0, x_ini_caja + esp_borde, y_tot, 0.08, ALTURA_ATENCION, mat_marmol)
    borde_der_c = crear_caja(doc, sp_base, x_tot - esp_borde, y0, x_tot, y_tot, 0.08, ALTURA_ATENCION, mat_marmol)
    borde_sup_c = crear_caja(doc, sp_base, x_ini_caja + esp_borde, y_tot - esp_borde, x_tot - esp_borde, y_tot, 0.08, ALTURA_ATENCION, mat_marmol)
    for bc in [borde_izq_c, borde_der_c, borde_sup_c]:
        configurar_lod(bc, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    blq_lat_base = crear_caja(doc, sp_base, x_ini_caja + esp_borde, y0 + 0.02, x_div_caja, y_tot - esp_borde, 0.08, 0.91, mat_nogal)
    blq_lat_tope = crear_caja(doc, sp_base, x_ini_caja + esp_borde, y0, x_div_caja, y_tot - esp_borde, 0.91, 0.95, mat_marmol)
    div_vert_int = crear_caja(doc, sp_base, x_div_caja - 0.02, y0, x_div_caja, y_tot - esp_borde, 0.95, ALTURA_ATENCION - 0.08, mat_laton)
    for bl in [blq_lat_base, blq_lat_tope, div_vert_int]:
        configurar_lod(bl, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    base_cobro = crear_caja(doc, sp_base, x_div_caja, y_med, x_tot - esp_borde, y_tot - esp_borde, 0.08, 0.86, mat_nogal)
    tope_cobro = crear_caja(doc, sp_base, x_div_caja, y_med, x_tot - esp_borde, y_tot - esp_borde, 0.86, ALTURA_TRABAJO, mat_marmol)
    div_horiz  = crear_caja(doc, sp_base, x_div_caja, y_med - 0.015, x_tot - esp_borde, y_med + 0.015, ALTURA_TRABAJO, 0.98, mat_laton)
    for sc in [base_cobro, tope_cobro, div_horiz]:
        configurar_lod(sc, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    pos_x1, pos_x2 = x_div_caja + 0.08, x_tot - esp_borde - 0.08
    pos_y1, pos_y2 = y_med + 0.06, y_tot - esp_borde - 0.05
    base_pos = crear_caja(doc, sp_base, pos_x1, pos_y1, pos_x2, pos_y2, ALTURA_TRABAJO, ALTURA_TRABAJO + 0.03, mat_pos_neg)

    cx_pos = (pos_x1 + pos_x2) / 2.0 - 0.06
    cy_pos = (pos_y1 + pos_y2) / 2.0
    col_pos   = crear_caja(doc, sp_base, cx_pos - 0.04, cy_pos - 0.03, cx_pos + 0.04, cy_pos + 0.03, ALTURA_TRABAJO + 0.03, ALTURA_TRABAJO + 0.14, mat_pos_neg)
    carcasa_p = crear_caja(doc, sp_base, cx_pos - 0.19, cy_pos - 0.04, cx_pos + 0.19, cy_pos + 0.01, ALTURA_TRABAJO + 0.10, ALTURA_TRABAJO + 0.34, mat_pos_neg)
    display_p = crear_caja(doc, sp_base, cx_pos - 0.17, cy_pos - 0.045, cx_pos + 0.17, cy_pos - 0.04, ALTURA_TRABAJO + 0.12, ALTURA_TRABAJO + 0.32, mat_pantalla)
    visor_cli = crear_caja(doc, sp_base, cx_pos - 0.10, cy_pos + 0.01, cx_pos + 0.10, cy_pos + 0.035, ALTURA_TRABAJO + 0.22, ALTURA_TRABAJO + 0.30, mat_pos_neg)

    impresora = crear_caja(doc, sp_base, pos_x2 - 0.16, pos_y1 + 0.02, pos_x2 - 0.02, pos_y1 + 0.16, ALTURA_TRABAJO + 0.03, ALTURA_TRABAJO + 0.15, mat_pos_neg)
    ticket    = crear_caja(doc, sp_base, pos_x2 - 0.13, pos_y1 + 0.08, pos_x2 - 0.05, pos_y1 + 0.10, ALTURA_TRABAJO + 0.15, ALTURA_TRABAJO + 0.19, mat_acero)
    datafono  = crear_caja(doc, sp_base, pos_x2 - 0.12, pos_y2 - 0.10, pos_x2 - 0.03, pos_y2 - 0.01, ALTURA_TRABAJO + 0.03, ALTURA_TRABAJO + 0.09, mat_pos_neg)

    for epos in [base_pos, col_pos, carcasa_p, display_p, visor_cli, impresora, ticket, datafono]:
        configurar_lod(epos, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    esc_cajero = crear_caja(doc, sp_base, x_div_caja, y0, x_tot - esp_borde, y_med, ALTURA_ESCRITORIO - 0.04, ALTURA_ESCRITORIO, mat_nogal)
    configurar_lod(esc_cajero, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)

    gav_x1, gav_x2 = x_div_caja + 0.10, x_tot - esp_borde - 0.10
    gav_y1, gav_y2 = y0 + 0.04, y_med - 0.04
    carcasa_gav = crear_caja(doc, sp_base, gav_x1, gav_y1, gav_x2, gav_y2, ALTURA_ESCRITORIO, ALTURA_ESCRITORIO + 0.10, mat_pos_neg)
    frente_gav  = crear_caja(doc, sp_base, gav_x1 + 0.01, gav_y1 - 0.01, gav_x2 - 0.01, gav_y1, ALTURA_ESCRITORIO + 0.01, ALTURA_ESCRITORIO + 0.09, mat_acero)
    cerradura_g = crear_cilindro(doc, sp_base, (gav_x1 + gav_x2)/2.0, gav_y1 - 0.012, 0.012, ALTURA_ESCRITORIO + 0.04, ALTURA_ESCRITORIO + 0.06, mat_laton)

    for egav in [carcasa_gav, frente_gav, cerradura_g]:
        configurar_lod(egav, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)
    for egc in [frente_gav, cerradura_g]:
        fm.AssociateElementParameterToFamilyParameter(egc.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_cerr_gav)

    gav_abierta = crear_caja(doc, sp_base, gav_x1 + 0.015, gav_y1 - 0.26, gav_x2 - 0.015, gav_y1, ALTURA_ESCRITORIO + 0.01, ALTURA_ESCRITORIO + 0.085, mat_pos_neg)
    frente_ab   = crear_caja(doc, sp_base, gav_x1 + 0.01, gav_y1 - 0.275, gav_x2 - 0.01, gav_y1 - 0.26, ALTURA_ESCRITORIO + 0.01, ALTURA_ESCRITORIO + 0.09, mat_acero)
    div_billetes = []
    for ib in range(1, 4):
        bx_div = gav_x1 + 0.02 + ib * ((gav_x2 - gav_x1 - 0.04) / 4.0)
        div_b = crear_caja(doc, sp_base, bx_div, gav_y1 - 0.25, bx_div + 0.008, gav_y1 - 0.02, ALTURA_ESCRITORIO + 0.02, ALTURA_ESCRITORIO + 0.088, mat_acero)
        div_billetes.append(div_b)

    for ega in [gav_abierta, frente_ab] + div_billetes:
        configurar_lod(ega, ver_bajo=False, ver_medio=True, ver_alto=True, ver_planta=True)
        fm.AssociateElementParameterToFamilyParameter(ega.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_abrir_gav)

    muro_lat = crear_caja(doc, sp_base, x_tot - 0.08, -0.45, x_tot, y0, 0.00, ALTURA_ATENCION, mat_nogal)
    tope_lat = crear_caja(doc, sp_base, x_tot - 0.08, -0.45, x_tot, y0, ALTURA_ATENCION - 0.035, ALTURA_ATENCION, mat_marmol)
    for ml in [muro_lat, tope_lat]:
        configurar_lod(ml, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)
        fm.AssociateElementParameterToFamilyParameter(ml.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_vis_muro)

    cx_silla = (x_div_caja + x_tot - 0.08) / 2.0
    cy_silla = -0.32
    base_s   = crear_cilindro(doc, sp_base, cx_silla, cy_silla, 0.20, 0.00, 0.03, mat_laton)
    piston_s = crear_cilindro(doc, sp_base, cx_silla, cy_silla, 0.028, 0.03, 0.46, mat_pos_neg)
    aro_pies = crear_cilindro(doc, sp_base, cx_silla, cy_silla, 0.16, 0.18, 0.20, mat_laton)
    asiento  = crear_cilindro(doc, sp_base, cx_silla, cy_silla, 0.21, 0.46, 0.52, mat_cuero)

    c_s = XYZ(m_ft(cx_silla), m_ft(cy_silla), 0)
    arc_ext = Arc.Create(c_s, m_ft(0.22), math.pi * 1.15, math.pi * 1.85, XYZ.BasisX, XYZ.BasisY)
    arc_int = Arc.Create(c_s, m_ft(0.18), math.pi * 1.15, math.pi * 1.85, XYZ.BasisX, XYZ.BasisY)
    ca_r = CurveArray()
    ca_r.Append(arc_ext)
    ca_r.Append(Line.CreateBound(arc_ext.GetEndPoint(1), arc_int.GetEndPoint(1)))
    ca_r.Append(arc_int.CreateReversed())
    ca_r.Append(Line.CreateBound(arc_int.GetEndPoint(0), arc_ext.GetEndPoint(0)))
    caa_r = CurveArrArray()
    caa_r.Append(ca_r)
    respaldo = doc.FamilyCreate.NewExtrusion(True, caa_r, sp_base, m_ft(0.84))
    respaldo.StartOffset = m_ft(0.50)
    asignar_material(respaldo, mat_cuero)

    for es in [base_s, piston_s, aro_pies, asiento, respaldo]:
        configurar_lod(es, ver_bajo=True, ver_medio=True, ver_alto=True, ver_planta=True)
        fm.AssociateElementParameterToFamilyParameter(es.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), p_vis_silla)

    t.Commit()
    print("Mostrador y caja registradora de 5.40m x 0.80m creado con éxito.")

except Exception as e:
    t.RollBack()
    raise e
