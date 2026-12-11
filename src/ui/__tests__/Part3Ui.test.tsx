// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { estanteriaTemplate, lavamanosTemplate } from '../../core';
import { buildDefaultParams } from '../../services/storage';
import { ViewportHud } from '../../viewport/ViewportHud';
import {
  computeBoundsDimensions,
  computeHumanSilhouetteTransform,
  computeWallReferenceTransform,
  formatBoundsDimension,
  getPrimitiveDimensionsMm,
  isPrimitiveVisibleInLod,
  resolveViewportShortcut,
} from '../../viewport/viewportHelpers';
import { DraggableNumberInput } from '../DraggableNumberInput';

describe('Part 3: architectural viewport, LOD simulator, shortcuts & piece HUD', () => {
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

  it('displays live activeBounds dimensions in m and mm inside ViewportHud', () => {
    const raw = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(raw);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = estanteriaTemplate.buildModel(resolved, mats);
    const { dx, dy, dz } = computeBoundsDimensions(model.activeBounds);

    act(() => {
      root.render(
        <ViewportHud
          activeBounds={model.activeBounds}
          unitMode="m"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });

    expect(container.querySelector('[data-testid="bounds-dim-x"]')?.textContent).toContain(
      formatBoundsDimension(dx, 'm')
    );
    expect(container.querySelector('[data-testid="bounds-dim-y"]')?.textContent).toContain(
      formatBoundsDimension(dy, 'm')
    );
    expect(container.querySelector('[data-testid="bounds-dim-z"]')?.textContent).toContain(
      formatBoundsDimension(dz, 'm')
    );

    act(() => {
      root.render(
        <ViewportHud
          activeBounds={model.activeBounds}
          unitMode="mm"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });

    expect(container.querySelector('[data-testid="bounds-dim-x"]')?.textContent).toContain(
      `${Math.round(dx * 1000)} mm`
    );
    expect(container.querySelector('[data-testid="bounds-dim-y"]')?.textContent).toContain(
      `${Math.round(dy * 1000)} mm`
    );
    expect(container.querySelector('[data-testid="bounds-dim-z"]')?.textContent).toContain(
      `${Math.round(dz * 1000)} mm`
    );
  });

  it('hides plinths in Plan mode and siphons/faucets in Coarse mode according to LodVisibility', () => {
    const { resolved: estResolved } = estanteriaTemplate.resolveParams(
      buildDefaultParams(estanteriaTemplate)
    );
    const estMats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const estModel = estanteriaTemplate.buildModel(estResolved, estMats);
    const estHiddenInPlan = estModel.primitives.filter(
      (p) => !isPrimitiveVisibleInLod(p.lod, 'plan')
    );
    expect(estHiddenInPlan.length).toBeGreaterThan(0);
    expect(estHiddenInPlan.some((p) => p.id.includes('zocalo'))).toBe(true);

    const { resolved: lavResolved } = lavamanosTemplate.resolveParams(
      buildDefaultParams(lavamanosTemplate)
    );
    const lavMats = Object.fromEntries(
      lavamanosTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const lavModel = lavamanosTemplate.buildModel(lavResolved, lavMats);
    const lavHiddenInCoarse = lavModel.primitives.filter(
      (p) => !isPrimitiveVisibleInLod(p.lod, 'coarse')
    );
    const lavHiddenInPlan = lavModel.primitives.filter(
      (p) => !isPrimitiveVisibleInLod(p.lod, 'plan')
    );
    expect(lavHiddenInCoarse.some((p) => p.id.includes('sifon'))).toBe(true);
    expect(lavHiddenInPlan.some((p) => p.id.includes('sifon'))).toBe(true);

    const onChangeLodMode = vi.fn();
    act(() => {
      root.render(
        <ViewportHud
          activeBounds={lavModel.activeBounds}
          unitMode="m"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="plan"
          onChangeLodMode={onChangeLodMode}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={lavHiddenInPlan.length}
        />
      );
    });

    expect(container.querySelector('[data-testid="lod-hidden-count"]')?.textContent).toBe(
      `-${lavHiddenInPlan.length}`
    );

    const coarseBtn = container.querySelector(
      '[data-testid="lod-mode-coarse"]'
    ) as HTMLButtonElement;
    act(() => {
      coarseBtn.click();
    });
    expect(onChangeLodMode).toHaveBeenCalledWith('coarse');
  });

  it('supports Lateral (left/right) view toggle in ViewportHud camera bar', () => {
    const onSelectViewMode = vi.fn();
    act(() => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.6, 0, 0.35, 0, 2.0]}
          unitMode="m"
          language="es"
          viewMode="iso"
          onSelectViewMode={onSelectViewMode}
          onFitView={() => {}}
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });

    const lateralBtn = container.querySelector(
      '[data-testid="view-lateral-btn"]'
    ) as HTMLButtonElement;
    expect(lateralBtn).not.toBeNull();
    act(() => {
      lateralBtn.click();
    });
    expect(onSelectViewMode).toHaveBeenCalledWith('left');

    act(() => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.6, 0, 0.35, 0, 2.0]}
          unitMode="m"
          language="es"
          viewMode="left"
          onSelectViewMode={onSelectViewMode}
          onFitView={() => {}}
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });

    const lateralBtnActive = container.querySelector(
      '[data-testid="view-lateral-btn"]'
    ) as HTMLButtonElement;
    expect(lateralBtnActive.textContent).toContain('I');
    act(() => {
      lateralBtnActive.click();
    });
    expect(onSelectViewMode).toHaveBeenCalledWith('right');
  });

  it('maps 1-5 and F shortcuts while ignoring focused DraggableNumberInput / select / textarea', () => {
    expect(resolveViewportShortcut({ key: '1', target: document.body }, 'iso')).toEqual({
      type: 'view',
      mode: 'iso',
    });
    expect(resolveViewportShortcut({ key: '2', target: document.body }, 'iso')).toEqual({
      type: 'view',
      mode: 'plan',
    });
    expect(resolveViewportShortcut({ key: '3', target: document.body }, 'iso')).toEqual({
      type: 'view',
      mode: 'front',
    });
    expect(resolveViewportShortcut({ key: '4', target: document.body }, 'iso')).toEqual({
      type: 'view',
      mode: 'back',
    });
    expect(resolveViewportShortcut({ key: '5', target: document.body }, 'iso')).toEqual({
      type: 'view',
      mode: 'left',
    });
    expect(resolveViewportShortcut({ key: '5', target: document.body }, 'left')).toEqual({
      type: 'view',
      mode: 'right',
    });
    expect(resolveViewportShortcut({ key: 'f', target: document.body }, 'iso')).toEqual({
      type: 'fit',
    });
    expect(
      resolveViewportShortcut({ key: 'f', ctrlKey: true, target: document.body }, 'iso')
    ).toBeNull();
    expect(
      resolveViewportShortcut({ key: '1', target: document.body }, 'iso', true)
    ).toBeNull();

    // Render DraggableNumberInput and verify typing inside its input never fires shortcuts
    act(() => {
      root.render(
        <DraggableNumberInput
          id="p-width"
          label="Ancho"
          value={1.6}
          min={0.6}
          max={3.0}
          step={0.05}
          unitMode="m"
          language="es"
          onChange={() => {}}
        />
      );
    });

    const inputEl = container.querySelector('#p-width') as HTMLInputElement;
    act(() => {
      inputEl.focus();
    });
    expect(resolveViewportShortcut({ key: '2', target: inputEl }, 'iso', false, inputEl)).toBeNull();
    expect(resolveViewportShortcut({ key: 'f', target: inputEl }, 'iso', false, inputEl)).toBeNull();

    const selectEl = document.createElement('select');
    const textareaEl = document.createElement('textarea');
    expect(resolveViewportShortcut({ key: '3', target: selectEl }, 'iso')).toBeNull();
    expect(resolveViewportShortcut({ key: '5', target: textareaEl }, 'iso')).toBeNull();
  });

  it('renders selected piece HUD with id, materialId, and mm dimensions and computes scale transforms', () => {
    const { resolved } = estanteriaTemplate.resolveParams(
      buildDefaultParams(estanteriaTemplate)
    );
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = estanteriaTemplate.buildModel(resolved, mats);
    const prim = model.primitives[0];
    const dims = getPrimitiveDimensionsMm(prim);
    const onClearSelection = vi.fn();

    act(() => {
      root.render(
        <ViewportHud
          activeBounds={model.activeBounds}
          unitMode="m"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={true}
          onToggleWall={() => {}}
          showHuman={true}
          onToggleHuman={() => {}}
          selectedPrimitive={prim}
          selectedMaterial={mats[prim.materialId] ?? null}
          onClearSelection={onClearSelection}
          hiddenByLodCount={0}
        />
      );
    });

    const hud = container.querySelector('[data-testid="selected-piece-hud"]');
    expect(hud).not.toBeNull();
    expect(hud?.textContent).toContain(prim.id);
    expect(hud?.textContent).toContain(prim.materialId);
    expect(hud?.textContent).toContain(`${dims.dxMm} × ${dims.dyMm} × ${dims.dzMm} mm`);

    const closeBtn = hud?.querySelector('button[aria-label="Deseleccionar pieza"]') as HTMLButtonElement;
    act(() => {
      closeBtn.click();
    });
    expect(onClearSelection).toHaveBeenCalledTimes(1);

    // Wall & human transforms should stay clear of furniture bounds
    const wall = computeWallReferenceTransform(model.fullBounds, '-Y');
    expect(wall.position[1]).toBeGreaterThan(model.fullBounds[3]);
    expect(wall.size[2]).toBeGreaterThanOrEqual(2.6);

    const human = computeHumanSilhouetteTransform(model.fullBounds, '+Y');
    expect(human.position[1]).toBeGreaterThan(model.fullBounds[3]);
    expect(human.position[2]).toBe(0);
  });
});
