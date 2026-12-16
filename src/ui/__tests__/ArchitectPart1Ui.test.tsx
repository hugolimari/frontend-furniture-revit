// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  estanteriaTemplate,
  filterTemplatesCatalog,
  getRevitCategoryLabel,
  getStudioPresetsForTemplate,
  listTemplates,
} from '../../core';
import { buildDefaultParams } from '../../services/storage';
import { ExportModal } from '../ExportModal';
import { InspectorPanel } from '../InspectorPanel';
import { TemplateCatalogModal } from '../TemplateCatalogModal';
import { TopBar } from '../TopBar';

describe('Architect Builder Plan — Part 1: Architectural Language & Export Organization', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('maps Revit BuiltInCategory IDs to human architectural labels in ES/EN and enables catalog search', () => {
    expect(getRevitCategoryLabel('OST_Furniture', 'es')).toBe('Mobiliario');
    expect(getRevitCategoryLabel('OST_Casework', 'es')).toBe('Carpintería fija / Obra');
    expect(getRevitCategoryLabel('OST_PlumbingFixtures', 'es')).toBe('Aparatos sanitarios');
    expect(getRevitCategoryLabel('OST_GenericModel', 'es')).toBe('Modelo genérico');

    expect(getRevitCategoryLabel('OST_Furniture', 'en')).toBe('Furniture');
    expect(getRevitCategoryLabel('OST_Casework', 'en')).toBe('Casework / Millwork');

    const matches = filterTemplatesCatalog(listTemplates(), { query: 'carpinteria' });
    expect(matches.some((t) => t.id === 'cocina_modular')).toBe(true);
    expect(matches.some((t) => t.id === 'closet_vestidor')).toBe(true);
  });

  it('uses architect-friendly TopBar CTAs without exposing .py jargon', () => {
    act(() => {
      root.render(
        <TopBar
          templates={[estanteriaTemplate]}
          activeTemplateId={estanteriaTemplate.id}
          onSelectTemplate={() => {}}
          unitMode="m"
          onChangeUnitMode={() => {}}
          language="es"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onToggleCustomBuilder={() => {}}
        />
      );
    });

    const exportBtn = container.querySelector('[data-testid="topbar-export-btn"]');
    const builderBtn = container.querySelector('[data-testid="topbar-custom-builder-btn"]');
    expect(exportBtn?.textContent?.trim()).toBe('Exportar');
    expect(exportBtn?.textContent).not.toContain('.py');
    expect(builderBtn?.textContent).toContain('Crear mueble');
  });

  it('organizes ExportModal into 3 architectural sections and displays friendly category name', () => {
    const { resolved } = estanteriaTemplate.resolveParams(buildDefaultParams(estanteriaTemplate));
    const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = estanteriaTemplate.buildModel(resolved, mats, 'OST_Casework');

    act(() => {
      root.render(<ExportModal isOpen={true} onClose={() => {}} model={model} language="es" />);
    });

    expect(container.querySelector('[data-testid="export-section-revit"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="export-section-docs"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="export-section-interop"]')).not.toBeNull();

    const revitSec = container.querySelector('[data-testid="export-section-revit"]');
    expect(revitSec?.textContent).toContain('Carpintería fija / Obra');
    expect(revitSec?.textContent).not.toContain('OST_Casework');
  });

  it('renders human category labels and clean BIM labels in InspectorPanel and TemplateCatalogModal', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = estanteriaTemplate.buildModel(resolved, mats);

    act(() => {
      root.render(
        <>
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
            onResetMaterials={() => {}}
            onChangeCategory={() => {}}
            onChangeIdentity={() => {}}
            onResetIdentity={() => {}}
          />
          <TemplateCatalogModal
            isOpen={true}
            onClose={() => {}}
            templates={listTemplates()}
            activeTemplateId="estanteria"
            onSelectTemplate={() => {}}
            language="es"
            unitMode="m"
          />
        </>
      );
    });

    const revitTab = container.querySelector(
      '[data-testid="inspector-tab-revit"]'
    ) as HTMLButtonElement;
    expect(revitTab.textContent).toBe('Revit / BIM');
    act(() => {
      revitTab.click();
    });

    const select = container.querySelector('#revit-category') as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent);
    expect(optionTexts).toEqual([
      'Mobiliario',
      'Carpintería fija / Obra',
      'Aparatos sanitarios',
      'Modelo genérico',
    ]);
    expect(container.querySelector('label[for="bim-description"]')?.textContent).toBe('Descripción');
    expect(container.querySelector('label[for="bim-description"]')?.getAttribute('title')).toContain(
      'ALL_MODEL_DESCRIPTION'
    );

    const catalogModal = container.querySelector('[data-testid="template-catalog-modal"]');
    expect(catalogModal?.textContent).toContain('Mobiliario');
    expect(catalogModal?.textContent).not.toContain('OST_Furniture');
  });
});
