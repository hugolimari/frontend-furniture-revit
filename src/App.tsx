import { useMemo, useState } from 'react';
import { estanteriaTemplate, MaterialSpec, ParamValue } from './core';
import { FurnitureScene } from './viewport/FurnitureScene';
import { CameraViewMode } from './viewport/ViewportControls';

const VIEW_MODES: Array<{ id: CameraViewMode; label: string }> = [
  { id: 'iso', label: 'Iso' },
  { id: 'plan', label: 'Planta' },
  { id: 'front', label: 'Frente' },
  { id: 'back', label: 'Posterior' },
];

export default function App() {
  const [viewMode, setViewMode] = useState<CameraViewMode>('iso');
  const [fitTrigger, setFitTrigger] = useState(0);

  const defaultRaw = useMemo(() => {
    const raw: Record<string, ParamValue> = {};
    for (const p of estanteriaTemplate.params) {
      raw[p.id] = p.defaultValue;
    }
    return raw;
  }, []);

  const defaultMaterials = useMemo(() => {
    const map: Record<string, MaterialSpec> = {};
    for (const m of estanteriaTemplate.defaultMaterials) {
      map[m.id] = m;
    }
    return map;
  }, []);

  const { resolved } = useMemo(
    () => estanteriaTemplate.resolveParams(defaultRaw),
    [defaultRaw]
  );

  const model = useMemo(
    () => estanteriaTemplate.buildModel(resolved, defaultMaterials),
    [resolved, defaultMaterials]
  );

  return (
    <div className="flex h-screen w-screen flex-col bg-[#0E1013] text-[#E5E7EB]">
      <header className="flex h-[44px] items-center justify-between border-b border-[#2A2F38] bg-[#141619] px-4">
        <div className="flex items-center gap-3">
          <span className="font-mono-cad text-xs font-semibold tracking-wider text-[#E5E7EB]">
            MUEBLEGEN // REVIT 2027
          </span>
          <span className="border border-[#2A2F38] px-1.5 py-0.5 font-mono-cad text-[11px] text-[#9CA3AF]">
            {estanteriaTemplate.label.es}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`border px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
                viewMode === m.id
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              {m.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFitTrigger((v) => v + 1)}
            className="ml-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 font-mono-cad text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            Encuadrar
          </button>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        <FurnitureScene
          model={model}
          resolvedParams={resolved}
          usageDirection={estanteriaTemplate.viewportHint.usageDirection}
          frontSideLabel={estanteriaTemplate.viewportHint.frontSideLabel}
          viewMode={viewMode}
          fitTrigger={fitTrigger}
          language="es"
        />
      </main>
    </div>
  );
}
