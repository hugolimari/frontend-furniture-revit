import {
  buildMaterialParamName,
  EdgeBandSpec,
  MaterialSpec,
  ParamDescriptor,
} from '../../types';
import {
  CUSTOM_TEMPLATE_SCHEMA_VERSION,
  CustomClampRule,
  CustomPartItem,
  CustomSymbolicLineItem,
  CustomTemplateSpecV1,
  NumericExpr,
} from '../schema';
import { validateCustomTemplateSpec } from '../validate';
import {
  hasModularDoors,
  MIN_BAY_CLEAR_METERS,
  ModularBayLeafNode,
  ModularBayNode,
  ModularBaySplitNode,
  ModularCabinetSpecV1,
  sanitizeModularBayTag,
  validateModularCabinetSpec,
} from './schema';

/** Linear lower bound `constMeters + boardCount * espesor_tablero`. */
interface LinearBound {
  constMeters: number;
  boardCount: number;
}

const EDGE_NONE: Partial<EdgeBandSpec> = {
  length1: null,
  length2: null,
  width1: null,
  width2: null,
};

const EDGE_ALL_2MM: Partial<EdgeBandSpec> = {
  length1: '2mm',
  length2: '2mm',
  width1: '2mm',
  width2: '2mm',
};

const EDGE_GABLE: Partial<EdgeBandSpec> = {
  length1: '2mm',
  length2: '0.45mm',
  width1: '0.45mm',
  width2: '0.45mm',
};

const EDGE_COUNTERTOP: Partial<EdgeBandSpec> = {
  length1: '2mm',
  length2: '0.45mm',
  width1: '2mm',
  width2: '2mm',
};

const EDGE_SHELF_OR_DIVIDER: Partial<EdgeBandSpec> = {
  length1: '2mm',
  length2: '0.45mm',
  width1: null,
  width2: null,
};

const EDGE_SEALED_ALL_045: Partial<EdgeBandSpec> = {
  length1: '0.45mm',
  length2: '0.45mm',
  width1: '0.45mm',
  width2: '0.45mm',
};

