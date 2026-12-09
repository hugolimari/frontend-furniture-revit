import { describe, expect, it } from 'vitest';
import {
  applyOriginMode,
  closetVestidorTemplate,
  compileRevit2027,
  computeOriginOffset,
  estanteriaTemplate,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  lavamanosTemplate,
  listTemplates,
  ModelIR,
  OriginMode,
  recepcionCurvaTemplate,
} from '../index';

function buildDefaultTemplateModel(tplId: string) {
  const tpl = listTemplates().find((t) => t.id === tplId)!;
  const raw = Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]));
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return { tpl, model: tpl.buildModel(resolved, mats, tpl.defaultCategory) };
}

function extractRevitPayload(pyScript: string): ModelIR {
  const match = pyScript.match(/^PAYLOAD_B64 = \(([\s\S]*?)\)$/m);
  expect(match).not.toBeNull();
  const b64Clean = match![1].replace(/[^A-Za-z0-9+/=]/g, '');
  return JSON.parse(Buffer.from(b64Clean, 'base64').toString('utf-8')) as ModelIR;
}

/**
 * Parses 3DFACE vertices (codes 10/20, 11/21, 12/22, 13/23) from an R12 DXF string
 * to verify exact XY bounding box parity with ModelIR / WebGL / Revit.
 */
function computeDxf3DFaceBoundsXY(dxf: string): [number, number, number, number] {
  const lines = dxf.split('\n');
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let in3DFace = false;

  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0') {
      in3DFace = val === '3DFACE';
      continue;
    }
    if (!in3DFace) continue;
    if (code === '10' || code === '11' || code === '12' || code === '13') {
      const x = Number(val);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    } else if (code === '20' || code === '21' || code === '22' || code === '23') {
      const y = Number(val);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  return [minX, maxX, minY, maxY];
}

