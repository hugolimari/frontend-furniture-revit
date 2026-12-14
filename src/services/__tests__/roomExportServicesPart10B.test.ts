// @vitest-environment jsdom
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildRoomExportPlan,
  compileCustomTemplate,
  createDefaultRoomScene,
  customCredenzaAlistonadaSpec,
  evaluateRoomScene,
  getTemplateById,
  RoomSceneSpecV1,
} from '../../core';
import { exportRoomIfc } from '../roomIfcExporter';
import { exportRoomGlb } from '../roomMeshExporter';
import { buildRoomExportBundle } from '../roomZipExporter';

function decodePythonBase64Const(script: string, constName: string): Record<string, unknown> {
  const re = new RegExp(`${constName}\\s*=\\s*\\(([\\s\\S]*?)\\)`);
  const match = script.match(re);
  expect(match, `Missing ${constName} in Python script`).not.toBeNull();
  const b64 = match![1].replace(/["\s]/g, '');
  const jsonText = Buffer.from(b64, 'base64').toString('utf-8');
  return JSON.parse(jsonText) as Record<string, unknown>;
}

describe('Part 10B — Room Unified GLB, OpenBIM IFC4 & Client-Side .ZIP Batch Export', () => {
  it('exports unified room 3D scene as valid binary .GLB with floor, walls, openings, and placed furniture', async () => {
    const scene = createDefaultRoomScene('office');
    const evaluation = evaluateRoomScene(scene);
    const glb = await exportRoomGlb(scene, evaluation);

    expect(glb.byteLength).toBeGreaterThan(256);
    const magic = new TextDecoder().decode(new Uint8Array(glb, 0, 4));
    expect(magic).toBe('glTF');

    // Inspect embedded JSON chunk in GLB header (bytes 12..16 = chunkLen, 16..20 = "JSON")
    const view = new DataView(glb);
    const jsonChunkLen = view.getUint32(12, true);
    const jsonChunkText = new TextDecoder().decode(new Uint8Array(glb, 20, jsonChunkLen));
    expect(jsonChunkText).toContain('Room_Floor');
    expect(jsonChunkText).toContain('Room_Walls');
    expect(jsonChunkText).toContain('Room_Openings');
    expect(jsonChunkText).toContain('Room_Furniture');
    expect(jsonChunkText).toContain('M01_librero_norte');
    expect(jsonChunkText).toContain('M02_escritorio_operativo');
  });

  it('exports unified room OpenBIM IFC4 (.ifc) with IFCSPACE, IFCSLAB, IFCWALL, IFCDOOR, IFCWINDOW, and exact rotated furniture placements', () => {
    const base = createDefaultRoomScene('kitchen');
    const scene: RoomSceneSpecV1 = {
      ...base,
      instances: [
        base.instances[0],
        {
          ...base.instances[1],
          position: [2.5, 1.8, 0],
          rotationDeg: 90,
        },
        {
          id: 'inst_lav_1',
          templateId: 'lavamanos',
          name: 'Lavamanos Auxiliar',
          position: [0.8, 2.0, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: {},
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene);
    const ifc = exportRoomIfc(scene, evaluation, {
      filename: 'cocina_test.ifc',
      timestampIso: '2026-12-14T12:00:00Z',
    });

    expect(ifc.startsWith('ISO-10303-21;\nHEADER;\n')).toBe(true);
    expect(ifc).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifc).toContain('END-ISO-10303-21;');
    expect(ifc).toContain('IFCSPACE(');
    expect(ifc).toContain('IFCSLAB(');
    expect(ifc).toContain('IFCWALL(');
    expect(ifc).toContain('IFCDOOR(');
    expect(ifc).toContain('IFCWINDOW(');
    expect(ifc).toContain('IFCFURNITURE(');
    expect(ifc).toContain('IFCSANITARYTERMINAL(');
    expect(ifc).toContain("'Pset_KubicBIM_Room'");
    expect(ifc).toContain("'Pset_KubicBIM_Placement'");
    // Exact rotated instance coordinates (2.5, 1.8, 0) and 90-deg RefDirection (0, 1, 0)
    expect(ifc).toContain('IFCCARTESIANPOINT((2.5,1.8,0.))');
    expect(ifc).toContain("IFCPROPERTYSINGLEVALUE('RotationDeg',$,IFCREAL(90.),$)");
  });

  it('packages a complete collision-free .zip bundle (unpacked & verified with fflate) including native + custom Part 9 templates', async () => {
    const customTemplate = compileCustomTemplate(customCredenzaAlistonadaSpec);
    const resolver = (id: string) =>
      id === customTemplate.id ? customTemplate : getTemplateById(id);

    const base = createDefaultRoomScene('office');
    const scene: RoomSceneSpecV1 = {
      ...base,
      name: 'Estudio Patito 10B',
      instances: [
        ...base.instances,
        {
          id: 'inst_dup_librero',
          templateId: 'estanteria',
          // Intentional duplicate name to prove collision-free ZIP packaging
          name: base.instances[0].name,
          position: [0.9, 2.1, 0],
          rotationDeg: 270,
          originMode: 'center',
          params: { ancho_total: 1.0, profundidad: 0.35, alto_total: 1.8 },
        },
        {
          id: 'inst_custom_1',
          templateId: customTemplate.id,
          name: 'Mueble Propio Estudio',
          position: [4.0, 3.1, 0],
          rotationDeg: 180,
          originMode: 'center',
          params: {},
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene, resolver);
    const plan = buildRoomExportPlan(scene, evaluation);
    const bundle = await buildRoomExportBundle({
      scene,
      evaluation,
      language: 'es',
      unitMode: 'm',
      timestampIso: '2026-12-14T12:00:00Z',
    });

    expect(bundle.filename).toBe('estudio_patito_10b_kubicbim_ambiente.zip');
    // ZIP magic bytes "PK\x03\x04"
    expect(bundle.zipBytes[0]).toBe(0x50);
    expect(bundle.zipBytes[1]).toBe(0x4b);
    expect(bundle.zipBytes[2]).toBe(0x03);
    expect(bundle.zipBytes[3]).toBe(0x04);

    // Unzip with fflate and inspect EVERY file
    const unzipped = unzipSync(bundle.zipBytes);
    const entryPaths = Object.keys(unzipped).sort();

    // Expected: README + manifest + master .py + 4 family .py + .glb + .ifc + .svg + .dxf + bom.csv + corte.csv + corte.svg = 14 files
    expect(entryPaths).toHaveLength(14);
    expect(new Set(entryPaths).size).toBe(14);

    // Core structure paths exist
    expect(unzipped[plan.paths.readme]).toBeDefined();
    expect(unzipped[plan.paths.manifest]).toBeDefined();
    expect(unzipped[plan.paths.revitMaster]).toBeDefined();
    expect(unzipped[plan.paths.sceneGlb]).toBeDefined();
    expect(unzipped[plan.paths.sceneIfc]).toBeDefined();
    expect(unzipped[plan.paths.planSvg]).toBeDefined();
    expect(unzipped[plan.paths.sceneDxf]).toBeDefined();
    expect(unzipped[plan.paths.bomCsv]).toBeDefined();
    expect(unzipped[plan.paths.nestingCsv]).toBeDefined();
    expect(unzipped[plan.paths.nestingSvg]).toBeDefined();

    // Verify room_manifest.json
    const manifest = JSON.parse(strFromU8(unzipped[plan.paths.manifest]));
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.instances).toHaveLength(4);

    // Verify master Revit .py payload matches manifest coordinates 1:1
    const masterPy = strFromU8(unzipped[plan.paths.revitMaster]);
    const masterPayload = decodePythonBase64Const(masterPy, 'ROOM_PAYLOAD_B64') as {
      instances: Array<{ code: string; position: [number, number, number]; rotationDeg: number }>;
    };
    expect(masterPayload.instances).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(masterPayload.instances[i].code).toBe(manifest.instances[i].code);
      expect(masterPayload.instances[i].position).toEqual([
        manifest.instances[i].position.x,
        manifest.instances[i].position.y,
        manifest.instances[i].position.z,
      ]);
      expect(masterPayload.instances[i].rotationDeg).toBe(manifest.instances[i].rotationDeg);
    }

    // Verify every individual furniture .py script has valid decodable PAYLOAD_B64 ModelIR
    for (const item of plan.items) {
      expect(unzipped[item.scriptPath]).toBeDefined();
      const pyText = strFromU8(unzipped[item.scriptPath]);
      expect(pyText).toContain('#! python2');
      const ir = decodePythonBase64Const(pyText, 'PAYLOAD_B64') as {
        templateId: string;
        typeName: string;
        primitives: unknown[];
      };
      expect(ir.templateId).toBe(item.templateId);
      expect(ir.typeName).toBe(item.typeName);
      expect(ir.primitives.length).toBeGreaterThan(0);
    }

    // Verify binary GLB inside zip
    const glbBytes = unzipped[plan.paths.sceneGlb];
    expect(new TextDecoder().decode(glbBytes.subarray(0, 4))).toBe('glTF');

    // Verify IFC4, SVG, DXF, BOM CSV, Cutting CSV & Cutting SVG inside zip
    const ifcText = strFromU8(unzipped[plan.paths.sceneIfc]);
    expect(ifcText).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifcText).toContain('IFCSPACE(');

    const svgText = strFromU8(unzipped[plan.paths.planSvg]);
    expect(svgText).toContain('<svg ');
    expect(svgText).toContain('data-furniture-count="4"');

    const dxfText = strFromU8(unzipped[plan.paths.sceneDxf]);
    expect(dxfText).toContain('AC1009');
    expect(dxfText.trimEnd().endsWith('EOF')).toBe(true);

    const bomCsv = strFromU8(unzipped[plan.paths.bomCsv]);
    expect(bomCsv).toContain('role,quantity,part_name,material');
    expect(bomCsv).toContain('ROOM_TOTAL');

    const nestingCsv = strFromU8(unzipped[plan.paths.nestingCsv]);
    expect(nestingCsv).toContain('CUT_PIECE');
    expect(nestingCsv).toContain('GRAND_TOTAL');

    const nestingSvg = strFromU8(unzipped[plan.paths.nestingSvg]);
    expect(nestingSvg).toContain('<svg ');
  });
});
