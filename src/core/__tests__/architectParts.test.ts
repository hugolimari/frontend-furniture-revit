import { describe, expect, it } from 'vitest';
import {
  AnchoredBoxSpec,
  AnchoredCylinderSpec,
  approximateAnchoredBoxFromScope,
  compileAnchoredBoxToCustomBox,
  compileAnchoredCylinderToCustomCylinder,
  compileCustomTemplate,
  compileSimpleRepeatBox,
  compileSimpleRepeatCylinder,
  createAnchoredDefaultBoxPart,
  createAnchoredDefaultCylinderPart,
  createDefaultSimpleRepeat,
  CUSTOM_TEMPLATE_SCHEMA_VERSION,
  customCredenzaAlistonadaSpec,
  customMesaEsculturalSpec,
  CustomBoxPartSpec,
  CustomTemplateSpecV1,
  detectEnvelopeParams,
  evaluateCustomTemplatePreview,
  getEdgeBandingForPreset,
  inferAnchoredBoxFromCustomBox,
  inferAnchoredCylinderFromCustomCylinder,
  inferEdgeBandingPreset,
  inferSimpleRepeatBlock,
  SimpleRepeatConfig,
  unwrapSimpleRepeatToPart,
  validateCustomTemplateSpec,
} from '..';

function makeStarterSpec(): CustomTemplateSpecV1 {
  return {
    schemaVersion: CUSTOM_TEMPLATE_SCHEMA_VERSION,
    id: 'test_architect_cabinet',
    version: 1,
    label: { es: 'Mueble Prueba', en: 'Test Cabinet' },
    description: { es: 'Prueba', en: 'Test' },
    environment: 'hogar',
    defaultCategory: 'OST_Furniture',
    params: [
      {
        id: 'ancho',
        kind: 'number',
        label: { es: 'Ancho', en: 'Width' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Ancho',
        defaultValue: 1.2,
        min: 0.4,
        max: 3.0,
        step: 0.05,
      },
      {
        id: 'profundidad',
        kind: 'number',
        label: { es: 'Profundidad', en: 'Depth' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Profundidad',
        defaultValue: 0.5,
        min: 0.25,
        max: 1.2,
        step: 0.05,
      },
      {
        id: 'alto',
        kind: 'number',
        label: { es: 'Alto', en: 'Height' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Alto',
        defaultValue: 0.8,
        min: 0.35,
        max: 2.4,
        step: 0.02,
      },
      {
        id: 'espesor',
        kind: 'number',
        label: { es: 'Espesor', en: 'Thickness' },
        group: { es: 'Construcción', en: 'Construction' },
        revitBinding: 'structural',
        defaultValue: 0.018,
        min: 0.015,
        max: 0.04,
        step: 0.001,
      },
      {
        id: 'num_repisas',
        kind: 'number',
        label: { es: 'Repisas', en: 'Shelves' },
        group: { es: 'Modulación', en: 'Modulation' },
        revitBinding: 'structural',
        defaultValue: 3,
        min: 1,
        max: 8,
        step: 1,
      },
    ],
    variables: {
      z_techo_int: 'alto - espesor',
    },
    materials: [
      {
        id: 'madera',
        revitName: 'Melamina Roble',
        label: { es: 'Roble', en: 'Oak' },
        rgb: [180, 140, 100],
        shininess: 40,
        smoothness: 55,
      },
    ],
    parts: [
      {
        kind: 'box',
        id: 'costado_izq',
        materialId: 'madera',
        partRole: 'panel',
        x1: 0,
        x2: 'espesor',
        y1: 0,
        y2: 'profundidad',
        zIni: 0,
        zFin: 'z_techo_int',
      },
      {
        kind: 'box',
        id: 'costado_der',
        materialId: 'madera',
        partRole: 'panel',
        x1: 'ancho - espesor',
        x2: 'ancho',
        y1: 0,
        y2: 'profundidad',
        zIni: 0,
        zFin: 'z_techo_int',
      },
      {
        kind: 'box',
        id: 'cubierta_superior',
        materialId: 'madera',
        partRole: 'panel',
        x1: 0,
        x2: 'ancho',
        y1: 0,
        y2: 'profundidad',
        zIni: 'z_techo_int',
        zFin: 'alto',
      },
    ],
  };
}

describe('Part 3 — Pure Architect Parts (Size + Anchor & Simple Repeat)', () => {
  it('detects standard envelope parameters across starter, credenza, and table specs', () => {
    const starterEnv = detectEnvelopeParams(makeStarterSpec());
    expect(starterEnv.widthParam).toBe('ancho');
    expect(starterEnv.depthParam).toBe('profundidad');
    expect(starterEnv.heightParam).toBe('alto');
    expect(starterEnv.thicknessParam).toBe('espesor');

    const credenzaEnv = detectEnvelopeParams(customCredenzaAlistonadaSpec);
    expect(credenzaEnv.widthParam).toBe('ancho_total');
    expect(credenzaEnv.depthParam).toBe('profundidad');
    expect(credenzaEnv.heightParam).toBe('alto_total');
    expect(credenzaEnv.thicknessParam).toBe('espesor_tablero');

    const tableEnv = detectEnvelopeParams(customMesaEsculturalSpec);
    expect(tableEnv.widthParam).toBe('largo');
    expect(tableEnv.depthParam).toBe('ancho');
    expect(tableEnv.heightParam).toBe('altura');
    expect(tableEnv.thicknessParam).toBe('espesor_tapa');
  });

  it('infers all parts of the blank starter spec including variable aliases like z_techo_int', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);

    const left = inferAnchoredBoxFromCustomBox(spec.parts[0] as CustomBoxPartSpec, env, spec.variables);
    expect(left).not.toBeNull();
    expect(left!.x).toEqual({ anchor: 'start', size: { mode: 'thickness' }, offset: 0 });
    expect(left!.y.anchor).toBe('stretch_full');
    expect(left!.z.anchor).toBe('stretch_full');
    expect(left!.z.insetEndByThickness).toBe(true);

    const right = inferAnchoredBoxFromCustomBox(spec.parts[1] as CustomBoxPartSpec, env, spec.variables);
    expect(right).not.toBeNull();
    expect(right!.x).toEqual({ anchor: 'end', size: { mode: 'thickness' }, offset: 0 });

    const top = inferAnchoredBoxFromCustomBox(spec.parts[2] as CustomBoxPartSpec, env, spec.variables);
    expect(top).not.toBeNull();
    expect(top!.x.anchor).toBe('stretch_full');
    expect(top!.y.anchor).toBe('stretch_full');
    expect(top!.z).toEqual({ anchor: 'end', size: { mode: 'thickness' }, offset: 0 });
  });

  it('round-trips all 5 axis anchor modes (stretch_inner, stretch_full, start, center, end) with fixed and thickness sizes', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);
    const baseBox = createAnchoredDefaultBoxPart('pieza_test', 'madera', env);

    const cases: AnchoredBoxSpec[] = [
      {
        x: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0 },
        y: { anchor: 'stretch_full', size: { mode: 'thickness' }, offset: 0.02 },
        z: { anchor: 'center', size: { mode: 'fixed', meters: 0.018 }, offset: 0.05 },
      },
      {
        x: { anchor: 'start', size: { mode: 'fixed', meters: 0.025 }, offset: 0.03 },
        y: { anchor: 'end', size: { mode: 'thickness' }, offset: 0.015 },
        z: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0.01 },
      },
      {
        x: { anchor: 'center', size: { mode: 'thickness' }, offset: -0.04 },
        y: { anchor: 'start', size: { mode: 'thickness' }, offset: 0 },
        z: { anchor: 'end', size: { mode: 'fixed', meters: 0.036 }, offset: 0 },
      },
    ];

    for (const anchored of cases) {
      const compiled = compileAnchoredBoxToCustomBox(baseBox, anchored, env);
      const inferred = inferAnchoredBoxFromCustomBox(compiled, env);
      expect(inferred).not.toBeNull();
      expect(inferred!.x.anchor).toBe(anchored.x.anchor);
      expect(inferred!.y.anchor).toBe(anchored.y.anchor);
      expect(inferred!.z.anchor).toBe(anchored.z.anchor);
      expect(inferred!.x.offset).toBeCloseTo(anchored.x.offset ?? 0, 5);
      expect(inferred!.y.offset).toBeCloseTo(anchored.y.offset ?? 0, 5);
      expect(inferred!.z.offset).toBeCloseTo(anchored.z.offset ?? 0, 5);

      if (anchored.x.anchor === 'start' || anchored.x.anchor === 'center' || anchored.x.anchor === 'end') {
        expect(inferred!.x.size).toEqual(anchored.x.size);
      }
      if (anchored.z.anchor === 'start' || anchored.z.anchor === 'center' || anchored.z.anchor === 'end') {
        expect(inferred!.z.size).toEqual(anchored.z.size);
      }

      // Check clean readable generated expressions
      const testSpec: CustomTemplateSpecV1 = { ...spec, parts: [...spec.parts, compiled] };
      expect(() => validateCustomTemplateSpec(testSpec)).not.toThrow();
      const preview = evaluateCustomTemplatePreview(testSpec);
      expect(preview.isValid).toBe(true);
      expect(preview.errorPrimitiveIds).toEqual([]);
    }
  });

  it('rejects arbitrary/non-linear formulas as advanced and provides safe scope-based approximation', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);
    const advancedBox: CustomBoxPartSpec = {
      kind: 'box',
      id: 'formula_avanzada',
      materialId: 'madera',
      x1: 'max(0.05, ancho * 0.2)',
      x2: 'ancho * 0.8',
      y1: 0,
      y2: 'profundidad',
      zIni: 0.1,
      zFin: 0.12,
    };
    expect(inferAnchoredBoxFromCustomBox(advancedBox, env)).toBeNull();

    // Credenza side panel depends on `alto_base`, so it is also recognized as advanced
    const credenzaEnv = detectEnvelopeParams(customCredenzaAlistonadaSpec);
    expect(
      inferAnchoredBoxFromCustomBox(
        customCredenzaAlistonadaSpec.parts[0] as CustomBoxPartSpec,
        credenzaEnv,
        customCredenzaAlistonadaSpec.variables
      )
    ).toBeNull();

    const approx = approximateAnchoredBoxFromScope(advancedBox, env, {
      ancho: 1.2,
      profundidad: 0.5,
      alto: 0.8,
      espesor: 0.018,
    });
    const converted = compileAnchoredBoxToCustomBox(advancedBox, approx, env);
    expect(inferAnchoredBoxFromCustomBox(converted, env)).not.toBeNull();
    const preview = evaluateCustomTemplatePreview({ ...spec, parts: [converted] });
    expect(preview.isValid).toBe(true);
  });

  it('round-trips anchored cylinders across Z, X, and Y axes and validates B-Rep geometry', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);
    const baseCyl = createAnchoredDefaultCylinderPart('barra_colgador', 'madera', env);

    const cylConfigs: AnchoredCylinderSpec[] = [
      {
        axis: 'Z',
        diameterMeters: 0.04,
        span: { anchor: 'start', size: { mode: 'fixed', meters: 0.15 }, offset: 0 },
        uCenter: { anchor: 'start', offset: 0.06 },
        vCenter: { anchor: 'end', offset: 0.06 },
      },
      {
        axis: 'X',
        diameterMeters: 0.025,
        span: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0 },
        uCenter: { anchor: 'center', offset: 0 },
        vCenter: { anchor: 'end', offset: 0.08 },
      },
      {
        axis: 'Y',
        diameterMeters: 0.02,
        span: { anchor: 'stretch_full', size: { mode: 'thickness' }, offset: -0.02 },
        uCenter: { anchor: 'center', offset: 0.1 },
        vCenter: { anchor: 'center', offset: 0 },
      },
    ];

    for (const cfg of cylConfigs) {
      const compiled = compileAnchoredCylinderToCustomCylinder(baseCyl, cfg, env);
      const inferred = inferAnchoredCylinderFromCustomCylinder(compiled, env);
      expect(inferred).not.toBeNull();
      expect(inferred!.axis).toBe(cfg.axis);
      expect(inferred!.diameterMeters).toBeCloseTo(cfg.diameterMeters, 5);
      expect(inferred!.span.anchor).toBe(cfg.span.anchor);
      expect(inferred!.uCenter).toEqual(cfg.uCenter);
      expect(inferred!.vCenter).toEqual(cfg.vCenter);

      const preview = evaluateCustomTemplatePreview({ ...spec, parts: [...spec.parts, compiled] });
      expect(preview.isValid).toBe(true);
      expect(preview.errorPrimitiveIds).toEqual([]);
    }
  });

  it('compiles and infers SimpleRepeatConfig for both distribute and fixed_step modes, staying overlap-free when stretched', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);
    const baseShelf = createAnchoredDefaultBoxPart('repisa', 'madera', env);
    const shelfAnchored: AnchoredBoxSpec = {
      x: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0 },
      y: { anchor: 'stretch_full', size: { mode: 'thickness' }, offset: 0 },
      z: { anchor: 'center', size: { mode: 'fixed', meters: 0.018 }, offset: 0 },
    };

    // 1. Distribute 3 shelves evenly along inner height (acceptance criterion #1)
    const distRepeat: SimpleRepeatConfig = {
      ...createDefaultSimpleRepeat('Z'),
      count: { mode: 'fixed', count: 3 },
      mode: 'distribute',
      spanMode: 'inner',
      startMargin: 0,
      endMargin: 0,
    };

    const repeatBlock = compileSimpleRepeatBox(baseShelf, shelfAnchored, distRepeat, env);
    expect(repeatBlock.kind).toBe('repeat');
    expect(repeatBlock.parts[0].id).toBe('repisa_${idx}');

    const inferred = inferSimpleRepeatBlock(repeatBlock, env);
    expect(inferred).not.toBeNull();
    expect(inferred!.kind).toBe('box');
    if (inferred!.kind !== 'box') return;
    expect(inferred!.baseId).toBe('repisa');
    expect(inferred!.repeat.axis).toBe('Z');
    expect(inferred!.repeat.mode).toBe('distribute');
    expect(inferred!.repeat.spanMode).toBe('inner');
    expect(inferred!.repeat.count).toEqual({ mode: 'fixed', count: 3 });
    expect(inferred!.anchored.x.anchor).toBe('stretch_inner');
    expect(inferred!.anchored.z.size).toEqual({ mode: 'fixed', meters: 0.018 });

    // Validate compiled spec and stretch across min/default/max dimensions without overlaps or negative thicknesses
    const specWithShelves: CustomTemplateSpecV1 = {
      ...spec,
      parts: [...spec.parts, repeatBlock],
    };
    const validated = validateCustomTemplateSpec(specWithShelves);
    const template = compileCustomTemplate(validated);
    const mats = Object.fromEntries(template.defaultMaterials.map((m) => [m.id, m]));

    const testEnvelopes = [
      { ancho: 0.45, profundidad: 0.25, alto: 0.45, espesor: 0.018, num_repisas: 3 },
      { ancho: 1.2, profundidad: 0.5, alto: 0.8, espesor: 0.018, num_repisas: 3 },
      { ancho: 2.8, profundidad: 1.1, alto: 2.3, espesor: 0.036, num_repisas: 3 },
    ];

    for (const values of testEnvelopes) {
      const { resolved } = template.resolveParams(values);
      const model = template.buildModel(resolved, mats, template.defaultCategory);
      const shelves = model.primitives.filter((p) => p.id.startsWith('repisa_'));
      expect(shelves.length).toBe(3);

      // Verify exact assembly between sides (x1 == espesor, x2 == ancho - espesor) and strictly ordered non-overlapping Z
      let prevZFin = values.espesor;
      for (const s of shelves) {
        expect(s.kind).toBe('box');
        if (s.kind !== 'box') continue;
        expect(s.x1).toBeCloseTo(values.espesor, 4);
        expect(s.x2).toBeCloseTo(values.ancho - values.espesor, 4);
        expect(s.zFin - s.zIni).toBeCloseTo(0.018, 4);
        expect(s.zIni).toBeGreaterThan(prevZFin);
        prevZFin = s.zFin;
      }
      expect(prevZFin).toBeLessThan(values.alto - values.espesor);
    }

    // 2. Parameter-linked distribute repeat (`num_repisas`)
    const paramRepeat: SimpleRepeatConfig = {
      ...distRepeat,
      count: { mode: 'param', paramId: 'num_repisas' },
      startMargin: 0.04,
      endMargin: 0.02,
    };
    const paramBlock = compileSimpleRepeatBox(baseShelf, shelfAnchored, paramRepeat, env);
    const inferredParam = inferSimpleRepeatBlock(paramBlock, env);
    expect(inferredParam).not.toBeNull();
    expect(inferredParam!.repeat.count).toEqual({ mode: 'param', paramId: 'num_repisas' });
    expect(inferredParam!.repeat.startMargin).toBeCloseTo(0.04, 5);
    expect(inferredParam!.repeat.endMargin).toBeCloseTo(0.02, 5);

    // 3. Fixed-step repeat (every 100 mm from 50 mm start margin along X)
    const slatAnchored: AnchoredBoxSpec = {
      x: { anchor: 'start', size: { mode: 'fixed', meters: 0.024 }, offset: 0 },
      y: { anchor: 'start', size: { mode: 'fixed', meters: 0.018 }, offset: 0 },
      z: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0 },
    };
    const fixedStepCfg: SimpleRepeatConfig = {
      axis: 'X',
      count: { mode: 'fixed', count: 5 },
      mode: 'fixed_step',
      spanMode: 'full',
      startMargin: 0.05,
      endMargin: 0,
      stepMeters: 0.1,
    };
    const fixedBlock = compileSimpleRepeatBox(
      { ...baseShelf, id: 'liston' },
      slatAnchored,
      fixedStepCfg,
      env
    );
    const inferredFixed = inferSimpleRepeatBlock(fixedBlock, env);
    expect(inferredFixed).not.toBeNull();
    expect(inferredFixed!.repeat.mode).toBe('fixed_step');
    expect(inferredFixed!.repeat.axis).toBe('X');
    expect(inferredFixed!.repeat.stepMeters).toBeCloseTo(0.1, 5);
    expect(inferredFixed!.repeat.startMargin).toBeCloseTo(0.05, 5);

    const previewFixed = evaluateCustomTemplatePreview({
      ...spec,
      parts: [...spec.parts, fixedBlock],
    });
    expect(previewFixed.isValid).toBe(true);
    const slats = previewFixed.previewModel.primitives.filter((p) => p.id.startsWith('liston_'));
    expect(slats.length).toBe(5);
    if (slats[0].kind === 'box' && slats[1].kind === 'box') {
      expect(slats[0].x1).toBeCloseTo(0.05, 4);
      expect(slats[1].x1).toBeCloseTo(0.15, 4);
    }

    // 4. Unwrapping a simple repeat restores a clean standalone part without `${idx}`
    const unwrapped = unwrapSimpleRepeatToPart(inferred!, env);
    expect(unwrapped.id).toBe('repisa');
    expect(unwrapped.kind).toBe('box');
    expect(inferAnchoredBoxFromCustomBox(unwrapped as CustomBoxPartSpec, env)).not.toBeNull();
  });

  it('compiles and infers simple cylinder repeat blocks cleanly', () => {
    const spec = makeStarterSpec();
    const env = detectEnvelopeParams(spec);
    const baseCyl = createAnchoredDefaultCylinderPart('barrote', 'madera', env);
    const cylAnchored: AnchoredCylinderSpec = {
      axis: 'Z',
      diameterMeters: 0.02,
      span: { anchor: 'stretch_inner', size: { mode: 'thickness' }, offset: 0 },
      uCenter: { anchor: 'center', offset: 0 },
      vCenter: { anchor: 'start', offset: 0.05 },
    };
    const repCfg: SimpleRepeatConfig = {
      axis: 'X',
      count: { mode: 'fixed', count: 4 },
      mode: 'distribute',
      spanMode: 'inner',
      startMargin: 0,
      endMargin: 0,
      stepMeters: 0.1,
    };
    const block = compileSimpleRepeatCylinder(baseCyl, cylAnchored, repCfg, env);
    const inferred = inferSimpleRepeatBlock(block, env);
    expect(inferred).not.toBeNull();
    expect(inferred!.kind).toBe('cylinder');
    expect(inferred!.repeat.axis).toBe('X');
    expect(inferred!.repeat.count).toEqual({ mode: 'fixed', count: 4 });

    const preview = evaluateCustomTemplatePreview({ ...spec, parts: [...spec.parts, block] });
    expect(preview.isValid).toBe(true);
  });

  it('round-trips all 4 quick edge banding presets', () => {
    expect(inferEdgeBandingPreset(getEdgeBandingForPreset('none'))).toBe('none');
    expect(inferEdgeBandingPreset(getEdgeBandingForPreset('front_2mm'))).toBe('front_2mm');
    expect(inferEdgeBandingPreset(getEdgeBandingForPreset('front_2mm_3_045mm'))).toBe(
      'front_2mm_3_045mm'
    );
    expect(inferEdgeBandingPreset(getEdgeBandingForPreset('all_2mm'))).toBe('all_2mm');
    expect(inferEdgeBandingPreset({ length1: '0.45mm', length2: '2mm' })).toBe('custom');
  });
});
