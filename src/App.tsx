import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getTemplateById,
  listTemplates,
  MaterialSpec,
  ParamValue,
  RevitCategoryId,
  WorkspacePresetV1,
} from './core';
import {
  buildDefaultMaterialsMap,
  buildDefaultParams,
  loadWorkspaceState,
  saveWorkspaceState,
} from './services/storage';
import { ExportModal } from './ui/ExportModal';
import { InspectorPanel } from './ui/InspectorPanel';
import { TopBar } from './ui/TopBar';
import { FurnitureScene } from './viewport/FurnitureScene';
import { CameraViewMode } from './viewport/ViewportControls';

export default function App() {
  const templates = useMemo(() => listTemplates(), []);
  const [workspace, setWorkspace] = useState<WorkspacePresetV1>(() => loadWorkspaceState());
  const [viewMode, setViewMode] = useState<CameraViewMode>('iso');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const latestWorkspaceRef = useRef(workspace);
  latestWorkspaceRef.current = workspace;

  // Debounced persistence (250 ms) + flush on unload
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspaceState(workspace);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [workspace]);

  useEffect(() => {
    const handleUnload = () => {
      saveWorkspaceState(latestWorkspaceRef.current);
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, []);

  const activeTemplate = useMemo(
    () => getTemplateById(workspace.activeTemplateId) ?? templates[0],
    [workspace.activeTemplateId, templates]
  );

  const rawParams = useMemo(
    () => workspace.paramsByTemplate[activeTemplate.id] ?? buildDefaultParams(activeTemplate),
    [workspace.paramsByTemplate, activeTemplate]
  );

  const materialsMap = useMemo(() => {
    const overrides = workspace.materialsByTemplate[activeTemplate.id] ?? {};
    const map: Record<string, MaterialSpec> = {};
    for (const def of activeTemplate.defaultMaterials) {
      const rgb = overrides[def.id] ?? def.rgb;
      map[def.id] = { ...def, rgb };
    }
    return map;
  }, [workspace.materialsByTemplate, activeTemplate]);

  const activeCategory =
    workspace.categoryOverrides[activeTemplate.id] ?? activeTemplate.defaultCategory;

  const { resolved, notices } = useMemo(
    () => activeTemplate.resolveParams(rawParams),
    [activeTemplate, rawParams]
  );

  const model = useMemo(
    () => activeTemplate.buildModel(resolved, materialsMap, activeCategory),
    [activeTemplate, resolved, materialsMap, activeCategory]
  );

  const handleChangeParam = (paramId: string, value: ParamValue) => {
    setWorkspace((prev) => ({
      ...prev,
      paramsByTemplate: {
        ...prev.paramsByTemplate,
        [activeTemplate.id]: {
          ...(prev.paramsByTemplate[activeTemplate.id] ?? buildDefaultParams(activeTemplate)),
          [paramId]: value,
        },
      },
    }));
  };

  const handleChangeMaterialRgb = (materialId: string, rgb: [number, number, number]) => {
    setWorkspace((prev) => ({
      ...prev,
      materialsByTemplate: {
        ...prev.materialsByTemplate,
        [activeTemplate.id]: {
          ...(prev.materialsByTemplate[activeTemplate.id] ??
            buildDefaultMaterialsMap(activeTemplate)),
          [materialId]: rgb,
        },
      },
    }));
  };

  const handleResetMaterials = () => {
    setWorkspace((prev) => ({
      ...prev,
      materialsByTemplate: {
        ...prev.materialsByTemplate,
        [activeTemplate.id]: buildDefaultMaterialsMap(activeTemplate),
      },
    }));
  };

  const handleChangeCategory = (cat: RevitCategoryId) => {
    setWorkspace((prev) => ({
      ...prev,
      categoryOverrides: {
        ...prev.categoryOverrides,
        [activeTemplate.id]: cat,
      },
    }));
  };

  const handleResetTemplate = () => {
    setWorkspace((prev) => ({
      ...prev,
      categoryOverrides: {
        ...prev.categoryOverrides,
        [activeTemplate.id]: activeTemplate.defaultCategory,
      },
      paramsByTemplate: {
        ...prev.paramsByTemplate,
        [activeTemplate.id]: buildDefaultParams(activeTemplate),
      },
      materialsByTemplate: {
        ...prev.materialsByTemplate,
        [activeTemplate.id]: buildDefaultMaterialsMap(activeTemplate),
      },
    }));
    setFitTrigger((v) => v + 1);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0E1013] text-[#E5E7EB]">
      <TopBar
        templates={templates}
        activeTemplateId={activeTemplate.id}
        onSelectTemplate={(id) => {
          setWorkspace((prev) => ({ ...prev, activeTemplateId: id }));
          setFitTrigger((v) => v + 1);
        }}
        viewMode={viewMode}
        onSelectViewMode={setViewMode}
        onFitView={() => setFitTrigger((v) => v + 1)}
        unitMode={workspace.unitMode}
        onChangeUnitMode={(unitMode) => setWorkspace((prev) => ({ ...prev, unitMode }))}
        language={workspace.language}
        onChangeLanguage={(language) => setWorkspace((prev) => ({ ...prev, language }))}
        onResetTemplate={handleResetTemplate}
        onOpenExport={() => setIsExportOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden">
        <main className="relative flex-1 overflow-hidden">
          <FurnitureScene
            model={model}
            resolvedParams={resolved}
            usageDirection={activeTemplate.viewportHint.usageDirection}
            frontSideLabel={activeTemplate.viewportHint.frontSideLabel}
            viewMode={viewMode}
            fitTrigger={fitTrigger}
            language={workspace.language}
          />
        </main>

        <InspectorPanel
          template={activeTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={notices}
          model={model}
          materialsMap={materialsMap}
          category={activeCategory}
          language={workspace.language}
          unitMode={workspace.unitMode}
          onChangeParam={handleChangeParam}
          onChangeMaterialRgb={handleChangeMaterialRgb}
          onResetMaterials={handleResetMaterials}
          onChangeCategory={handleChangeCategory}
        />
      </div>

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        model={model}
        language={workspace.language}
      />
    </div>
  );
}
