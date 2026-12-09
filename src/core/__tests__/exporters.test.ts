import { describe, expect, it } from 'vitest';
import {
  estanteriaTemplate,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  listTemplates,
  ModelIR,
  mostradorCajaTemplate,
  ParamValue,
} from '../index';

function buildModelForTemplate(tplId: string, paramOverrides: Record<string, ParamValue> = {}) {
  const tpl = listTemplates().find((t) => t.id === tplId)!;
  const raw = {
    ...Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue])),
    ...paramOverrides,
  };
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats, tpl.defaultCategory);
}

function parseCsvRows(csv: string): string[][] {
  const clean = csv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

describe('Core optional CAD / BOM exporters (CSV, SVG, DXF)', () => {
  it('generates valid BOM CSV, 2D SVG, and R12 DXF for all registered templates', () => {
    for (const tpl of listTemplates()) {
      const model = buildModelForTemplate(tpl.id);

      const csv = exportBomCsv(model);
      expect(
        csv.startsWith(
          '\uFEFFrole,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3'
        )
      ).toBe(true);
      const dataRows = parseCsvRows(csv).slice(1);
      expect(dataRows.length).toBeGreaterThan(0);

      const svg = exportDrawingSvg(model);
      expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('PLANTA (XY)');
      expect(svg).toContain('ELEVACIÓN FRENTE (XZ)');
      expect(svg).toContain('</svg>');

      const dxf = exportCadDxf(model);
      expect(dxf).toContain('$ACADVER\n1\nAC1009');
      expect(dxf).toContain('SECTION\n2\nENTITIES');
      expect(dxf).toContain('3DFACE');
      expect(dxf.trimEnd().endsWith('0\nEOF')).toBe(true);
    }
  });

  it('groups identical carpentry parts, computes length/width/thickness, and separates hardware/fixtures', () => {
    const shelfModel = buildModelForTemplate(estanteriaTemplate.id, {
      Mostrar_Puertas_Inferiores: true,
    });
    const shelfCsv = exportBomCsv(shelfModel);
    const shelfRows = parseCsvRows(shelfCsv).slice(1);

    // 5 levels => 6 identical shelves (`repisa`)
    const repisaRow = shelfRows.find((r) => r[2] === 'repisa');
    expect(repisaRow).toBeDefined();
    expect(repisaRow![0]).toBe('panel');
    expect(repisaRow![1]).toBe('6');
    expect(Number(repisaRow![4])).toBe(1550);
    expect(Number(repisaRow![5])).toBe(344);
    expect(Number(repisaRow![6])).toBe(25);
    expect(Number(repisaRow![7])).toBeCloseTo(6 * 1.55 * 0.344, 4);

    // Side gables (`costado_izq` + `costado_der`) share normalized name & sorted dims (2000 x 344 x 25)
    const costadoRow = shelfRows.find((r) => r[2] === 'costado');
    expect(costadoRow).toBeDefined();
    expect(costadoRow![0]).toBe('panel');
    expect(costadoRow![1]).toBe('2');
    expect(Number(costadoRow![4])).toBe(2000);
    expect(Number(costadoRow![5])).toBe(344);
    expect(Number(costadoRow![6])).toBe(25);

    // Carpentry (`panel`, `trim`) appear before `hardware` / `fixture`
    const roleOrder = shelfRows.map((r) => r[0]);
    const lastPanelIdx = roleOrder.lastIndexOf('panel');
    const firstTrimIdx = roleOrder.indexOf('trim');
    const firstHardwareIdx = roleOrder.indexOf('hardware');
    expect(lastPanelIdx).toBeLessThan(firstTrimIdx);
    expect(firstTrimIdx).toBeLessThan(firstHardwareIdx);

    // Mostrador front slats (`liston_0..28`) group into 29 units
    const counterModel = buildModelForTemplate(mostradorCajaTemplate.id);
    const counterRows = parseCsvRows(exportBomCsv(counterModel)).slice(1);
    const listonRow = counterRows.find((r) => r[2] === 'liston');
    expect(listonRow).toBeDefined();
    expect(listonRow![0]).toBe('trim');
    expect(listonRow![1]).toBe('29');
    expect(Number(listonRow![4])).toBe(820);
    expect(Number(listonRow![5])).toBe(20);
    expect(Number(listonRow![6])).toBe(15);
  });

  it('preserves RFC 4180 CSV escaping for commas, quotes, and newlines', () => {
    const base = buildModelForTemplate(estanteriaTemplate.id);
    const specialModel: ModelIR = {
      ...base,
      materials: [
        {
          ...base.materials[0],
          revitName: 'Roble "Especial", 25mm\nLote A',
        },
        ...base.materials.slice(1),
      ],
      primitives: [
        {
          ...base.primitives[0],
          id: 'pieza, "principal"',
        },
      ],
    };

    const csv = exportBomCsv(specialModel);
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1][2]).toBe('pieza, "principal"');
    expect(rows[1][3]).toBe('Roble "Especial", 25mm\nLote A');
  });

  it('respects visibilityParamId and derivedParams toggles in optional exports', () => {
    const mats = Object.fromEntries(mostradorCajaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const baseRaw = Object.fromEntries(
      mostradorCajaTemplate.params.map((p) => [p.id, p.defaultValue])
    );

    const closedModel = mostradorCajaTemplate.buildModel(
      mostradorCajaTemplate.resolveParams({ ...baseRaw, Abrir_Gaveta_Dinero: false }).resolved,
      mats
    );
    const closedCsv = exportBomCsv(closedModel);
    expect(closedCsv).toContain('gaveta_frente_cerrada');
    expect(closedCsv).not.toContain('gaveta_bandeja_abierta');

    const openModel = mostradorCajaTemplate.buildModel(
      mostradorCajaTemplate.resolveParams({ ...baseRaw, Abrir_Gaveta_Dinero: true }).resolved,
      mats
    );
    const openCsv = exportBomCsv(openModel);
    expect(openCsv).not.toContain('gaveta_frente_cerrada');
    expect(openCsv).toContain('gaveta_bandeja_abierta');
  });

  it('draws 2D symbolic lines and swing arcs in dashed style for SVG and DXF plan views', () => {
    // 1. Estanteria with lower doors enabled -> door swing arcs + leaf lines
    const shelfOpen = buildModelForTemplate(estanteriaTemplate.id, {
      Mostrar_Puertas_Inferiores: true,
    });
    const shelfOpenSvg = exportDrawingSvg(shelfOpen);
    expect(shelfOpenSvg).toContain('<g id="plan-symbolic">');
    expect(shelfOpenSvg).toContain('stroke-dasharray="6 4"');
    expect(shelfOpenSvg).toContain('<line ');
    expect(shelfOpenSvg).toContain('<path d="M ');
    expect(shelfOpenSvg).toContain(' A ');

    const shelfOpenDxf = exportCadDxf(shelfOpen);
    expect(shelfOpenDxf).toContain('MG_SYM_Abatimiento_2D');
    expect(shelfOpenDxf).toContain('0\nLTYPE\n2\nDASHED');
    expect(shelfOpenDxf).toContain('0\nLINE\n8\nMG_SYM_Abatimiento_2D\n6\nDASHED');
    expect(shelfOpenDxf).toContain('0\nARC\n8\nMG_SYM_Abatimiento_2D\n6\nDASHED');

    // Estanteria with lower doors hidden -> no symbolic lines active
    const shelfClosed = buildModelForTemplate(estanteriaTemplate.id, {
      Mostrar_Puertas_Inferiores: false,
    });
    const shelfClosedSvg = exportDrawingSvg(shelfClosed);
    expect(shelfClosedSvg).not.toContain('<g id="plan-symbolic">');
    const shelfClosedDxf = exportCadDxf(shelfClosed);
    expect(shelfClosedDxf).not.toContain('0\nARC\n');

    // 2. Mostrador Caja -> cash drawer clearance projection
    const counter = buildModelForTemplate(mostradorCajaTemplate.id);
    const counterSvg = exportDrawingSvg(counter);
    expect(counterSvg).toContain('<g id="plan-symbolic">');
    expect(counterSvg).toContain('stroke-dasharray="6 4"');
    const counterDxf = exportCadDxf(counter);
    expect(counterDxf).toContain('MG_SYM_Proyeccion_2D');
    expect(counterDxf).toContain('0\nLINE\n8\nMG_SYM_Proyeccion_2D\n6\nDASHED');

    // 3. Lavamanos -> recessed lower cabinet projection respects Mostrar_Gabinete_Inferior
    const sinkWithCab = buildModelForTemplate('lavamanos', {
      Mostrar_Gabinete_Inferior: true,
    });
    expect(exportDrawingSvg(sinkWithCab)).toContain('<g id="plan-symbolic">');
    expect(exportCadDxf(sinkWithCab)).toContain('0\nLINE\n8\nMG_SYM_Proyeccion_2D');

    const sinkNoCab = buildModelForTemplate('lavamanos', {
      Mostrar_Gabinete_Inferior: false,
    });
    expect(exportDrawingSvg(sinkNoCab)).not.toContain('<g id="plan-symbolic">');
    expect(exportCadDxf(sinkNoCab)).not.toContain('0\nLINE\n');

    // 4. Cocina Modular, Closet Vestidor, Recepcion Curva -> SVG subcategory styling & BOM grouping
    const kitchen = buildModelForTemplate('cocina_modular', {
      Mostrar_Alacena_Superior: true,
    });
    const kitchenSvg = exportDrawingSvg(kitchen);
    expect(kitchenSvg).toContain('data-subcategory="Abatimiento_2D"');
    expect(kitchenSvg).toContain('data-subcategory="Proyeccion_2D"');

    const closet = buildModelForTemplate('closet_vestidor', {
      num_cuerpos: 3,
      num_cajones: 3,
      Abrir_Cajonera: false,
    });
    const closetRows = parseCsvRows(exportBomCsv(closet)).slice(1);
    const closedDrawerRow = closetRows.find((r) => r[2] === 'cajon_frente_cerrado');
    expect(closedDrawerRow).toBeDefined();
    expect(Number(closedDrawerRow![1])).toBe(9); // 3 bays * 3 drawers grouped together
    expect(exportDrawingSvg(closet)).toContain('<rect '); // horizontal X cylinder hanging rod in plan

    const reception = buildModelForTemplate('recepcion_curva', {
      Mostrar_Zocalo: true,
      Mostrar_Repisa_Atencion: true,
    });
    expect(exportDrawingSvg(reception)).toContain('data-subcategory="Proyeccion_2D"');
    expect(exportCadDxf(reception)).toContain('0\nARC\n8\nMG_SYM_Proyeccion_2D\n6\nDASHED');
  });

  it('neutralizes CSV formula prefixes and computes true volume for curved/holed primitives', () => {
    const base = buildModelForTemplate(estanteriaTemplate.id);
    const cylModel: ModelIR = {
      ...base,
      materials: [
        { ...base.materials[0], revitName: '=HYPERLINK("http://evil")' },
      ],
      primitives: [
        {
          kind: 'cylinder',
          id: '+tubo_1',
          cx: 0.5,
          cy: 0.5,
          radius: 0.1,
          zIni: 0,
          zFin: 1.0,
          materialId: base.materials[0].id,
          lod: base.primitives[0].lod,
        },
      ],
    };

    const rows = parseCsvRows(exportBomCsv(cylModel));
    expect(rows[1][2]).toBe("'+tubo");
    expect(rows[1][3]).toBe("'=HYPERLINK(\"http://evil\")");
    // True cylinder volume pi * 0.1^2 * 1.0 = 0.03142 (not 0.2 * 0.2 * 1.0 = 0.04)
    expect(Number(rows[1][8])).toBeCloseTo(Math.PI * 0.01, 4);

    // Closet horizontal X cylinder emits end caps in DXF
    const closetDxf = exportCadDxf(buildModelForTemplate('closet_vestidor'));
    expect(closetDxf).toContain('0\nPOLYLINE\n');
  });
});
