// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHITECTURAL_FINISHES,
  compileRevit2027,
  estanteriaTemplate,
  getStudioPresetsForTemplate,
  ModelIR,
} from '../../core';
import { exportModelGlb } from '../../services/meshExporters';
import { buildDefaultParams } from '../../services/storage';
import { buildMaterialParams } from '../../viewport/primitiveGeometry';
import { InspectorPanel } from '../InspectorPanel';

function extractGlbJsonChunk(glb: ArrayBuffer): {
  materials?: Array<{
    name?: string;
    pbrMetallicRoughness?: {
      roughnessFactor?: number;
      metallicFactor?: number;
    };
  }>;
} {
  const view = new DataView(glb);
  const jsonLength = view.getUint32(12, true);
  const jsonBytes = new Uint8Array(glb, 20, jsonLength);
  return JSON.parse(new TextDecoder().decode(jsonBytes));
}

describe('Part 4 UI: architectural material finishes, PBR, Revit & GLB propagation', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders architectural finish presets and shininess/smoothness sliders in Materials tab', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = estanteriaTemplate.buildModel(resolved, mats);
    const onApplyMaterialPreset = vi.fn();
    const onChangeMaterialFinish = vi.fn();

    act(() => {
      root.render(
        <InspectorPanel
          template={estanteriaTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={[]}
          model={model}
          materialsMap={mats}
          category={estanteriaTemplate.defaultCategory}
          studioPresets={getStudioPresetsForTemplate(estanteriaTemplate.id)}
          autoIdentity={{
            typeName: model.typeName,
            description: model.identity.description,
            typeComments: model.identity.typeComments,
          }}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onChangeMaterialFinish={onChangeMaterialFinish}
          onApplyMaterialPreset={onApplyMaterialPreset}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeIdentity={() => {}}
          onResetIdentity={() => {}}
        />
      );
    });

    const materialsTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Materiales')
    );
    expect(materialsTabBtn).toBeDefined();
    act(() => {
      materialsTabBtn?.click();
    });

    // All 7 architectural finish presets are offered
    for (const preset of ARCHITECTURAL_FINISHES) {
      expect(
        container.querySelector(`[data-testid="finish-preset-estructura-${preset.id}"]`)
      ).not.toBeNull();
    }

    const brassBtn = container.querySelector(
      '[data-testid="finish-preset-estructura-laton"]'
    ) as HTMLButtonElement | null;
    expect(brassBtn).not.toBeNull();
    act(() => {
      brassBtn?.click();
    });
    expect(onApplyMaterialPreset).toHaveBeenCalledTimes(1);
    expect(onApplyMaterialPreset).toHaveBeenCalledWith(
      'estructura',
      expect.objectContaining({
        id: 'laton',
        shininess: 110,
        smoothness: 84,
      })
    );

    const shininessSlider = container.querySelector(
      '#mat-shininess-estructura'
    ) as HTMLInputElement | null;
    const smoothnessSlider = container.querySelector(
      '#mat-smoothness-estructura'
    ) as HTMLInputElement | null;
    expect(shininessSlider).not.toBeNull();
    expect(smoothnessSlider).not.toBeNull();

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(shininessSlider, '102');
      shininessSlider?.dispatchEvent(new Event('change', { bubbles: true }));
      setter?.call(smoothnessSlider, '88');
      smoothnessSlider?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(onChangeMaterialFinish).toHaveBeenCalledWith('estructura', { shininess: 102 });
    expect(onChangeMaterialFinish).toHaveBeenCalledWith('estructura', { smoothness: 88 });
  });

  it('propagates shininess & smoothness changes to Three.js PBR, Revit .py PAYLOAD_B64, and .GLB', async () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );

    const brassFinish = ARCHITECTURAL_FINISHES.find((f) => f.id === 'laton')!;
    const updatedMats = {
      ...mats,
      estructura: {
        ...mats.estructura,
        rgb: brassFinish.rgb,
        shininess: brassFinish.shininess,
        smoothness: brassFinish.smoothness,
      },
    };

    const defaultPbr = buildMaterialParams(mats.estructura);
    const brassPbr = buildMaterialParams(updatedMats.estructura);
    expect(brassPbr.roughness).toBeLessThan(defaultPbr.roughness);
    expect(brassPbr.metalness).toBeGreaterThan(defaultPbr.metalness);

    const model = estanteriaTemplate.buildModel(resolved, updatedMats);
    const py = compileRevit2027(model);
    const match = py.match(/^PAYLOAD_B64 = \(([\s\S]*?)\)$/m);
    expect(match).not.toBeNull();
    const b64Clean = match![1].replace(/[^A-Za-z0-9+/=]/g, '');
    const parsedPayload = JSON.parse(
      Buffer.from(b64Clean, 'base64').toString('utf-8')
    ) as ModelIR;
    const revitMat = parsedPayload.materials.find((m) => m.id === 'estructura');
    expect(revitMat?.shininess).toBe(brassFinish.shininess);
    expect(revitMat?.smoothness).toBe(brassFinish.smoothness);
    expect(revitMat?.rgb).toEqual(brassFinish.rgb);

    const glb = await exportModelGlb(model);
    const gltf = extractGlbJsonChunk(glb);
    const glbEstructura = gltf.materials?.find(
      (m) => m.name === mats.estructura.revitName
    );
    expect(glbEstructura).toBeDefined();
    expect(glbEstructura?.pbrMetallicRoughness?.roughnessFactor).toBeCloseTo(
      brassPbr.roughness,
      3
    );
    expect(glbEstructura?.pbrMetallicRoughness?.metallicFactor).toBeCloseTo(
      brassPbr.metalness,
      3
    );
  });
});
