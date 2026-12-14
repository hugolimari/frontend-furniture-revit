import { utf8ToBase64 } from '../compiler/compileRevit2027';
import { Language, OriginMode, RevitCategoryId, Vec3 } from '../types';
import { RoomEvaluationResult } from './analysis';
import { RoomBomConsolidation, RoomCuttingConsolidation } from './consolidation';
import { RoomExportBundlePaths, RoomExportPlan } from './naming';
import { RoomEnvelopeSpec, RoomSceneSpecV1, roundRoomMeters } from './schema';

export const ROOM_MANIFEST_SCHEMA_VERSION = 1 as const;

export interface RoomManifestInstanceEntry {
  index: number;
  code: string;
  instanceId: string;
  templateId: string;
  name: string;
  slug: string;
  familyName: string;
  typeName: string;
  category: RevitCategoryId;
  scriptPath: string;
  position: {
    x: number;
    y: number;
    z: number;
  };
  rotationDeg: number;
  originMode: OriginMode;
  dimensionsMeters: {
    width: number;
    depth: number;
    height: number;
  };
  hasCollision: boolean;
  hasCirculationIssue: boolean;
}

export interface RoomBundleManifestV1 {
  schemaVersion: typeof ROOM_MANIFEST_SCHEMA_VERSION;
  generator: 'KubicBIM';
  revitTarget: '2024-2027';
  room: {
    id: string;
    name: string;
    slug: string;
    minCirculationMeters: number;
    floorAreaM2: number;
    occupiedAreaM2: number;
    freeAreaM2: number;
    occupancyPct: number;
    isValid: boolean;
    collisionCount: number;
    circulationIssueCount: number;
  };
  envelope: {
    width: number;
    depth: number;
    ceilingHeight: number;
    wallThickness: number;
    walls: RoomEnvelopeSpec['walls'];
    openings: RoomEnvelopeSpec['openings'];
  };
  files: RoomExportBundlePaths & {
    familyScripts: string[];
  };
  instances: RoomManifestInstanceEntry[];
  skippedInstances: RoomExportPlan['skipped'];
  summary: {
    furnitureCount: number;
    totalBomPieces: number;
    totalBomAreaM2: number;
    totalSheets: number;
    overallYieldPct: number;
    edgeBandTotalGrossMeters: number;
    estimatedGrandTotal: number;
    currency: string;
  };
}

/**
 * Builds the deterministic `room_manifest.json` data structure for the room batch export.
 */
export function buildRoomManifestData(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan,
  bom?: RoomBomConsolidation,
  cutting?: RoomCuttingConsolidation
): RoomBundleManifestV1 {
  const instances: RoomManifestInstanceEntry[] = plan.items.map((item) => ({
    index: item.index,
    code: item.code,
    instanceId: item.instanceId,
    templateId: item.templateId,
    name: item.name,
    slug: item.slug,
    familyName: item.familyName,
    typeName: item.typeName,
    category: item.category,
    scriptPath: item.scriptPath,
    position: {
      x: roundRoomMeters(item.position[0]),
      y: roundRoomMeters(item.position[1]),
      z: roundRoomMeters(item.position[2]),
    },
    rotationDeg: item.rotationDeg,
    originMode: item.originMode,
    dimensionsMeters: {
      width: item.dimensionsMeters[0],
      depth: item.dimensionsMeters[1],
      height: item.dimensionsMeters[2],
    },
    hasCollision: item.hasCollision,
    hasCirculationIssue: item.hasCirculationIssue,
  }));

  return {
    schemaVersion: ROOM_MANIFEST_SCHEMA_VERSION,
    generator: 'KubicBIM',
    revitTarget: '2024-2027',
    room: {
      id: scene.id,
      name: scene.name,
      slug: plan.roomSlug,
      minCirculationMeters: scene.minCirculationMeters,
      floorAreaM2: evaluation.floorAreaM2,
      occupiedAreaM2: evaluation.occupiedAreaM2,
      freeAreaM2: evaluation.freeAreaM2,
      occupancyPct: evaluation.occupancyPct,
      isValid: evaluation.isValid,
      collisionCount: evaluation.collisions.length,
      circulationIssueCount: evaluation.circulationIssues.length,
    },
    envelope: {
      width: scene.envelope.width,
      depth: scene.envelope.depth,
      ceilingHeight: scene.envelope.ceilingHeight,
      wallThickness: scene.envelope.wallThickness,
      walls: scene.envelope.walls,
      openings: scene.envelope.openings,
    },
    files: {
      ...plan.paths,
      familyScripts: plan.items.map((i) => i.scriptPath),
    },
    instances,
    skippedInstances: plan.skipped,
    summary: {
      furnitureCount: plan.items.length,
      totalBomPieces: bom?.totalPieces ?? 0,
      totalBomAreaM2: bom ? Math.round(bom.totalAreaM2 * 10000) / 10000 : 0,
      totalSheets: cutting?.plan.totalSheets ?? 0,
      overallYieldPct: cutting?.plan.overallUtilizationPct ?? 0,
      edgeBandTotalGrossMeters: cutting?.plan.edgeBanding.totalGrossMeters ?? 0,
      estimatedGrandTotal: cutting?.estimate.grandTotal ?? 0,
      currency: cutting?.estimate.currency ?? 'USD',
    },
  };
}

