import { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { Language, MaterialSpec, ModelIR, ParamValue, evalVisibilityParam } from '../core';
import { PrimitiveMesh } from './PrimitiveMesh';
import { CameraViewMode, ViewportControls } from './ViewportControls';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

interface FurnitureSceneProps {
  model: ModelIR;
  resolvedParams: Record<string, ParamValue>;
  usageDirection: [number, number, number];
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  viewMode: CameraViewMode;
  fitTrigger: number;
  language: Language;
}

function createFloorLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#2A2F38';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    ctx.fillStyle = '#9CA3AF';
    ctx.font = '600 32px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function FloorOrientationMarkers({
  bounds,
  frontSideLabel,
  language,
}: {
  bounds: ModelIR['fullBounds'];
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  language: Language;
}) {
  const frontText = language === 'es' ? 'FRENTE' : 'FRONT';
  const backText = language === 'es' ? 'MURO / POSTERIOR' : 'WALL / BACK';

  const frontTex = useMemo(() => createFloorLabelTexture(frontText), [frontText]);
  const backTex = useMemo(() => createFloorLabelTexture(backText), [backText]);

  useEffect(() => {
    return () => {
      frontTex.dispose();
      backTex.dispose();
    };
  }, [frontTex, backTex]);

  const [minX, maxX, minY, maxY] = bounds;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const offset = 0.28;

  let frontPos: [number, number, number] = [cx, minY - offset, 0.002];
  let backPos: [number, number, number] = [cx, maxY + offset, 0.002];
  let rotZ = 0;

  if (frontSideLabel === '+Y') {
    frontPos = [cx, maxY + offset, 0.002];
    backPos = [cx, minY - offset, 0.002];
  } else if (frontSideLabel === '+X') {
    frontPos = [maxX + offset, cy, 0.002];
    backPos = [minX - offset, cy, 0.002];
    rotZ = Math.PI / 2;
  } else if (frontSideLabel === '-X') {
    frontPos = [minX - offset, cy, 0.002];
    backPos = [maxX + offset, cy, 0.002];
    rotZ = Math.PI / 2;
  }

  return (
    <group>
      <mesh position={frontPos} rotation={[0, 0, rotZ]}>
        <planeGeometry args={[0.72, 0.135]} />
        <meshBasicMaterial map={frontTex} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh position={backPos} rotation={[0, 0, rotZ]}>
        <planeGeometry args={[0.72, 0.135]} />
        <meshBasicMaterial map={backTex} transparent opacity={0.6} depthWrite={false} />
      </mesh>
    </group>
  );
}

function OriginTriad() {
  return (
    <group position={[0, 0, 0.003]}>
      <mesh position={[0.15, 0, 0]}>
        <boxGeometry args={[0.3, 0.008, 0.008]} />
        <meshBasicMaterial color="#EF4444" />
      </mesh>
      <mesh position={[0, 0.15, 0]}>
        <boxGeometry args={[0.008, 0.3, 0.008]} />
        <meshBasicMaterial color="#22C55E" />
      </mesh>
      <mesh position={[0, 0, 0.15]}>
        <boxGeometry args={[0.008, 0.008, 0.3]} />
        <meshBasicMaterial color="#3B82F6" />
      </mesh>
    </group>
  );
}

export function FurnitureScene({
  model,
  resolvedParams,
  usageDirection,
  frontSideLabel,
  viewMode,
  fitTrigger,
  language,
}: FurnitureSceneProps) {
  const [contextLost, setContextLost] = useState(false);

  const materialMap = useMemo(() => {
    const map: Record<string, MaterialSpec> = {};
    for (const m of model.materials) {
      map[m.id] = m;
    }
    return map;
  }, [model.materials]);

  const gridCenter = useMemo(() => {
    const [minX, maxX, minY, maxY] = model.fullBounds;
    return [(minX + maxX) * 0.5, 0, -(minY + maxY) * 0.5] as [number, number, number];
  }, [model.fullBounds]);

  if (contextLost) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#0E1013] p-6 text-center">
        <div className="max-w-md border border-[#2A2F38] bg-[#141619] p-5">
          <p className="font-mono-cad text-sm font-semibold text-[#E5E7EB]">
            {language === 'es' ? 'Contexto WebGL perdido' : 'WebGL context lost'}
          </p>
          <p className="mt-2 text-xs text-[#9CA3AF]">
            {language === 'es'
              ? 'El visor 3D se detuvo en este entorno gráfico. La configuración y exportación a Revit (.py) siguen disponibles.'
              : 'The 3D viewport stopped in this graphics environment. Configuration and Revit (.py) export remain available.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <WebGLErrorBoundary
      fallbackTitle={language === 'es' ? 'Visor 3D no disponible' : '3D Viewport unavailable'}
      fallbackDescription={
        language === 'es'
          ? 'No se pudo inicializar WebGL. Puedes seguir configurando parámetros y exportar el script .py.'
          : 'WebGL could not be initialized. You can still configure parameters and export the .py script.'
      }
    >
      <div className="relative h-full w-full bg-[#0E1013]">
        <Canvas
          shadows
          dpr={[1, 2]}
          onCreated={({ gl }) => {
            const dom = gl.domElement;
            dom.addEventListener(
              'webglcontextlost',
              (ev) => {
                ev.preventDefault();
                setContextLost(true);
              },
              false
            );
          }}
        >
          <color attach="background" args={['#0E1013']} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[5, 8, 6]} intensity={1.15} castShadow />
          <directionalLight position={[-4, 4, -5]} intensity={0.45} />

          <gridHelper
            args={[14, 28, '#2A2F38', '#1A1E24']}
            position={[gridCenter[0], -0.001, gridCenter[2]]}
          />

          {/* Root rotation -90 deg on X keeps 1:1 parity with Revit Z-up coordinates */}
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <OriginTriad />
            <FloorOrientationMarkers
              bounds={model.fullBounds}
              frontSideLabel={frontSideLabel}
              language={language}
            />
            {model.primitives.map((prim) => {
              const mat = materialMap[prim.materialId] ?? model.materials[0];
              const isVisible = evalVisibilityParam(
                prim.visibilityParamId,
                resolvedParams,
                model.derivedParams
              );
              return (
                <PrimitiveMesh
                  key={prim.id}
                  primitive={prim}
                  material={mat}
                  visible={isVisible}
                />
              );
            })}
          </group>

          <ViewportControls
            templateId={model.templateId}
            viewMode={viewMode}
            activeBounds={model.activeBounds}
            usageDirection={usageDirection}
            frontSideLabel={frontSideLabel}
            fitTrigger={fitTrigger}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