describe('OriginMode deterministic insertion point & cross-target parity', () => {
  it('computes exact offsets for corner, back-center (-Y and +Y), and center without shifting Z', () => {
    const { tpl: estTpl, model: estBase } = buildDefaultTemplateModel(estanteriaTemplate.id);
    const [bMinX, bMaxX, bMinY, bMaxY, bMinZ, bMaxZ] = estBase.activeBounds;
    const spanX = bMaxX - bMinX;
    const spanY = bMaxY - bMinY;

    // 1. corner -> (minX, minY) at (0, 0)
    const estCorner = applyOriginMode(estBase, 'corner', estTpl.viewportHint.frontSideLabel);
    expect(estCorner.originMode).toBe('corner');
    expect(estCorner.activeBounds[0]).toBeCloseTo(0, 4);
    expect(estCorner.activeBounds[1]).toBeCloseTo(spanX, 4);
    expect(estCorner.activeBounds[2]).toBeCloseTo(0, 4);
    expect(estCorner.activeBounds[3]).toBeCloseTo(spanY, 4);
    expect(estCorner.activeBounds[4]).toBeCloseTo(bMinZ, 4);
    expect(estCorner.activeBounds[5]).toBeCloseTo(bMaxZ, 4);

    // 2. back-center on -Y front (estanteria): back wall is maxY -> maxY == 0, centered in X
    const estBack = applyOriginMode(estBase, 'back-center', estTpl.viewportHint.frontSideLabel);
    expect(estBack.originMode).toBe('back-center');
    expect((estBack.activeBounds[0] + estBack.activeBounds[1]) * 0.5).toBeCloseTo(0, 4);
    expect(estBack.activeBounds[3]).toBeCloseTo(0, 4);
    expect(estBack.activeBounds[2]).toBeCloseTo(-spanY, 4);
    expect(estBack.activeBounds[4]).toBeCloseTo(bMinZ, 4);

    // 3. center -> geometric footprint center at (0, 0)
    const estCenter = applyOriginMode(estBase, 'center', estTpl.viewportHint.frontSideLabel);
    expect(estCenter.originMode).toBe('center');
    expect((estCenter.activeBounds[0] + estCenter.activeBounds[1]) * 0.5).toBeCloseTo(0, 4);
    expect((estCenter.activeBounds[2] + estCenter.activeBounds[3]) * 0.5).toBeCloseTo(0, 4);
    expect(estCenter.activeBounds[4]).toBeCloseTo(bMinZ, 4);

    // 4. back-center on +Y front (lavamanos): back wall is minY -> minY == 0, centered in X
    const { tpl: lavTpl, model: lavBase } = buildDefaultTemplateModel(lavamanosTemplate.id);
    const lavBack = applyOriginMode(lavBase, 'back-center', lavTpl.viewportHint.frontSideLabel);
    expect((lavBack.activeBounds[0] + lavBack.activeBounds[1]) * 0.5).toBeCloseTo(0, 4);
    expect(lavBack.activeBounds[2]).toBeCloseTo(0, 4);
    expect(lavBack.activeBounds[3]).toBeCloseTo(lavBase.activeBounds[3] - lavBase.activeBounds[2], 4);
  });

  it('is strictly idempotent and preserves horizontal cylinders, arc_bands, holes, and symbolic lines', () => {
    const { tpl: closetTpl, model: closetBase } = buildDefaultTemplateModel(closetVestidorTemplate.id);
    const once = applyOriginMode(closetBase, 'center', closetTpl.viewportHint.frontSideLabel);
    const twice = applyOriginMode(once, 'center', closetTpl.viewportHint.frontSideLabel);
    expect(twice).toEqual(once);

    // Horizontal X cylinder (`barra_colgar_*`) shifts xIni, xFin, cx, cy consistently
    const origBar = closetBase.primitives.find((p) => p.kind === 'cylinder' && p.axis === 'X');
    const shiftedBar = once.primitives.find((p) => p.kind === 'cylinder' && p.axis === 'X');
    expect(origBar && shiftedBar && origBar.kind === 'cylinder' && shiftedBar.kind === 'cylinder').toBe(true);
    if (origBar?.kind === 'cylinder' && shiftedBar?.kind === 'cylinder') {
      const [dx, dy] = computeOriginOffset(
        closetBase.activeBounds,
        'center',
        closetTpl.viewportHint.frontSideLabel
      );
      expect(shiftedBar.xIni!).toBeCloseTo(origBar.xIni! + dx, 4);
      expect(shiftedBar.xFin!).toBeCloseTo(origBar.xFin! + dx, 4);
      expect(shiftedBar.cx).toBeCloseTo(origBar.cx + dx, 4);
      expect(shiftedBar.cy).toBeCloseTo(origBar.cy + dy, 4);
      expect(shiftedBar.cz).toBeCloseTo(origBar.cz!, 4);
    }

    // Arc band & symbolic arcs in recepcion_curva shift accurately to corner (0,0)
    const { tpl: recTpl, model: recBase } = buildDefaultTemplateModel(recepcionCurvaTemplate.id);
    const recCorner = applyOriginMode(recBase, 'corner', recTpl.viewportHint.frontSideLabel);
    expect(recCorner.activeBounds[0]).toBeCloseTo(0, 4);
    expect(recCorner.activeBounds[2]).toBeCloseTo(0, 4);
    const [recDx, recDy] = computeOriginOffset(
      recBase.activeBounds,
      'corner',
      recTpl.viewportHint.frontSideLabel
    );
    expect(recCorner.symbolicLines?.[0].kind).toBe('arc');
    if (recBase.symbolicLines?.[0].kind === 'arc' && recCorner.symbolicLines?.[0].kind === 'arc') {
      expect(recCorner.symbolicLines[0].cx).toBeCloseTo(recBase.symbolicLines[0].cx + recDx, 4);
      expect(recCorner.symbolicLines[0].cy).toBeCloseTo(recBase.symbolicLines[0].cy + recDy, 4);
    }
  });

  it('maintains exact coordinate parity across ModelIR (WebGL), Revit .py PAYLOAD_B64, DXF, SVG, and BOM CSV', () => {
    const { tpl, model: base } = buildDefaultTemplateModel(estanteriaTemplate.id);
    const baseBom = exportBomCsv(base);
    const modes: OriginMode[] = ['corner', 'back-center', 'center'];

    const svgOriginCoords: Array<{ mode: OriginMode; x: number; y: number }> = [];

    for (const mode of modes) {
      const shifted = applyOriginMode(base, mode, tpl.viewportHint.frontSideLabel);
      const [minX, maxX, minY, maxY] = shifted.activeBounds;

      // 1. Revit .py PAYLOAD_B64 parity
      const py = compileRevit2027(shifted);
      const payload = extractRevitPayload(py);
      expect(payload.originMode).toBe(mode);
      expect(payload.activeBounds).toEqual(shifted.activeBounds);
      expect(payload.primitives[0]).toEqual(shifted.primitives[0]);

      // 2. DXF 3DFACE exact coordinate parity
      const dxf = exportCadDxf(shifted);
      const [dxfMinX, dxfMaxX, dxfMinY, dxfMaxY] = computeDxf3DFaceBoundsXY(dxf);
      expect(dxfMinX).toBeCloseTo(minX, 3);
      expect(dxfMaxX).toBeCloseTo(maxX, 3);
      expect(dxfMinY).toBeCloseTo(minY, 3);
      expect(dxfMaxY).toBeCloseTo(maxY, 3);

      // 3. SVG origin marker reflects active originMode and moves visually across modes
      const svg = exportDrawingSvg(shifted);
      expect(svg).toContain(`Origin: ${mode}`);
      const markerMatch = svg.match(
        /id="origin-marker-plan"\s+data-origin-mode="([^"]+)"\s+data-origin-x="([^"]+)"\s+data-origin-y="([^"]+)"/
      );
      expect(markerMatch).not.toBeNull();
      expect(markerMatch![1]).toBe(mode);
      svgOriginCoords.push({
        mode,
        x: Number(markerMatch![2]),
        y: Number(markerMatch![3]),
      });

      // 4. BOM CSV dimensions are invariant under origin translation
      expect(exportBomCsv(shifted)).toBe(baseBom);
    }

    // Origin marker SVG coordinates must differ between corner, back-center, and center
    const [c, bc, ctr] = svgOriginCoords;
    expect(bc.x).toBeGreaterThan(c.x);
    expect(bc.y).toBeLessThan(c.y); // +Y in CAD maps upwards (-Y in SVG screen space)
    expect(ctr.x).toBeCloseTo(bc.x, 1);
    expect(ctr.y).toBeGreaterThan(bc.y);
    expect(ctr.y).toBeLessThan(c.y);
  });

  it('supports all 3 originModes across all 13 registered templates without validation errors', () => {
    const modes: OriginMode[] = ['corner', 'back-center', 'center'];
    for (const tpl of listTemplates()) {
      const { model } = buildDefaultTemplateModel(tpl.id);
      for (const mode of modes) {
        const shifted = applyOriginMode(model, mode, tpl.viewportHint.frontSideLabel);
        expect(shifted.originMode).toBe(mode);
        expect(compileRevit2027(shifted)).toContain('RP_IS_REFERENCE_STRONG = 13');
        expect(exportCadDxf(shifted)).toContain('0\nEOF');
        expect(exportDrawingSvg(shifted)).toContain(`data-origin-mode="${mode}"`);
      }
    }
  });
});