/**
 * Serializes the room manifest to deterministic LF-normalized JSON.
 */
export function exportRoomManifestJson(manifest: RoomBundleManifestV1): string {
  return `${JSON.stringify(manifest, null, 2)}\n`.replace(/\r\n/g, '\n');
}

interface RevitMasterPayload {
  schemaVersion: number;
  roomId: string;
  roomName: string;
  roomSlug: string;
  envelope: {
    width: number;
    depth: number;
    ceilingHeight: number;
    wallThickness: number;
    walls: RoomEnvelopeSpec['walls'];
    wallSegments: Array<{
      id: string;
      wall: string;
      part: string;
      bounds: [number, number, number, number, number, number];
    }>;
  };
  instances: Array<{
    index: number;
    code: string;
    instanceId: string;
    templateId: string;
    name: string;
    familyName: string;
    typeName: string;
    category: RevitCategoryId;
    scriptPath: string;
    position: Vec3;
    rotationDeg: number;
    originMode: OriginMode;
  }>;
}

const REVIT_MASTER_PREFIX = `# -*- coding: utf-8 -*-
#! python2
from __future__ import division

"""
KubicBIM Room Master Assembler for Autodesk Revit 2024-2027 (pyRevit / IronPython 2.7).
Run this script inside an open Revit Project (.rvt) after loading or saving the generated
.rfa families from revit/families/*.py into a sibling folder named "rfa/".

Coordinates are encoded in SI meters (Z-up) and converted accurately to Revit internal feet
(1 ft = 0.3048 m). Each furniture family is placed at exact (x, y, z) and rotated around +Z
by rotationDeg.
"""

import base64
import json
import math
import os
import sys

if sys.version_info[0] != 2:
    raise Exception("Este script requiere el motor IronPython 2.7 (#! python2) dentro de pyRevit en Revit 2024-2027.")

from Autodesk.Revit.DB import (
    BuiltInParameter,
    ElementTransformUtils,
    Family,
    FamilySymbol,
    FilteredElementCollector,
    IFamilyLoadOptions,
    FamilySource,
    Level,
    Line,
    Transaction,
    Wall,
    WallType,
    XYZ,
)
from Autodesk.Revit.DB.Structure import StructuralType
from Autodesk.Revit.UI import TaskDialog

M_TO_FT = 1.0 / 0.3048
CREATE_ROOM_WALLS = True
`;

