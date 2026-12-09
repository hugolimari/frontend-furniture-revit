import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  getTemplateById,
  listTemplates,
  MaterialSpec,
  ParamValue,
  RevitCategoryId,
  WorkspacePresetV1,
} from './core';
import { translate } from './i18n/strings';
import { downloadPresetJsonFile, parseImportedPresetJson } from './services/presets';
import {
  buildDefaultMaterialsMap,
  buildDefaultParams,
  loadWorkspaceState,
  saveWorkspaceState,
} from './services/storage';
import { ErrorBoundary } from './ui/ErrorBoundary';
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
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [presetBanner, setPresetBanner] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);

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

  const handleImportJsonFile = async (file: File) => {
    const raw = await file.text();
    const result = parseImportedPresetJson(raw);
    if (!result.ok) {
      setPresetBanner({
        kind: 'error',
        message: translate(workspace.language, result.errorKey),
      });
      return;
    }
    setWorkspace(result.preset);
    setFitTrigger((v) => v + 1);
    setPresetBanner({
      kind: 'ok',
      message:
        result.notices.length > 0
          ? translate(result.preset.language, 'presets.clampedNotice', {
              count: result.notices.length,
            })
          : translate(result.preset.language, 'presets.importedNotice'),
    });
  };

  const handleExportJson = () => {
    downloadPresetJsonFile(workspace);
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
        isInspectorOpen={isInspectorOpen}
        onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
        onResetTemplate={handleResetTemplate}
        onImportJsonFile={handleImportJsonFile}
        onExportJson={handleExportJson}
        onOpenExport={() => setIsExportOpen(true)}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <main className="relative min-w-0 flex-1 overflow-hidden">
          {presetBanner && (
            <div
              role="status"
              className={`absolute left-3 top-3 z-20 flex items-center gap-2 border px-3 py-1.5 text-xs ${
                presetBanner.kind === 'error'
                  ? 'border-[#EF4444]/60 bg-[#141619] text-[#FCA5A5]'
                  : 'border-[#2563EB]/60 bg-[#141619] text-[#E5E7EB]'
              }`}
            >
              <span>{presetBanner.message}</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPresetBanner(null)}
                className="text-[#9CA3AF] hover:text-[#E5E7EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <ErrorBoundary
            scope="viewport"
            language={workspace.language}
            onReset={handleResetTemplate}
            resetKeys={[activeTemplate.id, resolved, model]}
          >
            <FurnitureScene
              model={model}
              resolvedParams={resolved}
              usageDirection={activeTemplate.viewportHint.usageDirection}
              frontSideLabel={activeTemplate.viewportHint.frontSideLabel}
              viewMode={viewMode}
              fitTrigger={fitTrigger}
              language={workspace.language}
            />
          </ErrorBoundary>
        </main>

        {isInspectorOpen && (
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
        )}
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