function fmtNum(n: number): string {
  const rounded = Math.round(n * 10000) / 10000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function addBounds(a: LinearBound, b: LinearBound): LinearBound {
  return {
    constMeters: a.constMeters + b.constMeters,
    boardCount: a.boardCount + b.boardCount,
  };
}

function scaleBound(b: LinearBound, factor: number): LinearBound {
  return {
    constMeters: b.constMeters * factor,
    boardCount: b.boardCount * factor,
  };
}

function maxBounds(a: LinearBound, b: LinearBound): LinearBound {
  return {
    constMeters: Math.max(a.constMeters, b.constMeters),
    boardCount: Math.max(a.boardCount, b.boardCount),
  };
}

function boundToExpr(b: LinearBound, extraConst = 0): string {
  const c = Math.ceil((b.constMeters + extraConst) * 10000) / 10000;
  const k = Math.ceil(b.boardCount * 10000) / 10000;
  if (k <= 0) return fmtNum(c);
  if (c <= 0) return k === 1 ? 'espesor_tablero' : `${fmtNum(k)} * espesor_tablero`;
  const boardTerm = k === 1 ? 'espesor_tablero' : `${fmtNum(k)} * espesor_tablero`;
  return `${fmtNum(c)} + ${boardTerm}`;
}

interface NodeMinRequirements {
  minWidth: LinearBound;
  minHeight: LinearBound;
}

function leafNeedsLocalBottom(leaf: ModularBayLeafNode, shellHasBottom: boolean): boolean {
  return !shellHasBottom && leaf.front.type !== 'open';
}

function computeLeafMinRequirements(
  leaf: ModularBayLeafNode,
  shellHasBottom: boolean
): NodeMinRequirements {
  let minWConst = MIN_BAY_CLEAR_METERS;
  if (leaf.front.type === 'doors') {
    minWConst = leaf.front.count === 2 ? 0.16 : 0.09;
  } else if (leaf.front.type === 'drawers') {
    minWConst = 0.1;
  }

  let minH: LinearBound = { constMeters: MIN_BAY_CLEAR_METERS, boardCount: 0 };

  if (leaf.shelvesCount > 0) {
    const shelfGapMin = leaf.hangingRail ? 0.12 : 0.025;
    minH = maxBounds(minH, {
      constMeters: (leaf.shelvesCount + 1) * shelfGapMin,
      boardCount: leaf.shelvesCount,
    });
  }

  if (leaf.hangingRail) {
    minH = maxBounds(minH, { constMeters: 0.18, boardCount: 0 });
  }

  if (leaf.front.type === 'drawers') {
    minH = maxBounds(minH, {
      constMeters: leaf.front.count * 0.045,
      boardCount: 0,
    });
  } else if (leaf.front.type === 'doors') {
    minH = maxBounds(minH, { constMeters: 0.09, boardCount: 0 });
  }

  if (leafNeedsLocalBottom(leaf, shellHasBottom)) {
    minH = addBounds(minH, { constMeters: 0, boardCount: 1 });
  }

  return {
    minWidth: { constMeters: minWConst, boardCount: 0 },
    minHeight: minH,
  };
}

function computeNodeMinRequirements(
  node: ModularBayNode,
  shellHasBottom: boolean,
  memo: Map<string, NodeMinRequirements>
): NodeMinRequirements {
  const existing = memo.get(node.id);
  if (existing) return existing;

  if (node.kind === 'leaf') {
    const req = computeLeafMinRequirements(node, shellHasBottom);
    memo.set(node.id, req);
    return req;
  }

  const childReqs = node.children.map((ch) =>
    computeNodeMinRequirements(ch, shellHasBottom, memo)
  );
  const n = node.children.length;
  const isH = node.axis === 'horizontal';

  // Cross-axis minimum is the maximum among all children
  let crossMin: LinearBound = { constMeters: MIN_BAY_CLEAR_METERS, boardCount: 0 };
  for (const r of childReqs) {
    crossMin = maxBounds(crossMin, isH ? r.minHeight : r.minWidth);
  }

  // Split-axis minimum accounts for (n - 1) dividers + fixed children + worst-case flex share
  let fixedBoundSum: LinearBound = { constMeters: 0, boardCount: 0 };
  let flexWeightSum = 0;
  let fixedMetersSum = 0;

  for (let i = 0; i < n; i++) {
    const ch = node.children[i];
    const sz = ch.sizing ?? { mode: 'flex', weight: 1 };
    const reqAxis = isH ? childReqs[i].minWidth : childReqs[i].minHeight;
    if (sz.mode === 'fixed') {
      fixedMetersSum += sz.meters;
      fixedBoundSum = addBounds(
        fixedBoundSum,
        maxBounds({ constMeters: sz.meters, boardCount: 0 }, reqAxis)
      );
    } else {
      flexWeightSum += sz.weight;
    }
  }

  let splitMin: LinearBound;
  if (flexWeightSum > 0) {
    let remMin: LinearBound = { constMeters: 0, boardCount: 0 };
    for (let i = 0; i < n; i++) {
      const ch = node.children[i];
      const sz = ch.sizing ?? { mode: 'flex', weight: 1 };
      if (sz.mode === 'flex') {
        const reqAxis = isH ? childReqs[i].minWidth : childReqs[i].minHeight;
        const neededRem = scaleBound(reqAxis, flexWeightSum / sz.weight);
        remMin = maxBounds(remMin, neededRem);
      }
    }
    splitMin = addBounds(
      { constMeters: 0, boardCount: n - 1 },
      addBounds(fixedBoundSum, remMin)
    );
  } else {
    // All children are fixed -> proportional scaling fallback when stretched
    let spanMin: LinearBound = { constMeters: 0, boardCount: 0 };
    for (let i = 0; i < n; i++) {
      const ch = node.children[i];
      const sz = ch.sizing ?? { mode: 'fixed', meters: MIN_BAY_CLEAR_METERS };
      const m = sz.mode === 'fixed' ? sz.meters : MIN_BAY_CLEAR_METERS;
      const ratio = fixedMetersSum > 0 ? m / fixedMetersSum : 1 / n;
      const reqAxis = isH ? childReqs[i].minWidth : childReqs[i].minHeight;
      spanMin = maxBounds(spanMin, scaleBound(reqAxis, 1 / ratio));
    }
    splitMin = addBounds({ constMeters: 0, boardCount: n - 1 }, spanMin);
  }

  const result: NodeMinRequirements = isH
    ? { minWidth: splitMin, minHeight: crossMin }
    : { minWidth: crossMin, minHeight: splitMin };

  memo.set(node.id, result);
  return result;
}

function formatFixedSizeExpr(fixedMeters: number, reqAxis: LinearBound): string {
  if (reqAxis.boardCount <= 0) {
    return fmtNum(Math.max(fixedMeters, reqAxis.constMeters));
  }
  const reqExpr = boundToExpr(reqAxis);
  return `max(${fmtNum(fixedMeters)}, ${reqExpr})`;
}

interface CompileContext {
  modular: ModularCabinetSpecV1;
  shellHasBottom: boolean;
  variables: Record<string, NumericExpr>;
  parts: CustomPartItem[];
  symbolicLines: CustomSymbolicLineItem[];
  reqMemo: Map<string, NodeMinRequirements>;
  usedTags: Set<string>;
}

function allocBayTag(ctx: CompileContext, bayId: string): string {
  const base = sanitizeModularBayTag(bayId);
  if (!ctx.usedTags.has(base)) {
    ctx.usedTags.add(base);
    return base;
  }
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}_${i}`;
    if (!ctx.usedTags.has(candidate)) {
      ctx.usedTags.add(candidate);
      return candidate;
    }
  }
  const fallback = `${base}_x`;
  ctx.usedTags.add(fallback);
  return fallback;
}

function compileLeafBay(
  ctx: CompileContext,
  leaf: ModularBayLeafNode,
  tag: string,
  x1Var: string,
  x2Var: string,
  z1Var: string,
  z2Var: string
): void {
  const isInsetDoor = leaf.front.type === 'doors' && leaf.front.style === 'Inset';
  const shelfFrontY: NumericExpr = isInsetDoor
    ? 'max(0.02, espesor_tablero + 0.006)'
    : 0.02;

  let effZ1 = z1Var;
  if (leafNeedsLocalBottom(leaf, ctx.shellHasBottom)) {
    const localZ1Var = `z1_loc_${tag}`;
    ctx.variables[localZ1Var] = `${z1Var} + espesor_tablero`;
    ctx.parts.push({
      kind: 'box',
      id: `base_vano__${tag}`,
      materialId: 'casco',
      partRole: 'panel',
      subcategory: 'Estructura',
      edgeBanding: EDGE_SHELF_OR_DIVIDER,
      x1: x1Var,
      y1: 0,
      x2: x2Var,
      y2: 'y_int_fin',
      zIni: z1Var,
      zFin: localZ1Var,
    });
    effZ1 = localZ1Var;
  }

  // 1. Interior shelves (via CustomPartRepeatBlock)
  if (leaf.shelvesCount > 0) {
    const n = leaf.shelvesCount;
    const gapVar = `rep_gap_${tag}`;
    ctx.variables[gapVar] = `((${z2Var} - ${effZ1}) - ${n} * espesor_tablero) / ${n + 1}`;
    ctx.parts.push({
      kind: 'repeat',
      id: `repisas__${tag}`,
      repeat: {
        varName: 'z_rep',
        indexVarName: 'i_rep',
        countExpr: n,
        startExpr: `${effZ1} + ${gapVar}`,
        stepExpr: `${gapVar} + espesor_tablero`,
      },
      parts: [
        {
          kind: 'box',
          id: `repisa__${tag}__\${i_rep + 1}`,
          materialId: 'casco',
          partRole: 'panel',
          subcategory: 'Repisas',
          edgeBanding: EDGE_SHELF_OR_DIVIDER,
          x1: x1Var,
          y1: shelfFrontY,
          x2: x2Var,
          y2: 'y_int_fin',
          zIni: 'z_rep',
          zFin: 'z_rep + espesor_tablero',
        },
      ],
    });
  }

  // 2. Hanging rail (horizontal X cylinder + 2 vertical drop supports)
  if (leaf.hangingRail) {
    const rodCzVar = `rod_cz_${tag}`;
    const rodCyVar = `rod_cy_${tag}`;
    const supOffVar = `rod_sup_${tag}`;
    ctx.variables[rodCzVar] = `${z2Var} - 0.065`;
    ctx.variables[rodCyVar] = `(${shelfFrontY} + y_int_fin) * 0.5`;
    ctx.variables[supOffVar] = `min(0.05, (${x2Var} - ${x1Var}) * 0.15)`;

    ctx.parts.push(
      {
        kind: 'cylinder',
        id: `soporte_tubo_izq__${tag}`,
        materialId: 'herrajes',
        partRole: 'hardware',
        subcategory: 'Herrajes',
        lod: { coarse: false, medium: true, fine: true, plan: false },
        cx: `${x1Var} + ${supOffVar}`,
        cy: rodCyVar,
        radius: 0.007,
        zIni: rodCzVar,
        zFin: z2Var,
      },
      {
        kind: 'cylinder',
        id: `soporte_tubo_der__${tag}`,
        materialId: 'herrajes',
        partRole: 'hardware',
        subcategory: 'Herrajes',
        lod: { coarse: false, medium: true, fine: true, plan: false },
        cx: `${x2Var} - ${supOffVar}`,
        cy: rodCyVar,
        radius: 0.007,
        zIni: rodCzVar,
        zFin: z2Var,
      },
      {
        kind: 'cylinder',
        id: `tubo_colgador__${tag}`,
        axis: 'X',
        materialId: 'herrajes',
        partRole: 'hardware',
        subcategory: 'Herrajes',
        lod: { coarse: true, medium: true, fine: true, plan: false },
        cx: `(${x1Var} + ${x2Var}) * 0.5`,
        cy: rodCyVar,
        cz: rodCzVar,
        xIni: `${x1Var} + 0.004`,
        xFin: `${x2Var} - 0.004`,
        radius: 0.012,
        zIni: `${rodCzVar} - 0.012`,
        zFin: `${rodCzVar} + 0.012`,
      }
    );
  }

  // 3. Front treatment: open | doors | drawers
  if (leaf.front.type === 'doors') {
    const style = leaf.front.style ?? 'Overlay';
    const isInset = style === 'Inset';
    const dx1Var = `p_x1_${tag}`;
    const dx2Var = `p_x2_${tag}`;
    const dz1Var = `p_z1_${tag}`;
    const dz2Var = `p_z2_${tag}`;
    const hMidZVar = `p_hz_${tag}`;
    const hHalfVar = `p_hh_${tag}`;

    if (isInset) {
      ctx.variables[dx1Var] = `${x1Var} + 0.002`;
      ctx.variables[dx2Var] = `${x2Var} - 0.002`;
      ctx.variables[dz1Var] = `${effZ1} + 0.002`;
      ctx.variables[dz2Var] = `${z2Var} - 0.002`;
    } else {
      ctx.variables[dx1Var] = `${x1Var} - ov_frente`;
      ctx.variables[dx2Var] = `${x2Var} + ov_frente`;
      ctx.variables[dz1Var] = `max(z_carcass_ini + 0.002, ${effZ1} - ov_frente)`;
      ctx.variables[dz2Var] = `min(z_side_fin - 0.002, ${z2Var} + ov_frente)`;
    }

    const doorY1: NumericExpr = isInset ? 0.002 : '-espesor_tablero - 0.002';
    const doorY2: NumericExpr = isInset ? '0.002 + espesor_tablero' : -0.002;
    const handleCy: NumericExpr = isInset ? -0.008 : '-espesor_tablero - 0.012';

    if (leaf.front.hasHandles) {
      ctx.variables[hMidZVar] = `(${dz1Var} + ${dz2Var}) * 0.5`;
      ctx.variables[hHalfVar] = `min(0.08, max(0.02, (${dz2Var} - ${dz1Var}) * 0.16))`;
    }

    if (leaf.front.count === 1) {
      const hinge = leaf.front.hinge ?? 'left';
      const doorWExpr = `(${dx2Var} - ${dx1Var})`;

      ctx.parts.push({
        kind: 'box',
        id: `puerta__${tag}`,
        materialId: 'frentes',
        partRole: 'panel',
        subcategory: 'Puertas',
        visibilityParamId: 'Mostrar_Puertas',
        edgeBanding: EDGE_ALL_2MM,
        x1: dx1Var,
        y1: doorY1,
        x2: dx2Var,
        y2: doorY2,
        zIni: dz1Var,
        zFin: dz2Var,
      });

      if (leaf.front.hasHandles) {
        const handleCx =
          hinge === 'right'
            ? `${dx1Var} + min(0.032, ${doorWExpr} * 0.2)`
            : `${dx2Var} - min(0.032, ${doorWExpr} * 0.2)`;
        ctx.parts.push({
          kind: 'cylinder',
          id: `tirador_puerta__${tag}`,
          materialId: 'herrajes',
          partRole: 'hardware',
          subcategory: 'Herrajes',
          visibilityParamId: 'Mostrar_Puertas',
          lod: { coarse: false, medium: true, fine: true, plan: true },
          cx: handleCx,
          cy: handleCy,
          radius: 0.006,
          zIni: `${hMidZVar} - ${hHalfVar}`,
          zFin: `${hMidZVar} + ${hHalfVar}`,
        });
      }

      if (hinge === 'left') {
        ctx.symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja__${tag}`,
            x1: dx1Var,
            y1: 0,
            x2: dx1Var,
            y2: `-${doorWExpr}`,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'arc',
            id: `sym_arco__${tag}`,
            cx: dx1Var,
            cy: 0,
            radius: doorWExpr,
            angIni: '-PI / 2',
            angFin: 0,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          }
        );
      } else {
        ctx.symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja__${tag}`,
            x1: dx2Var,
            y1: 0,
            x2: dx2Var,
            y2: `-${doorWExpr}`,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'arc',
            id: `sym_arco__${tag}`,
            cx: dx2Var,
            cy: 0,
            radius: doorWExpr,
            angIni: '-PI',
            angFin: '-PI / 2',
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          }
        );
      }
    } else {
      // 2 doors (left + right pair)
      const xMidVar = `p_xm_${tag}`;
      const lx2Var = `p_lx2_${tag}`;
      const rx1Var = `p_rx1_${tag}`;
      ctx.variables[xMidVar] = `(${dx1Var} + ${dx2Var}) * 0.5`;
      ctx.variables[lx2Var] = `${xMidVar} - 0.0015`;
      ctx.variables[rx1Var] = `${xMidVar} + 0.0015`;

      const lwExpr = `(${lx2Var} - ${dx1Var})`;
      const rwExpr = `(${dx2Var} - ${rx1Var})`;

      ctx.parts.push(
        {
          kind: 'box',
          id: `puerta__${tag}__izq`,
          materialId: 'frentes',
          partRole: 'panel',
          subcategory: 'Puertas',
          visibilityParamId: 'Mostrar_Puertas',
          edgeBanding: EDGE_ALL_2MM,
          x1: dx1Var,
          y1: doorY1,
          x2: lx2Var,
          y2: doorY2,
          zIni: dz1Var,
          zFin: dz2Var,
        },
        {
          kind: 'box',
          id: `puerta__${tag}__der`,
          materialId: 'frentes',
          partRole: 'panel',
          subcategory: 'Puertas',
          visibilityParamId: 'Mostrar_Puertas',
          edgeBanding: EDGE_ALL_2MM,
          x1: rx1Var,
          y1: doorY1,
          x2: dx2Var,
          y2: doorY2,
          zIni: dz1Var,
          zFin: dz2Var,
        }
      );

      if (leaf.front.hasHandles) {
        ctx.parts.push(
          {
            kind: 'cylinder',
            id: `tirador_puerta__${tag}__izq`,
            materialId: 'herrajes',
            partRole: 'hardware',
            subcategory: 'Herrajes',
            visibilityParamId: 'Mostrar_Puertas',
            lod: { coarse: false, medium: true, fine: true, plan: true },
            cx: `${lx2Var} - min(0.028, ${lwExpr} * 0.22)`,
            cy: handleCy,
            radius: 0.006,
            zIni: `${hMidZVar} - ${hHalfVar}`,
            zFin: `${hMidZVar} + ${hHalfVar}`,
          },
          {
            kind: 'cylinder',
            id: `tirador_puerta__${tag}__der`,
            materialId: 'herrajes',
            partRole: 'hardware',
            subcategory: 'Herrajes',
            visibilityParamId: 'Mostrar_Puertas',
            lod: { coarse: false, medium: true, fine: true, plan: true },
            cx: `${rx1Var} + min(0.028, ${rwExpr} * 0.22)`,
            cy: handleCy,
            radius: 0.006,
            zIni: `${hMidZVar} - ${hHalfVar}`,
            zFin: `${hMidZVar} + ${hHalfVar}`,
          }
        );
      }

      ctx.symbolicLines.push(
        {
          kind: 'line',
          id: `sym_hoja__${tag}__izq`,
          x1: dx1Var,
          y1: 0,
          x2: dx1Var,
          y2: `-${lwExpr}`,
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'Mostrar_Puertas',
        },
        {
          kind: 'arc',
          id: `sym_arco__${tag}__izq`,
          cx: dx1Var,
          cy: 0,
          radius: lwExpr,
          angIni: '-PI / 2',
          angFin: 0,
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'Mostrar_Puertas',
        },
        {
          kind: 'line',
          id: `sym_hoja__${tag}__der`,
          x1: dx2Var,
          y1: 0,
          x2: dx2Var,
          y2: `-${rwExpr}`,
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'Mostrar_Puertas',
        },
        {
          kind: 'arc',
          id: `sym_arco__${tag}__der`,
          cx: dx2Var,
          cy: 0,
          radius: rwExpr,
          angIni: '-PI',
          angFin: '-PI / 2',
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'Mostrar_Puertas',
        }
      );
    }
  } else if (leaf.front.type === 'drawers') {
    const count = leaf.front.count;
    const drX1Var = `c_x1_${tag}`;
    const drX2Var = `c_x2_${tag}`;
    const drZ1Var = `c_z1_${tag}`;
    const drZ2Var = `c_z2_${tag}`;
    const stepVar = `c_step_${tag}`;

    ctx.variables[drX1Var] = `${x1Var} - ov_frente`;
    ctx.variables[drX2Var] = `${x2Var} + ov_frente`;
    ctx.variables[drZ1Var] = `max(z_carcass_ini + 0.002, ${effZ1} - ov_frente)`;
    ctx.variables[drZ2Var] = `min(z_side_fin - 0.002, ${z2Var} + ov_frente)`;
    ctx.variables[stepVar] = `(${drZ2Var} - ${drZ1Var}) / ${count}`;

    const drawerRepeatParts: CustomPartItem[] = [
      {
        kind: 'box',
        id: `cajon_frente__${tag}__\${i_caj + 1}`,
        materialId: 'frentes',
        partRole: 'panel',
        subcategory: 'Frentes',
        edgeBanding: EDGE_ALL_2MM,
        x1: drX1Var,
        y1: '-espesor_tablero - 0.002',
        x2: drX2Var,
        y2: -0.002,
        zIni: 'z_caj + 0.0015',
        zFin: `z_caj + ${stepVar} - 0.0015`,
      },
    ];

    if (leaf.front.hasHandles) {
      const cxVar = `c_cx_${tag}`;
      const hwVar = `c_hw_${tag}`;
      ctx.variables[cxVar] = `(${drX1Var} + ${drX2Var}) * 0.5`;
      ctx.variables[hwVar] = `min(0.16, max(0.04, (${drX2Var} - ${drX1Var}) * 0.35))`;

      drawerRepeatParts.push({
        kind: 'box',
        id: `tirador_cajon__${tag}__\${i_caj + 1}`,
        materialId: 'herrajes',
        partRole: 'hardware',
        subcategory: 'Herrajes',
        lod: { coarse: false, medium: true, fine: true, plan: true },
        x1: `${cxVar} - ${hwVar} * 0.5`,
        y1: '-espesor_tablero - 0.016',
        x2: `${cxVar} + ${hwVar} * 0.5`,
        y2: '-espesor_tablero - 0.002',
        zIni: `z_caj + ${stepVar} * 0.5 - 0.005`,
        zFin: `z_caj + ${stepVar} * 0.5 + 0.005`,
      });
    }

    ctx.parts.push({
      kind: 'repeat',
      id: `cajones__${tag}`,
      repeat: {
        varName: 'z_caj',
        indexVarName: 'i_caj',
        countExpr: count,
        startExpr: drZ1Var,
        stepExpr: stepVar,
      },
      parts: drawerRepeatParts,
    });

    // Subtle 2D plan projection of drawer clearance
    const projY = -0.18;
    ctx.symbolicLines.push(
      {
        kind: 'line',
        id: `sym_cajon_izq__${tag}`,
        x1: drX1Var,
        y1: 0,
        x2: drX1Var,
        y2: projY,
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
      {
        kind: 'line',
        id: `sym_cajon_frente__${tag}`,
        x1: drX1Var,
        y1: projY,
        x2: drX2Var,
        y2: projY,
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
      {
        kind: 'line',
        id: `sym_cajon_der__${tag}`,
        x1: drX2Var,
        y1: projY,
        x2: drX2Var,
        y2: 0,
        z: 0,
        subcategory: 'Proyeccion_2D',
      }
    );
  }
}

function compileBayNode(
  ctx: CompileContext,
  node: ModularBayNode,
  x1Var: string,
  x2Var: string,
  z1Var: string,
  z2Var: string
): void {
  const tag = allocBayTag(ctx, node.id);

  if (node.kind === 'leaf') {
    compileLeafBay(ctx, node, tag, x1Var, x2Var, z1Var, z2Var);
    return;
  }

  const split: ModularBaySplitNode = node;
  const n = split.children.length;
  const isH = split.axis === 'horizontal';
  const startVar = isH ? x1Var : z1Var;
  const endVar = isH ? x2Var : z2Var;

  const spanVar = `span_${tag}`;
  ctx.variables[spanVar] = `(${endVar} - ${startVar}) - ${n - 1} * espesor_tablero`;

  let flexWeightSum = 0;
  let fixedMetersSum = 0;
  const fixedChildExprs = new Map<number, string>();

  for (let i = 0; i < n; i++) {
    const ch = split.children[i];
    const sz = ch.sizing ?? { mode: 'flex', weight: 1 };
    const chReq = ctx.reqMemo.get(ch.id)!;
    const reqAxis = isH ? chReq.minWidth : chReq.minHeight;
    if (sz.mode === 'fixed') {
      fixedMetersSum += sz.meters;
      fixedChildExprs.set(i, formatFixedSizeExpr(sz.meters, reqAxis));
    } else {
      flexWeightSum += sz.weight;
    }
  }

  let remVar: string | null = null;
  if (flexWeightSum > 0) {
    remVar = `rem_${tag}`;
    if (fixedChildExprs.size > 0) {
      const fixedTerms = Array.from(fixedChildExprs.values()).join(' + ');
      ctx.variables[remVar] = `${spanVar} - (${fixedTerms})`;
    } else {
      ctx.variables[remVar] = spanVar;
    }
  }

  let prevEndVar = startVar;
  for (let i = 0; i < n; i++) {
    const child = split.children[i];
    const sz = child.sizing ?? { mode: 'flex', weight: 1 };

    let cStartVar: string;
    if (i === 0) {
      cStartVar = startVar;
    } else {
      cStartVar = `${isH ? 'x1' : 'z1'}_${tag}_${i}`;
      ctx.variables[cStartVar] = `${prevEndVar} + espesor_tablero`;
    }

    let cEndVar: string;
    if (i === n - 1) {
      cEndVar = endVar;
    } else {
      let sizeExpr: string;
      if (flexWeightSum > 0 && remVar) {
        if (sz.mode === 'fixed') {
          sizeExpr = fixedChildExprs.get(i)!;
        } else {
          const share = sz.weight / flexWeightSum;
          sizeExpr = share === 1 ? remVar : `${remVar} * ${fmtNum(share)}`;
        }
      } else {
        const m = sz.mode === 'fixed' ? sz.meters : MIN_BAY_CLEAR_METERS;
        const share = fixedMetersSum > 0 ? m / fixedMetersSum : 1 / n;
        sizeExpr = `${spanVar} * ${fmtNum(share)}`;
      }
      cEndVar = `${isH ? 'x2' : 'z2'}_${tag}_${i}`;
      ctx.variables[cEndVar] = `${cStartVar} + (${sizeExpr})`;
    }

    // Emit internal divider right after child i (for i < n - 1)
    if (i < n - 1) {
      if (isH) {
        ctx.parts.push({
          kind: 'box',
          id: `divisor_v__${tag}__${i + 1}`,
          materialId: 'casco',
          partRole: 'panel',
          subcategory: 'Estructura',
          edgeBanding: EDGE_SHELF_OR_DIVIDER,
          x1: cEndVar,
          y1: 0,
          x2: `${cEndVar} + espesor_tablero`,
          y2: 'y_int_fin',
          zIni: z1Var,
          zFin: z2Var,
        });
      } else {
        ctx.parts.push({
          kind: 'box',
          id: `divisor_h__${tag}__${i + 1}`,
          materialId: 'casco',
          partRole: 'panel',
          subcategory: 'Estructura',
          edgeBanding: EDGE_SHELF_OR_DIVIDER,
          x1: x1Var,
          y1: 0,
          x2: x2Var,
          y2: 'y_int_fin',
          zIni: cEndVar,
          zFin: `${cEndVar} + espesor_tablero`,
        });
      }
    }

    // Recurse into child
    if (isH) {
      compileBayNode(ctx, child, cStartVar, cEndVar, z1Var, z2Var);
    } else {
      compileBayNode(ctx, child, x1Var, x2Var, cStartVar, cEndVar);
    }

    prevEndVar = cEndVar;
  }
}

/**
 * Compiles a declarative `ModularCabinetSpecV1` into a 100 % standard, validated,
 * B-Rep-safe `CustomTemplateSpecV1` with editable dimensions, automatic safety clamps,
 * repeat-based shelves and drawers, realistic edge banding, hardware tagging, and
 * 2D architectural symbolic lines.
 */
export function compileModularCabinetToCustomSpec(
  rawModular: ModularCabinetSpecV1
): CustomTemplateSpecV1 {
  const modular = validateModularCabinetSpec(rawModular);
  const { shell } = modular;
  const hasBase = shell.baseType === 'plinth' || shell.baseType === 'legs';
  const defaultBaseH =
    shell.baseHeight ?? (shell.baseType === 'legs' ? 0.14 : 0.1);
  const shellHasBottom = shell.hasBottomPanel !== false;
  const hasDoors = hasModularDoors(modular.rootBay);
  const hasBack = shell.backPanel !== 'none';
  const hasCountertopMat = Boolean(modular.materials.countertopMaterial);
  const topMatId = hasCountertopMat ? 'cubierta' : 'casco';

  const ovFront = shell.topType === 'overlay' ? (shell.topOverhangFront ?? 0) : 0;
  const ovSides = shell.topType === 'overlay' ? (shell.topOverhangSides ?? 0) : 0;
  const fixedTopThick =
    shell.topType === 'overlay' && shell.topThickness !== undefined
      ? shell.topThickness
      : undefined;

  // Compute exact recursive B-Rep minimum bounds
  const reqMemo = new Map<string, NodeMinRequirements>();
  const rootReq = computeNodeMinRequirements(modular.rootBay, shellHasBottom, reqMemo);

  // Width minimum: 2 side gables + rootReq.minWidth + 2mm safety
  const totalMinWidthBound = addBounds(
    { constMeters: 0.002, boardCount: 2 },
    rootReq.minWidth
  );
  const computedMinWidthExpr = boundToExpr(totalMinWidthBound);

  // Height minimum: base (optional) + bottom board (optional) + top board (optional) + rootReq.minHeight + 2mm safety
  let shellHeightBoards = shellHasBottom ? 1 : 0;
  let shellHeightConst = 0.002;
  if (shell.topType === 'inset') {
    shellHeightBoards += 1;
  } else if (shell.topType === 'overlay') {
    if (fixedTopThick !== undefined) {
      shellHeightConst += fixedTopThick;
    } else {
      shellHeightBoards += 1;
    }
  }
  const totalMinHeightNoBase = addBounds(
    { constMeters: shellHeightConst, boardCount: shellHeightBoards },
    rootReq.minHeight
  );
  const computedMinHeightExpr = hasBase
    ? `alto_base + ${boundToExpr(totalMinHeightNoBase)}`
    : boundToExpr(totalMinHeightNoBase);

  // Depth minimum: back panel + front clearance + plinth/inset door margin
  const backThickExpr =
    shell.backPanel === 'full'
      ? 'espesor_tablero'
      : shell.backPanel === 'inset'
        ? fmtNum(modular.backThickness)
        : '0';
  const computedMinDepthExpr =
    shell.backPanel === 'none'
      ? 'max(0.18, 2 * espesor_tablero + 0.14)'
      : `max(0.18, ${backThickExpr} + 2 * espesor_tablero + 0.14)`;

  // 1. Editable Parameters
  const params: ParamDescriptor[] = [
    {
      id: 'ancho',
      kind: 'number',
      label: { es: 'Ancho', en: 'Width' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho',
      defaultValue: modular.width.default,
      min: modular.width.min,
      max: modular.width.max,
      step: modular.width.step ?? 0.05,
    },
    {
      id: 'profundidad',
      kind: 'number',
      label: { es: 'Profundidad', en: 'Depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad',
      defaultValue: modular.depth.default,
      min: modular.depth.min,
      max: modular.depth.max,
      step: modular.depth.step ?? 0.02,
    },
    {
      id: 'alto',
      kind: 'number',
      label: { es: 'Alto', en: 'Height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Alto',
      defaultValue: modular.height.default,
      min: modular.height.min,
      max: modular.height.max,
      step: modular.height.step ?? 0.02,
    },
    {
      id: 'espesor_tablero',
      kind: 'number',
      label: { es: 'Espesor de tablero', en: 'Board thickness' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: modular.boardThickness,
      min: Math.min(0.012, modular.boardThickness),
      max: Math.max(0.045, modular.boardThickness),
      step: 0.001,
    },
  ];

  if (hasBase) {
    params.push({
      id: 'alto_base',
      kind: 'number',
      label:
        shell.baseType === 'legs'
          ? { es: 'Alto de patas', en: 'Leg height' }
          : { es: 'Alto de zócalo', en: 'Plinth height' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: defaultBaseH,
      min: Math.min(0.04, defaultBaseH),
      max: Math.max(0.35, defaultBaseH),
      step: 0.01,
    });
  }

  if (hasDoors) {
    params.push({
      id: 'Mostrar_Puertas',
      kind: 'boolean',
      label: { es: 'Mostrar puertas', en: 'Show doors' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Puertas',
      defaultValue: true,
    });
  }

  if (hasBack) {
    params.push({
      id: 'Mostrar_Fondo',
      kind: 'boolean',
      label: { es: 'Mostrar panel trasero', en: 'Show back panel' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Fondo',
      defaultValue: true,
    });
  }

  // 2. Safety Clamp Rules (guaranteed DAG: espesor_tablero, alto_base -> ancho, profundidad, alto)
  const clampRules: CustomClampRule[] = [
    {
      paramId: 'espesor_tablero',
      minExpr: Math.min(0.012, modular.boardThickness),
      maxExpr: Math.max(0.045, modular.boardThickness),
      code: 'CLAMP_BOARD_THICK',
    },
  ];

  if (hasBase) {
    clampRules.push({
      paramId: 'alto_base',
      minExpr: Math.min(0.04, defaultBaseH),
      maxExpr: Math.max(0.35, defaultBaseH),
      code: 'CLAMP_BASE_HEIGHT',
    });
  }

  clampRules.push(
    {
      paramId: 'ancho',
      minExpr: `max(${fmtNum(modular.width.min)}, ${computedMinWidthExpr})`,
      maxExpr: `max(${fmtNum(modular.width.max)}, ${computedMinWidthExpr} + 0.1)`,
      code: 'CLAMP_WIDTH',
    },
    {
      paramId: 'profundidad',
      minExpr: `max(${fmtNum(modular.depth.min)}, ${computedMinDepthExpr})`,
      maxExpr: `max(${fmtNum(modular.depth.max)}, ${computedMinDepthExpr} + 0.1)`,
      code: 'CLAMP_DEPTH',
    },
    {
      paramId: 'alto',
      minExpr: `max(${fmtNum(modular.height.min)}, ${computedMinHeightExpr})`,
      maxExpr: `max(${fmtNum(modular.height.max)}, ${computedMinHeightExpr} + 0.1)`,
      code: 'CLAMP_HEIGHT',
    }
  );

  // 3. Semantic Material Palette
  const materials: MaterialSpec[] = [
    {
      id: 'casco',
      paramName: buildMaterialParamName('casco'),
      ...modular.materials.carcassMaterial,
    },
    {
      id: 'frentes',
      paramName: buildMaterialParamName('frentes'),
      ...modular.materials.frontMaterial,
    },
  ];
  if (modular.materials.countertopMaterial) {
    materials.push({
      id: 'cubierta',
      paramName: buildMaterialParamName('cubierta'),
      ...modular.materials.countertopMaterial,
    });
  }
  materials.push({
    id: 'herrajes',
    paramName: buildMaterialParamName('herrajes'),
    ...modular.materials.hardwareMaterial,
  });

  // 4. Shell Variables
  const variables: Record<string, NumericExpr> = {
    x_int_ini: 'espesor_tablero',
    x_int_fin: 'ancho - espesor_tablero',
    y_int_fin:
      shell.backPanel === 'none'
        ? 'profundidad'
        : shell.backPanel === 'full'
          ? 'profundidad - espesor_tablero'
          : `profundidad - ${fmtNum(modular.backThickness)}`,
    z_carcass_ini: hasBase ? 'alto_base' : 0,
    z_side_fin:
      shell.topType === 'overlay'
        ? fixedTopThick !== undefined
          ? `alto - ${fmtNum(fixedTopThick)}`
          : 'alto - espesor_tablero'
        : 'alto',
    z_int_ini: shellHasBottom ? 'z_carcass_ini + espesor_tablero' : 'z_carcass_ini',
    z_int_fin:
      shell.topType === 'inset'
        ? 'alto - espesor_tablero'
        : 'z_side_fin',
    ov_frente: 'min(espesor_tablero * 0.5 - 0.0015, 0.012)',
  };

  if (shell.baseType === 'plinth') {
    const setback = shell.plinthSetback ?? 0.05;
    variables.zoc_rem = `min(${fmtNum(setback)}, profundidad * 0.25)`;
  } else if (shell.baseType === 'legs') {
    variables.pata_off = 'min(0.055, min(ancho, profundidad) * 0.2)';
  }

  const parts: CustomPartItem[] = [];
  const symbolicLines: CustomSymbolicLineItem[] = [];

  // 5. Base Construction (plinth / legs)
  if (shell.baseType === 'plinth') {
    parts.push(
      {
        kind: 'box',
        id: 'zocalo_frontal',
        materialId: 'casco',
        partRole: 'panel',
        subcategory: 'Zocalo',
        edgeBanding: EDGE_SHELF_OR_DIVIDER,
        x1: 0,
        y1: 'zoc_rem',
        x2: 'ancho',
        y2: 'zoc_rem + espesor_tablero',
        zIni: 0,
        zFin: 'alto_base',
      },
      {
        kind: 'box',
        id: 'zocalo_trasero',
        materialId: 'casco',
        partRole: 'panel',
        subcategory: 'Zocalo',
        edgeBanding: EDGE_SEALED_ALL_045,
        x1: 0,
        y1: 'profundidad - espesor_tablero',
        x2: 'ancho',
        y2: 'profundidad',
        zIni: 0,
        zFin: 'alto_base',
      },
      {
        kind: 'box',
        id: 'zocalo_izq',
        materialId: 'casco',
        partRole: 'panel',
        subcategory: 'Zocalo',
        edgeBanding: EDGE_SEALED_ALL_045,
        x1: 0,
        y1: 'zoc_rem + espesor_tablero',
        x2: 'espesor_tablero',
        y2: 'profundidad - espesor_tablero',
        zIni: 0,
        zFin: 'alto_base',
      },
      {
        kind: 'box',
        id: 'zocalo_der',
        materialId: 'casco',
        partRole: 'panel',
        subcategory: 'Zocalo',
        edgeBanding: EDGE_SEALED_ALL_045,
        x1: 'ancho - espesor_tablero',
        y1: 'zoc_rem + espesor_tablero',
        x2: 'ancho',
        y2: 'profundidad - espesor_tablero',
        zIni: 0,
        zFin: 'alto_base',
      }
    );
  } else if (shell.baseType === 'legs') {
    const legSpecs: Array<{ id: string; cx: string; cy: string }> = [
      { id: 'pata_niveladora_fi', cx: 'pata_off', cy: 'pata_off' },
      { id: 'pata_niveladora_fd', cx: 'ancho - pata_off', cy: 'pata_off' },
      { id: 'pata_niveladora_ti', cx: 'pata_off', cy: 'profundidad - pata_off' },
      { id: 'pata_niveladora_td', cx: 'ancho - pata_off', cy: 'profundidad - pata_off' },
    ];
    for (const leg of legSpecs) {
      parts.push({
        kind: 'cylinder',
        id: leg.id,
        materialId: 'herrajes',
        partRole: 'hardware',
        subcategory: 'Herrajes',
        lod: { coarse: true, medium: true, fine: true, plan: false },
        cx: leg.cx,
        cy: leg.cy,
        radius: 0.016,
        zIni: 0,
        zFin: 'alto_base',
      });
    }
  }

  // 6. Side Gables
  parts.push(
    {
      kind: 'box',
      id: 'costado_izq',
      materialId: 'casco',
      partRole: 'panel',
      subcategory: 'Estructura',
      edgeBanding: EDGE_GABLE,
      x1: 0,
      y1: 0,
      x2: 'espesor_tablero',
      y2: 'profundidad',
      zIni: 'z_carcass_ini',
      zFin: 'z_side_fin',
    },
    {
      kind: 'box',
      id: 'costado_der',
      materialId: 'casco',
      partRole: 'panel',
      subcategory: 'Estructura',
      edgeBanding: EDGE_GABLE,
      x1: 'ancho - espesor_tablero',
      y1: 0,
      x2: 'ancho',
      y2: 'profundidad',
      zIni: 'z_carcass_ini',
      zFin: 'z_side_fin',
    }
  );

  // 7. Bottom Deck (when enabled)
  if (shellHasBottom) {
    parts.push({
      kind: 'box',
      id: 'base_inferior',
      materialId: 'casco',
      partRole: 'panel',
      subcategory: 'Estructura',
      edgeBanding: EDGE_SHELF_OR_DIVIDER,
      x1: 'x_int_ini',
      y1: 0,
      x2: 'x_int_fin',
      y2: 'profundidad',
      zIni: 'z_carcass_ini',
      zFin: 'z_int_ini',
    });
  }

  // 8. Top / Countertop
  if (shell.topType === 'inset') {
    parts.push({
      kind: 'box',
      id: 'techo_superior',
      materialId: topMatId,
      partRole: 'panel',
      subcategory: 'Estructura',
      edgeBanding: EDGE_SHELF_OR_DIVIDER,
      x1: 'x_int_ini',
      y1: 0,
      x2: 'x_int_fin',
      y2: 'profundidad',
      zIni: 'z_int_fin',
      zFin: 'alto',
    });
  } else if (shell.topType === 'overlay') {
    parts.push({
      kind: 'box',
      id: 'cubierta_superior',
      materialId: topMatId,
      partRole: 'panel',
      subcategory: 'Cubierta',
      edgeBanding: EDGE_COUNTERTOP,
      x1: ovSides > 0 ? -ovSides : 0,
      y1: ovFront > 0 ? -ovFront : 0,
      x2: ovSides > 0 ? `ancho + ${fmtNum(ovSides)}` : 'ancho',
      y2: 'profundidad',
      zIni: 'z_side_fin',
      zFin: 'alto',
    });
  }

  // 9. Back Panel
  if (hasBack) {
    parts.push({
      kind: 'box',
      id: 'panel_trasero',
      materialId: 'casco',
      partRole: 'panel',
      subcategory: 'Panel_Trasero',
      visibilityParamId: 'Mostrar_Fondo',
      edgeBanding: shell.backPanel === 'inset' ? EDGE_NONE : EDGE_SEALED_ALL_045,
      x1: 'x_int_ini',
      y1: 'y_int_fin',
      x2: 'x_int_fin',
      y2: 'profundidad',
      zIni: 'z_int_ini',
      zFin: 'z_int_fin',
    });
  }

  // 10. Plan Footprint Symbolic Lines (2D Plan Projection)
  const planX1: NumericExpr = ovSides > 0 ? -ovSides : 0;
  const planX2: NumericExpr = ovSides > 0 ? `ancho + ${fmtNum(ovSides)}` : 'ancho';
  const planY1: NumericExpr = ovFront > 0 ? -ovFront : 0;
  symbolicLines.push(
    {
      kind: 'line',
      id: 'sym_planta_frente',
      x1: planX1,
      y1: planY1,
      x2: planX2,
      y2: planY1,
      z: 0,
      subcategory: 'Proyeccion_2D',
    },
    {
      kind: 'line',
      id: 'sym_planta_tras',
      x1: planX1,
      y1: 'profundidad',
      x2: planX2,
      y2: 'profundidad',
      z: 0,
      subcategory: 'Proyeccion_2D',
    },
    {
      kind: 'line',
      id: 'sym_planta_izq',
      x1: planX1,
      y1: planY1,
      x2: planX1,
      y2: 'profundidad',
      z: 0,
      subcategory: 'Proyeccion_2D',
    },
    {
      kind: 'line',
      id: 'sym_planta_der',
      x1: planX2,
      y1: planY1,
      x2: planX2,
      y2: 'profundidad',
      z: 0,
      subcategory: 'Proyeccion_2D',
    }
  );

  // 11. Recursive Bay Tree Compilation
  const ctx: CompileContext = {
    modular,
    shellHasBottom,
    variables,
    parts,
    symbolicLines,
    reqMemo,
    usedTags: new Set<string>(),
  };

  compileBayNode(ctx, modular.rootBay, 'x_int_ini', 'x_int_fin', 'z_int_ini', 'z_int_fin');

  const safeLabelForType = modular.label.es
    .replace(/[\\:{}[\]|;<>?`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawSpec: CustomTemplateSpecV1 = {
    schemaVersion: CUSTOM_TEMPLATE_SCHEMA_VERSION,
    id: modular.id,
    version: 1,
    label: { ...modular.label },
    description: { ...modular.description },
    ...(modular.environment ? { environment: modular.environment } : {}),
    tags: Array.from(new Set([...(modular.tags ?? []), 'modular', modular.archetype])),
    defaultCategory: modular.defaultCategory,
    viewportHint: {
      usageDirection: [-0.65, -1.0, 0.55],
      frontSideLabel: '-Y',
    },
    params,
    clampRules,
    variables,
    materials,
    parts,
    symbolicLines,
    identity: {
      typeName: `${safeLabelForType || 'Mueble Modular'} \${ancho}x\${profundidad}x\${alto}m`,
      description: `${modular.description.es} (\${ancho}x\${profundidad}x\${alto}m)`,
      typeComments: 'Generado con Constructor Modular por Vanos de KubicBIM (Revit 2024–2027)',
    },
    modularSpec: modular,
  };

  return validateCustomTemplateSpec(rawSpec);
}