const REVIT_MASTER_BODY = `
class KubicFamilyLoadOptions(IFamilyLoadOptions):
    def OnFamilyFound(self, familyInUse, overwriteParameterValues):
        overwriteParameterValues.Value = True
        return True

    def OnSharedFamilyFound(self, sharedFamily, familyInUse, source, overwriteParameterValues):
        source.Value = FamilySource.Family
        overwriteParameterValues.Value = True
        return True


def m_ft(meters):
    return float(meters) * M_TO_FT


def get_base_level(doc):
    levels = list(FilteredElementCollector(doc).OfClass(Level))
    if not levels:
        raise Exception("El proyecto Revit activo no contiene ningun Level.")
    levels.sort(key=lambda lv: lv.Elevation)
    return levels[0]


def get_default_wall_type(doc):
    for wt in FilteredElementCollector(doc).OfClass(WallType):
        if wt.Kind.ToString() == "Basic":
            return wt
    all_types = list(FilteredElementCollector(doc).OfClass(WallType))
    return all_types[0] if all_types else None


def create_room_envelope_walls(doc, level, envelope):
    if not CREATE_ROOM_WALLS:
        return 0
    wall_type = get_default_wall_type(doc)
    if wall_type is None:
        return 0
    created = 0
    for seg in envelope.get("wallSegments", []):
        if seg.get("part") != "main":
            continue
        b = seg["bounds"]
        x1, x2, y1, y2, z1, z2 = [float(v) for v in b]
        height_ft = max(m_ft(0.2), m_ft(z2 - z1))
        dx = abs(x2 - x1)
        dy = abs(y2 - y1)
        if dx >= dy:
            ym = (y1 + y2) * 0.5
            p0 = XYZ(m_ft(x1), m_ft(ym), level.Elevation + m_ft(z1))
            p1 = XYZ(m_ft(x2), m_ft(ym), level.Elevation + m_ft(z1))
        else:
            xm = (x1 + x2) * 0.5
            p0 = XYZ(m_ft(xm), m_ft(y1), level.Elevation + m_ft(z1))
            p1 = XYZ(m_ft(xm), m_ft(y2), level.Elevation + m_ft(z1))
        if p0.DistanceTo(p1) < 0.05:
            continue
        curve = Line.CreateBound(p0, p1)
        Wall.Create(doc, curve, wall_type.Id, level.Id, height_ft, m_ft(z1), False, False)
        created += 1
    return created


def find_family_symbol(doc, family_name, type_name):
    target_fam = family_name.lower()
    target_type = type_name.lower()
    fallback_symbol = None
    for sym in FilteredElementCollector(doc).OfClass(FamilySymbol):
        try:
            fam_name = sym.Family.Name if sym.Family else ""
            sym_name = sym.Name or ""
        except Exception:
            continue
        if fam_name.lower() == target_fam and sym_name.lower() == target_type:
            return sym
        if fam_name.lower() == target_fam and fallback_symbol is None:
            fallback_symbol = sym
        if sym_name.lower() == target_type and fallback_symbol is None:
            fallback_symbol = sym
    return fallback_symbol


def try_load_rfa_from_folder(doc, rfa_dir, family_name):
    if not rfa_dir or not os.path.isdir(rfa_dir):
        return False
    candidates = [
        os.path.join(rfa_dir, family_name + ".rfa"),
        os.path.join(rfa_dir, family_name.lower() + ".rfa"),
    ]
    for path in candidates:
        if os.path.isfile(path):
            try:
                doc.LoadFamily(path, KubicFamilyLoadOptions())
                return True
            except Exception:
                return False
    return False


def set_instance_metadata(inst, item):
    try:
        mark_param = inst.get_Parameter(BuiltInParameter.ALL_MODEL_MARK)
        if mark_param and not mark_param.IsReadOnly:
            mark_param.Set(item["code"])
    except Exception:
        pass
    try:
        comments_param = inst.get_Parameter(BuiltInParameter.ALL_MODEL_INSTANCE_COMMENTS)
        if comments_param and not comments_param.IsReadOnly:
            comments_param.Set(u"{0} | {1} | template={2}".format(
                item["code"], item["name"], item["templateId"]
            ))
    except Exception:
        pass


def main():
    uidoc = __revit__.ActiveUIDocument
    if uidoc is None or uidoc.Document is None:
        TaskDialog.Show("KubicBIM Room Assembler", "Abre un proyecto Revit (.rvt) antes de ejecutar este script.")
        return

    doc = uidoc.Document
    if doc.IsFamilyDocument:
        TaskDialog.Show(
            "KubicBIM Room Assembler",
            "Este script maestro debe ejecutarse en un PROYECTO Revit (.rvt), no en el Editor de Familias (.rfa)."
        )
        return

    raw_json = base64.b64decode(ROOM_PAYLOAD_B64).decode("utf-8")
    payload = json.loads(raw_json)

    script_dir = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    rfa_dir = os.path.join(script_dir, "rfa")

    level = get_base_level(doc)
    placed_count = 0
    walls_count = 0
    missing = []

    t = Transaction(doc, "KubicBIM - Ensamblar Ambiente: " + payload["roomName"])
    t.Start()
    try:
        walls_count = create_room_envelope_walls(doc, level, payload["envelope"])

        for item in payload["instances"]:
            fam_name = item["familyName"]
            type_name = item["typeName"]
            sym = find_family_symbol(doc, fam_name, type_name)
            if sym is None:
                if try_load_rfa_from_folder(doc, rfa_dir, fam_name):
                    sym = find_family_symbol(doc, fam_name, type_name)

            if sym is None:
                missing.append(u"{0} ({1} -> {2})".format(item["code"], fam_name, item["scriptPath"]))
                continue

            if not sym.IsActive:
                sym.Activate()
                doc.Regenerate()

            pos = item["position"]
            pt = XYZ(m_ft(pos[0]), m_ft(pos[1]), level.Elevation + m_ft(pos[2]))
            inst = doc.Create.NewFamilyInstance(pt, sym, level, StructuralType.NonStructural)

            rot_deg = float(item.get("rotationDeg", 0.0))
            if abs(rot_deg) > 1e-4:
                axis = Line.CreateBound(pt, XYZ(pt.X, pt.Y, pt.Z + 1.0))
                ElementTransformUtils.RotateElement(doc, inst.Id, axis, math.radians(rot_deg))

            set_instance_metadata(inst, item)
            placed_count += 1

        t.Commit()
    except Exception:
        t.RollBack()
        raise

    summary_lines = [
        u"Ambiente: {0}".format(payload["roomName"]),
        u"Muros de referencia creados: {0}".format(walls_count),
        u"Muebles colocados: {0}/{1}".format(placed_count, len(payload["instances"])),
    ]
    if missing:
        summary_lines.append("")
        summary_lines.append(u"Familias pendientes de cargar (.rfa en revit/rfa/):")
        for m in missing:
            summary_lines.append(u"  - " + m)
    TaskDialog.Show("KubicBIM Room Assembler", "\\n".join(summary_lines))


if __name__ == "__main__":
    main()
`;

