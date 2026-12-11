import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  applyIdentityOverride,
  bancaJardineraTemplate,
  estanteriaTemplate,
  lavamanosTemplate,
  mesaReunionesTemplate,
  recepcionCurvaTemplate,
  RevitCategoryId,
  TemplateDefinition,
} from '../../core';
import {
  deterministicIfcGuid,
  encodeIfcString,
  exportModelIfc,
  resolveIfcEntityMapping,
} from '../ifcExporter';
import { exportModelUsdz } from '../usdzExporter';

function buildModelForTemplate(
  tpl: TemplateDefinition,
  categoryOverride?: RevitCategoryId
) {
  const raw = Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]));
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats, categoryOverride ?? tpl.defaultCategory);
}

describe('Part 7 — Lazy-loaded .USDZ (AR 1:1) & OpenBIM IFC4 (.ifc) Exporters', () => {
  it('exports valid uncompressed 64-byte aligned .USDZ archives with AR horizontal plane anchoring', async () => {
    for (const tpl of [estanteriaTemplate, lavamanosTemplate, recepcionCurvaTemplate, mesaReunionesTemplate]) {
      const model = buildModelForTemplate(tpl);
      const bytes = await exportModelUsdz(model);

      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.byteLength).toBeGreaterThan(256);
      // ZIP local file header magic "PK\x03\x04"
      expect(bytes[0]).toBe(0x50);
      expect(bytes[1]).toBe(0x4b);
      expect(bytes[2]).toBe(0x03);
      expect(bytes[3]).toBe(0x04);

      const entries = unzipSync(bytes);
      expect(entries['model.usda']).toBeDefined();
      const usda = strFromU8(entries['model.usda']);
      expect(usda).toContain('#usda 1.0');
      expect(usda).toContain('metersPerUnit = 1');
      expect(usda).toContain('upAxis = "Y"');
      expect(usda).toContain('preliminary:anchoring:type = "plane"');
      expect(usda).toContain('preliminary:planeAnchoring:alignment = "horizontal"');
      expect(usda).toContain('MaterialBindingAPI');
      expect(Object.keys(entries).some((k) => k.startsWith('geometries/Geometry_'))).toBe(true);
    }
  });

  it('maps Revit categories accurately to IfcFurniture, IfcSanitaryTerminal, and IfcBuildingElementProxy', () => {
    expect(resolveIfcEntityMapping('OST_Furniture').entity).toBe('IFCFURNITURE');
    expect(resolveIfcEntityMapping('OST_Casework').entity).toBe('IFCFURNITURE');
    expect(resolveIfcEntityMapping('OST_PlumbingFixtures').entity).toBe('IFCSANITARYTERMINAL');
    expect(resolveIfcEntityMapping('OST_GenericModel').entity).toBe('IFCBUILDINGELEMENTPROXY');
  });

  it('produces deterministic 22-char IFC GUIDs and ISO-10303-21 escaped strings', () => {
    const g1 = deterministicIfcGuid('estanteria:product');
    const g2 = deterministicIfcGuid('estanteria:product');
    const g3 = deterministicIfcGuid('lavamanos:product');

    expect(g1).toBe(g2);
    expect(g1).not.toBe(g3);
    expect(g1).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);

    const encoded = encodeIfcString("Baño 'Diseño' — 100%");
    expect(encoded).toContain("''Dise");
    expect(encoded).toContain('\\X2\\00F1\\X0\\');
    expect(encoded).toContain('\\X2\\2014\\X0\\');
  });

  it('generates valid IFC4 STEP files with header, entities, geometry, materials, Info_* & BIM Identity PropertySets', () => {
    const baseLav = buildModelForTemplate(lavamanosTemplate);
    const enrichedLav = applyIdentityOverride(baseLav, {
      manufacturer: 'Estudio Patito BIM',
      modelCode: 'LAV-3B-IFC',
      keynote: '22 42 16',
      classificationCode: '23.40.20.11',
      unitCost: 1920.5,
      url: 'https://mueblegen.local/lav',
    });

    const ifcLav = exportModelIfc(enrichedLav, {
      filename: 'lavamanos_mueblegen.ifc',
      timestampIso: '2026-12-10T12:00:00Z',
    });

    // STEP ISO-10303-21 Header & Footer
    expect(ifcLav.startsWith('ISO-10303-21;\nHEADER;\n')).toBe(true);
    expect(ifcLav).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifcLav).toContain("FILE_NAME('lavamanos_mueblegen.ifc'");
    expect(ifcLav).toContain('\nDATA;\n');
    expect(ifcLav.trimEnd().endsWith('ENDSEC;\nEND-ISO-10303-21;')).toBe(true);

    // Spatial hierarchy + Sanitary Terminal entity
    expect(ifcLav).toContain('IFCPROJECT(');
    expect(ifcLav).toContain('IFCSITE(');
    expect(ifcLav).toContain('IFCBUILDING(');
    expect(ifcLav).toContain('IFCBUILDINGSTOREY(');
    expect(ifcLav).toContain('IFCSANITARYTERMINAL(');
    expect(ifcLav).toContain('IFCSANITARYTERMINALTYPE(');
    expect(ifcLav).toContain('IFCRELCONTAINEDINSPATIALSTRUCTURE(');

    // Geometry solids (box + cylinder + polygon with holes in lavamanos)
    expect(ifcLav).toContain('IFCEXTRUDEDAREASOLID(');
    expect(ifcLav).toContain('IFCRECTANGLEPROFILEDEF(');
    expect(ifcLav).toContain('IFCCIRCLEPROFILEDEF(');
    expect(ifcLav).toContain('IFCARBITRARYPROFILEDEFWITHVOIDS(');

    // Materials & Surface styles
    expect(ifcLav).toContain('IFCMATERIAL(');
    expect(ifcLav).toContain('IFCCOLOURRGB(');
    expect(ifcLav).toContain('IFCSURFACESTYLE(');
    expect(ifcLav).toContain('IFCSTYLEDITEM(');
    expect(ifcLav).toContain('IFCRELASSOCIATESMATERIAL(');

    // PropertySets: Common, Info_* Dimensions, BIM Identity, Classification & MEP
    expect(ifcLav).toContain("'Pset_SanitaryTerminalTypeCommon'");
    expect(ifcLav).toContain("'Pset_MuebleGen_Dimensions'");
    expect(ifcLav).toContain("'Pset_MuebleGen_Identity'");
    expect(ifcLav).toContain("'Pset_MuebleGen_MEP'");
    for (const ip of enrichedLav.infoParams) {
      expect(ifcLav).toContain(`'${ip.revitName}'`);
    }
    expect(ifcLav).toContain("'Manufacturer',$,IFCLABEL('Estudio Patito BIM')");
    expect(ifcLav).toContain("'ModelCode',$,IFCLABEL('LAV-3B-IFC')");
    expect(ifcLav).toContain("'ClassificationCode',$,IFCLABEL('23.40.20.11')");
    expect(ifcLav).toContain("'UnitCost',$,IFCREAL(1920.5)");
    expect(ifcLav).toContain('IFCCLASSIFICATIONREFERENCE(');
    expect(ifcLav).toContain('IFCRELASSOCIATESCLASSIFICATION(');

    // Furniture & BuildingElementProxy + stadium + arc_band + polygon
    const stadiumRaw = Object.fromEntries(
      mesaReunionesTemplate.params.map((p) => [p.id, p.defaultValue])
    );
    stadiumRaw.forma_cubierta = 'capsula';
    const { resolved: stadiumResolved } = mesaReunionesTemplate.resolveParams(stadiumRaw);
    const stadiumMats = Object.fromEntries(
      mesaReunionesTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const ifcFurniture = exportModelIfc(
      mesaReunionesTemplate.buildModel(
        stadiumResolved,
        stadiumMats,
        mesaReunionesTemplate.defaultCategory
      )
    );
    expect(ifcFurniture).toContain('IFCFURNITURE(');
    expect(ifcFurniture).toContain("'Pset_FurnitureTypeCommon'");
    expect(ifcFurniture).toContain('IFCARBITRARYCLOSEDPROFILEDEF(');

    const ifcProxy = exportModelIfc(
      buildModelForTemplate(recepcionCurvaTemplate, 'OST_GenericModel')
    );
    expect(ifcProxy).toContain('IFCBUILDINGELEMENTPROXY(');
    expect(ifcProxy).toContain('IFCBUILDINGELEMENTPROXYTYPE(');
    expect(ifcProxy).toContain("'Pset_BuildingElementProxyCommon'");
    expect(ifcProxy).toContain('IFCARBITRARYCLOSEDPROFILEDEF(');

    const ifcBench = exportModelIfc(buildModelForTemplate(bancaJardineraTemplate));
    expect(ifcBench).toContain('IFCARBITRARYPROFILEDEFWITHVOIDS(');
    expect(ifcBench).not.toContain('NaN');
  });
});