/**
 * Generates the self-contained Revit 2024-2027 IronPython 2.7 master assembly script
 * that places and rotates every furniture family in the room at exact (x, y, z, rotationDeg).
 */
export function compileRoomRevitMasterScript(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan
): string {
  const payload: RevitMasterPayload = {
    schemaVersion: ROOM_MANIFEST_SCHEMA_VERSION,
    roomId: scene.id,
    roomName: scene.name,
    roomSlug: plan.roomSlug,
    envelope: {
      width: scene.envelope.width,
      depth: scene.envelope.depth,
      ceilingHeight: scene.envelope.ceilingHeight,
      wallThickness: scene.envelope.wallThickness,
      walls: scene.envelope.walls,
      wallSegments: evaluation.wallBoxes.map((wb) => ({
        id: wb.id,
        wall: wb.wall,
        part: wb.part,
        bounds: wb.bounds,
      })),
    },
    instances: plan.items.map((item) => ({
      index: item.index,
      code: item.code,
      instanceId: item.instanceId,
      templateId: item.templateId,
      name: item.name,
      familyName: item.familyName,
      typeName: item.typeName,
      category: item.category,
      scriptPath: item.scriptPath,
      position: item.position,
      rotationDeg: item.rotationDeg,
      originMode: item.originMode,
    })),
  };

  const b64 = utf8ToBase64(JSON.stringify(payload));
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    chunks.push(`    "${b64.slice(i, i + 76)}"`);
  }

  const script = `${REVIT_MASTER_PREFIX}\nROOM_PAYLOAD_B64 = (\n${chunks.join('\n')}\n)\n${REVIT_MASTER_BODY}`;
  return script.replace(/\r\n/g, '\n');
}

/**
 * Generates a bilingual Markdown README describing the exported room package structure,
 * furniture coordinates table, consolidated production summary, and Revit 2024-2027 steps.
 */
export function exportRoomReadmeMd(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan,
  bom: RoomBomConsolidation,
  cutting: RoomCuttingConsolidation,
  language: Language = 'es'
): string {
  const isEs = language === 'es';
  const lines: string[] = [];

  lines.push(`# KubicBIM — ${scene.name}`);
  lines.push('');
  lines.push(
    isEs
      ? `Paquete de exportación integral generado 100 % offline desde **KubicBIM** (Compositor de Ambientes Multi-Mueble).`
      : `Complete room export bundle generated 100% offline from **KubicBIM** (Multi-Furniture Room Composer).`
  );
  lines.push('');

  lines.push(isEs ? '## 1. Resumen del Ambiente' : '## 1. Room Summary');
  lines.push('');
  lines.push(
    isEs
      ? `- **Dimensiones interiores (X × Y × Z):** ${scene.envelope.width.toFixed(2)} m × ${scene.envelope.depth.toFixed(2)} m × ${scene.envelope.ceilingHeight.toFixed(2)} m`
      : `- **Interior dimensions (X × Y × Z):** ${scene.envelope.width.toFixed(2)} m × ${scene.envelope.depth.toFixed(2)} m × ${scene.envelope.ceilingHeight.toFixed(2)} m`
  );
  lines.push(
    isEs
      ? `- **Superficie interior / Ocupación:** ${evaluation.floorAreaM2.toFixed(2)} m² (${evaluation.occupancyPct.toFixed(1)}% ocupado · ${evaluation.freeAreaM2.toFixed(2)} m² libre)`
      : `- **Interior floor area / Occupancy:** ${evaluation.floorAreaM2.toFixed(2)} m² (${evaluation.occupancyPct.toFixed(1)}% occupied · ${evaluation.freeAreaM2.toFixed(2)} m² free)`
  );
  lines.push(
    isEs
      ? `- **Validación espacial:** ${evaluation.isValid ? 'OK (sin colisiones ni obstrucciones)' : `${evaluation.collisions.length} colisión(es) · ${evaluation.circulationIssues.length} alerta(s) de circulación (< ${scene.minCirculationMeters.toFixed(2)} m)`}`
      : `- **Spatial validation:** ${evaluation.isValid ? 'OK (no collisions or clearance issues)' : `${evaluation.collisions.length} collision(s) · ${evaluation.circulationIssues.length} clearance alert(s) (< ${scene.minCirculationMeters.toFixed(2)} m)`}`
  );
  lines.push(
    isEs
      ? `- **Muebles exportados:** ${plan.items.length} · **Piezas BOM:** ${bom.totalPieces} · **Planchas optimizadas:** ${cutting.plan.totalSheets} (${cutting.plan.overallUtilizationPct.toFixed(1)}% aprovechamiento)`
      : `- **Exported furniture:** ${plan.items.length} · **BOM pieces:** ${bom.totalPieces} · **Optimized sheets:** ${cutting.plan.totalSheets} (${cutting.plan.overallUtilizationPct.toFixed(1)}% yield)`
  );
  lines.push(
    isEs
      ? `- **Presupuesto estimado consolidado:** ${cutting.estimate.currency} ${cutting.estimate.grandTotal.toFixed(2)}`
      : `- **Consolidated estimated budget:** ${cutting.estimate.currency} ${cutting.estimate.grandTotal.toFixed(2)}`
  );
  lines.push('');

  lines.push(isEs ? '## 2. Estructura del Paquete (.zip)' : '## 2. Package Structure (.zip)');
  lines.push('');
  lines.push('```text');
  lines.push(plan.paths.readme);
  lines.push(plan.paths.manifest);
  lines.push(plan.paths.revitMaster);
  for (const item of plan.items) {
    lines.push(item.scriptPath);
  }
  lines.push(plan.paths.sceneGlb);
  lines.push(plan.paths.sceneIfc);
  lines.push(plan.paths.planSvg);
  lines.push(plan.paths.sceneDxf);
  lines.push(plan.paths.bomCsv);
  lines.push(plan.paths.nestingCsv);
  lines.push(plan.paths.nestingSvg);
  lines.push('```');
  lines.push('');

  lines.push(isEs ? '## 3. Mobiliario y Coordenadas Exactas' : '## 3. Furniture & Exact Coordinates');
  lines.push('');
  lines.push(
    isEs
      ? '| Código | Nombre | Plantilla | Familia Revit | X (m) | Y (m) | Z (m) | Rot (°) | Script (.py) |'
      : '| Code | Name | Template | Revit Family | X (m) | Y (m) | Z (m) | Rot (°) | Script (.py) |'
  );
  lines.push('| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |');
  for (const item of plan.items) {
    lines.push(
      `| ${item.code} | ${item.name.replace(/\|/g, '/')} | \`${item.templateId}\` | \`${item.familyName}\` | ${item.position[0].toFixed(3)} | ${item.position[1].toFixed(3)} | ${item.position[2].toFixed(3)} | ${item.rotationDeg.toFixed(1)} | \`${item.scriptPath}\` |`
    );
  }
  lines.push('');

  lines.push(
    isEs
      ? '## 4. Flujo de Ensamblaje en Revit 2024–2027 (pyRevit)'
      : '## 4. Revit 2024–2027 Assembly Workflow (pyRevit)'
  );
  lines.push('');
  if (isEs) {
    lines.push('1. Descomprime este archivo `.zip` manteniendo la estructura de carpetas.');
    lines.push('2. Para cada mueble en `revit/families/*.py`: abre una plantilla `.rft` métrica en Revit 2024–2027, ejecuta el script con pyRevit (motor IronPython 2.7 `#! python2`) y guarda el archivo como `revit/rfa/<familyName>.rfa`.');
    lines.push('3. Abre tu proyecto arquitectónico `.rvt` en Revit 2024–2027 y ejecuta `revit/assemble_room_revit2027.py` con pyRevit.');
    lines.push('4. El script maestro crea los muros de referencia del ambiente, carga cada `.rfa` desde `revit/rfa/` y coloca/rota cada mueble en las coordenadas exactas `(X, Y, Z, Rot°)` del manifiesto.');
  } else {
    lines.push('1. Extract this `.zip` archive preserving its folder structure.');
    lines.push('2. For each furniture script in `revit/families/*.py`: open a metric `.rft` template in Revit 2024–2027, run the script via pyRevit (IronPython 2.7 `#! python2`), and save it as `revit/rfa/<familyName>.rfa`.');
    lines.push('3. Open your Revit Project (`.rvt`) in Revit 2024–2027 and run `revit/assemble_room_revit2027.py` via pyRevit.');
    lines.push('4. The master script builds reference room walls, loads each `.rfa` from `revit/rfa/`, and places/rotates every instance at its exact `(X, Y, Z, Rot°)` coordinates.');
  }
  lines.push('');

  return `${lines.join('\n')}\n`.replace(/\r\n/g, '\n');
}
