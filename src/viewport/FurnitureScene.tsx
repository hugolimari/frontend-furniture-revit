import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContactShadows } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  Bounds3D,
  evalVisibilityParam,
  Language,
  MaterialSpec,
  MepConnectorKind,
  MepConnectorSpec,
  ModelIR,
  ModularBay3DGuide,
  ParamValue,
  UnitMode,
} from '../core';
import { PrimitiveMesh } from './PrimitiveMesh';
import { ViewportRenderMode } from './proceduralTextures';
import { CameraViewMode, ViewportControls } from './ViewportControls';
import {
  computeBoundsDimensions,
  computeHumanSilhouetteTransform,
  computeWallReferenceTransform,
  formatBoundsDimension,
  isPrimitiveVisibleInLod,
  LodSimulationMode,
} from './viewportHelpers';
import { ViewportHud, ViewportHudBuilderActions } from './ViewportHud';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

export interface ViewportCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
}

interface FurnitureSceneProps {
  model: ModelIR;
  resolvedParams: Record<string, ParamValue>;
  usageDirection: [number, number, number];
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  viewMode: CameraViewMode;
  onSelectViewMode?: (mode: CameraViewMode) => void;
  onFitView?: () => void;
  fitTrigger: number;
  language: Language;
  unitMode?: UnitMode;
  onRegisterCapture?: (captureFn: (() => ViewportCaptureResult | null) | null) => void;
  /** Optional external selection synchronization (e.g., Visual Custom Template Builder). */
  selectedPrimitiveIds?: readonly string[];
  /** Primitive IDs with B-Rep geometry errors to highlight exclusively in red. */
  errorPrimitiveIds?: readonly string[];
  /** Callback invoked when the user clicks a 3D piece (or clears selection on empty canvas). */
  onSelectPrimitive?: (primitiveId: string | null) => void;
  /** Optional 3D bay guide volumes for Modular Bay Builder 2D/3D selection sync. */
  modularBayGuides?: readonly ModularBay3DGuide[];
  /** Active selected modular bay ID highlighted in 3D. */
  selectedModularBayId?: string | null;
  /** Callback invoked when the user clicks an open/empty bay volume directly in 3D. */
  onSelectModularBay?: (bayId: string) => void;
  /** Optional contextual quick actions shown on the selected piece/bay HUD while Custom Builder is open. */
  hudBuilderActions?: ViewportHudBuilderActions | null;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function createFloorLabelTexture(
  text: string,
  textColor = '#9CA3AF',
  borderColor = '#2A2F38'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    ctx.fillStyle = textColor;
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
      <mesh position={frontPos} rotation={[0, 0, rotZ]} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[0.72, 0.135]} />
        <meshBasicMaterial map={frontTex} transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh position={backPos} rotation={[0, 0, rotZ]} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[0.72, 0.135]} />
        <meshBasicMaterial map={backTex} transparent opacity={0.6} depthWrite={false} />
      </mesh>
    </group>
  );
}

function ActiveBoundsOverlay3D({
  bounds,
  unitMode,
}: {
  bounds: Bounds3D;
  unitMode: UnitMode;
}) {
  const [minX, maxX, minY, maxY, minZ, maxZ] = bounds;
  const { dx, dy, dz } = computeBoundsDimensions(bounds);

  const labelX = `X ${formatBoundsDimension(dx, unitMode)}`;
  const labelY = `Y ${formatBoundsDimension(dy, unitMode)}`;
  const labelZ = `Z ${formatBoundsDimension(dz, unitMode)}`;

  const texX = useMemo(
    () => createFloorLabelTexture(labelX, '#FCA5A5', '#EF4444'),
    [labelX]
  );
  const texY = useMemo(
    () => createFloorLabelTexture(labelY, '#86EFAC', '#22C55E'),
    [labelY]
  );
  const texZ = useMemo(
    () => createFloorLabelTexture(labelZ, '#93C5FD', '#3B82F6'),
    [labelZ]
  );

  useEffect(() => {
    return () => {
      texX.dispose();
      texY.dispose();
      texZ.dispose();
    };
  }, [texX, texY, texZ]);

  if (dx <= 0 || dy <= 0 || dz <= 0) {
    return null;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const lineY = minY - 0.1;
  const lineX = maxX + 0.1;

  return (
    <group>
      {/* X dimension line */}
      <mesh position={[cx, lineY, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[dx, 0.006, 0.004]} />
        <meshBasicMaterial color="#EF4444" />
      </mesh>
      <mesh position={[minX, lineY, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.006, 0.06, 0.004]} />
        <meshBasicMaterial color="#EF4444" />
      </mesh>
      <mesh position={[maxX, lineY, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.006, 0.06, 0.004]} />
        <meshBasicMaterial color="#EF4444" />
      </mesh>
      <mesh position={[cx, lineY - 0.08, 0.006]} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[0.42, 0.08]} />
        <meshBasicMaterial map={texX} transparent opacity={0.92} depthWrite={false} />
      </mesh>

      {/* Y dimension line */}
      <mesh position={[lineX, cy, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.006, dy, 0.004]} />
        <meshBasicMaterial color="#22C55E" />
      </mesh>
      <mesh position={[lineX, minY, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 0.006, 0.004]} />
        <meshBasicMaterial color="#22C55E" />
      </mesh>
      <mesh position={[lineX, maxY, 0.004]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 0.006, 0.004]} />
        <meshBasicMaterial color="#22C55E" />
      </mesh>
      <mesh
        position={[lineX + 0.08, cy, 0.006]}
        rotation={[0, 0, Math.PI / 2]}
        raycast={NOOP_RAYCAST}
      >
        <planeGeometry args={[0.42, 0.08]} />
        <meshBasicMaterial map={texY} transparent opacity={0.92} depthWrite={false} />
      </mesh>

      {/* Z dimension line */}
      <mesh position={[lineX, lineY, cz]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.006, 0.006, dz]} />
        <meshBasicMaterial color="#3B82F6" />
      </mesh>
      <mesh position={[lineX, lineY, minZ]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 0.006, 0.006]} />
        <meshBasicMaterial color="#3B82F6" />
      </mesh>
      <mesh position={[lineX, lineY, maxZ]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.06, 0.006, 0.006]} />
        <meshBasicMaterial color="#3B82F6" />
      </mesh>
      <mesh
        position={[lineX + 0.24, lineY, cz]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={NOOP_RAYCAST}
      >
        <planeGeometry args={[0.42, 0.08]} />
        <meshBasicMaterial
          map={texZ}
          transparent
          opacity={0.92}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function WallReferenceMesh({
  bounds,
  frontSideLabel,
}: {
  bounds: Bounds3D;
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
}) {
  const { position, size } = useMemo(
    () => computeWallReferenceTransform(bounds, frontSideLabel),
    [bounds, frontSideLabel]
  );

  return (
    <group>
      <mesh position={position} raycast={NOOP_RAYCAST}>
        <boxGeometry args={size} />
        <meshStandardMaterial
          color="#475569"
          transparent
          opacity={0.22}
          depthWrite={false}
          roughness={0.9}
        />
      </mesh>
      <mesh
        position={[position[0], position[1], 0.003]}
        raycast={NOOP_RAYCAST}
      >
        <boxGeometry args={[size[0], size[1], 0.006]} />
        <meshBasicMaterial color="#64748B" transparent opacity={0.45} depthWrite={false} />
      </mesh>
    </group>
  );
}

function HumanScaleSilhouette({
  bounds,
  frontSideLabel,
}: {
  bounds: Bounds3D;
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
}) {
  const { position, rotationZ } = useMemo(
    () => computeHumanSilhouetteTransform(bounds, frontSideLabel),
    [bounds, frontSideLabel]
  );

  const labelTex = useMemo(
    () => createFloorLabelTexture('1.75 m', '#93C5FD', '#3B82F6'),
    []
  );

  useEffect(() => {
    return () => {
      labelTex.dispose();
    };
  }, [labelTex]);

  return (
    <group position={position} rotation={[0, 0, rotationZ]}>
      {/* Left & Right legs (z: 0 -> 0.86) */}
      <mesh position={[-0.08, 0, 0.43]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.11, 0.13, 0.86]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh position={[0.08, 0, 0.43]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.11, 0.13, 0.86]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {/* Torso (z: 0.86 -> 1.44) */}
      <mesh position={[0, 0, 1.15]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.34, 0.18, 0.58]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {/* Left & Right arms (z: 0.84 -> 1.42) */}
      <mesh position={[-0.22, 0, 1.13]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.08, 0.1, 0.58]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <mesh position={[0.22, 0, 1.13]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.08, 0.1, 0.58]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      {/* Neck (z: 1.44 -> 1.52) */}
      <mesh position={[0, 0, 1.48]} rotation={[Math.PI / 2, 0, 0]} raycast={NOOP_RAYCAST}>
        <cylinderGeometry args={[0.055, 0.06, 0.08, 16]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {/* Head (center 1.635, radius 0.115 -> top exactly at 1.750 m) */}
      <mesh position={[0, 0, 1.635]} raycast={NOOP_RAYCAST}>
        <sphereGeometry args={[0.115, 20, 16]} />
        <meshStandardMaterial color="#60A5FA" transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {/* Height scale bar 1.75 m */}
      <mesh position={[0.32, 0, 0.875]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.006, 0.006, 1.75]} />
        <meshBasicMaterial color="#3B82F6" transparent opacity={0.7} />
      </mesh>
      <mesh position={[0.32, 0, 1.75]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.08, 0.006, 0.006]} />
        <meshBasicMaterial color="#3B82F6" transparent opacity={0.85} />
      </mesh>
      <mesh
        position={[0.32, 0, 1.84]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={NOOP_RAYCAST}
      >
        <planeGeometry args={[0.34, 0.075]} />
        <meshBasicMaterial
          map={labelTex}
          transparent
          opacity={0.9}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

const MEP_KIND_COLOR: Record<MepConnectorKind, string> = {
  cold_water: '#38BDF8',
  hot_water: '#EF4444',
  sanitary: '#22C55E',
  electrical: '#F59E0B',
  data: '#A855F7',
};

function MepConnectorMarker({ connector }: { connector: MepConnectorSpec }) {
  const color = MEP_KIND_COLOR[connector.kind];
  const radius = Math.max(0.016, Math.min(0.03, (connector.diameterMeters ?? 0.024) * 0.6));

  const quaternion = useMemo(() => {
    const dir = new THREE.Vector3(
      connector.normal[0],
      connector.normal[1],
      connector.normal[2]
    );
    if (dir.lengthSq() < 1e-8) {
      dir.set(0, 0, -1);
    } else {
      dir.normalize();
    }
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    return q;
  }, [connector.normal]);

  return (
    <group position={connector.position} quaternion={quaternion}>
      {/* Base connection collar */}
      <mesh raycast={NOOP_RAYCAST}>
        <sphereGeometry args={[radius, 16, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.35}
          roughness={0.35}
          metalness={0.2}
        />
      </mesh>
      {/* Outward flow/orientation shaft */}
      <mesh position={[0, 0.045, 0]} raycast={NOOP_RAYCAST}>
        <cylinderGeometry args={[0.0055, 0.0055, 0.075, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      {/* Outward arrowhead cone */}
      <mesh position={[0, 0.095, 0]} raycast={NOOP_RAYCAST}>
        <coneGeometry args={[0.015, 0.032, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

function MepConnectorMarkers({ connectors }: { connectors: MepConnectorSpec[] }) {
  if (connectors.length === 0) return null;
  return (
    <group name="mep-connectors-group">
      {connectors.map((c) => (
        <MepConnectorMarker key={c.id} connector={c} />
      ))}
    </group>
  );
}

function ModularBayGuideVolume({
  guide,
  isSelected,
  isHovered,
  onSelect,
  onHoverChange,
}: {
  guide: ModularBay3DGuide;
  isSelected: boolean;
  isHovered: boolean;
  onSelect?: (bayId: string) => void;
  onHoverChange: (bayId: string, hovered: boolean) => void;
}) {
  const dx = Math.max(0.01, guide.x2 - guide.x1 - 0.006);
  const dy = Math.max(0.01, guide.y2 - guide.y1 - 0.006);
  const dz = Math.max(0.01, guide.z2 - guide.z1 - 0.006);
  const cx = (guide.x1 + guide.x2) * 0.5;
  const cy = (guide.y1 + guide.y2) * 0.5;
  const cz = (guide.z1 + guide.z2) * 0.5;

  const edgesGeom = useMemo(() => {
    const box = new THREE.BoxGeometry(dx, dy, dz);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [dx, dy, dz]);

  useEffect(() => {
    return () => {
      edgesGeom.dispose();
    };
  }, [edgesGeom]);

  const showOutline = isSelected || isHovered;

  return (
    <group position={[cx, cy, cz]}>
      {/* Clickable subtle hit volume for open/empty bays */}
      {guide.isOpenFront && onSelect ? (
        <mesh
          onClick={(e) => {
            e.stopPropagation();
            onSelect(guide.bayId);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHoverChange(guide.bayId, true);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            onHoverChange(guide.bayId, false);
          }}
        >
          <boxGeometry args={[dx, dy, dz]} />
          <meshBasicMaterial
            color={isSelected ? '#3B82F6' : '#60A5FA'}
            transparent
            opacity={isSelected ? 0.14 : isHovered ? 0.1 : guide.isEmpty ? 0.035 : 0.01}
            depthWrite={false}
          />
        </mesh>
      ) : (
        isSelected && (
          <mesh raycast={NOOP_RAYCAST}>
            <boxGeometry args={[dx, dy, dz]} />
            <meshBasicMaterial
              color="#3B82F6"
              transparent
              opacity={0.12}
              depthWrite={false}
            />
          </mesh>
        )
      )}

      {showOutline && (
        <lineSegments geometry={edgesGeom} raycast={NOOP_RAYCAST}>
          <lineBasicMaterial
            color={isSelected ? '#60A5FA' : '#93C5FD'}
            transparent
            opacity={isSelected ? 0.92 : 0.55}
          />
        </lineSegments>
      )}
    </group>
  );
}

function OriginTriad() {
  return (
    <group position={[0, 0, 0.003]}>
      <mesh position={[0.15, 0, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.3, 0.008, 0.008]} />
        <meshBasicMaterial color="#EF4444" />
      </mesh>
      <mesh position={[0, 0.15, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.008, 0.3, 0.008]} />
        <meshBasicMaterial color="#22C55E" />
      </mesh>
      <mesh position={[0, 0, 0.15]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.008, 0.008, 0.3]} />
        <meshBasicMaterial color="#3B82F6" />
      </mesh>
    </group>
  );
}

function ViewportCaptureBridge({
  activeBounds,
  usageDirection,
  gridGroupRef,
  overlaysGroupRef,
  furnitureGroupRef,
  onRegisterCapture,
}: {
  activeBounds: Bounds3D;
  usageDirection: [number, number, number];
  gridGroupRef: RefObject<THREE.Group | null>;
  overlaysGroupRef: RefObject<THREE.Group | null>;
  furnitureGroupRef: RefObject<THREE.Group | null>;
  onRegisterCapture?: (captureFn: (() => ViewportCaptureResult | null) | null) => void;
}) {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    if (!onRegisterCapture) return;

    const captureCleanIsometric = (): ViewportCaptureResult | null => {
      const canvas = gl.domElement;
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        return null;
      }

      const prevBackground = scene.background;
      const gridGroup = gridGroupRef.current;
      const overlaysGroup = overlaysGroupRef.current;
      const furnitureGroup = furnitureGroupRef.current;
      const prevGridVisible = gridGroup ? gridGroup.visible : true;
      const prevOverlaysVisible = overlaysGroup ? overlaysGroup.visible : true;

      const savedEmissives: Array<{ mat: THREE.MeshStandardMaterial; intensity: number }> = [];
      if (furnitureGroup) {
        furnitureGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
            if (obj.material.emissiveIntensity !== 0) {
              savedEmissives.push({ mat: obj.material, intensity: obj.material.emissiveIntensity });
              obj.material.emissiveIntensity = 0;
            }
          }
        });
      }

      try {
        if (gridGroup) gridGroup.visible = false;
        if (overlaysGroup) overlaysGroup.visible = false;
        scene.background = new THREE.Color('#F8FAFC');

        const [minX, maxX, minY, maxY, minZ, maxZ] = activeBounds;
        const cx = (minX + maxX) * 0.5;
        const cy = (minZ + maxZ) * 0.5;
        const cz = -(minY + maxY) * 0.5;
        const spanX = Math.max(0.3, maxX - minX);
        const spanY = Math.max(0.3, maxZ - minZ);
        const spanZ = Math.max(0.3, maxY - minY);
        const radius = Math.max(0.45, Math.hypot(spanX, spanY, spanZ) * 0.5);

        const dir = new THREE.Vector3(
          usageDirection[0],
          usageDirection[2],
          -usageDirection[1]
        );
        if (dir.lengthSq() < 1e-6) {
          dir.set(1, 0.7, 1);
        }
        dir.normalize();

        const aspect = canvas.width / canvas.height;
        const isoCam = new THREE.PerspectiveCamera(40, aspect, 0.05, Math.max(120, radius * 14));
        const target = new THREE.Vector3(cx, cy, cz);
        isoCam.up.set(0, 1, 0);
        isoCam.position.copy(target).addScaledVector(dir, radius * 2.55);
        isoCam.lookAt(target);
        isoCam.updateProjectionMatrix();

        gl.render(scene, isoCam);
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) {
          return null;
        }
        return { dataUrl, width: canvas.width, height: canvas.height };
      } catch {
        return null;
      } finally {
        scene.background = prevBackground;
        if (gridGroup) gridGroup.visible = prevGridVisible;
        if (overlaysGroup) overlaysGroup.visible = prevOverlaysVisible;
        for (const item of savedEmissives) {
          item.mat.emissiveIntensity = item.intensity;
        }
        gl.render(scene, camera);
      }
    };

    onRegisterCapture(captureCleanIsometric);
    return () => onRegisterCapture(null);
  }, [
    gl,
    scene,
    camera,
    activeBounds,
    usageDirection,
    gridGroupRef,
    overlaysGroupRef,
    furnitureGroupRef,
    onRegisterCapture,
  ]);

  return null;
}

export function FurnitureScene({
  model,
  resolvedParams,
  usageDirection,
  frontSideLabel,
  viewMode,
  onSelectViewMode,
  onFitView,
  fitTrigger,
  language,
  unitMode = 'm',
  onRegisterCapture,
  selectedPrimitiveIds,
  errorPrimitiveIds,
  onSelectPrimitive,
  modularBayGuides,
  selectedModularBayId,
  onSelectModularBay,
  hudBuilderActions = null,
}: FurnitureSceneProps) {
  const gridGroupRef = useRef<THREE.Group | null>(null);
  const overlaysGroupRef = useRef<THREE.Group | null>(null);
  const furnitureGroupRef = useRef<THREE.Group | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [renderMode, setRenderMode] = useState<ViewportRenderMode>('cad');
  const [showBounds, setShowBounds] = useState(true);
  const [lodMode, setLodMode] = useState<LodSimulationMode>('all');
  const [showWall, setShowWall] = useState(false);
  const [showHuman, setShowHuman] = useState(false);
  const [showMep, setShowMep] = useState(true);
  const [selectedPrimitiveId, setSelectedPrimitiveId] = useState<string | null>(null);
  const [hoveredPrimitiveId, setHoveredPrimitiveId] = useState<string | null>(null);
  const [hoveredBayId, setHoveredBayId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPrimitiveId(null);
    setHoveredPrimitiveId(null);
    setHoveredBayId(null);
  }, [model.templateId]);

  const handleHoverChange = useCallback((primitiveId: string, hovered: boolean) => {
    setHoveredPrimitiveId((prev) => {
      if (hovered) return primitiveId;
      return prev === primitiveId ? null : prev;
    });
  }, []);

  const handleBayHoverChange = useCallback((bayId: string, hovered: boolean) => {
    setHoveredBayId((prev) => {
      if (hovered) return bayId;
      return prev === bayId ? null : prev;
    });
  }, []);

  const materialMap = useMemo(() => {
    const map: Record<string, MaterialSpec> = {};
    for (const m of model.materials) {
      map[m.id] = m;
    }
    return map;
  }, [model.materials]);

  const primitiveVisibility = useMemo(() => {
    let hiddenByLodCount = 0;
    const entries = model.primitives.map((prim) => {
      const paramVisible = evalVisibilityParam(
        prim.visibilityParamId,
        resolvedParams,
        model.derivedParams
      );
      const lodVisible = isPrimitiveVisibleInLod(prim.lod, lodMode);
      if (paramVisible && !lodVisible) {
        hiddenByLodCount += 1;
      }
      return {
        primitive: prim,
        visible: paramVisible && lodVisible,
      };
    });
    return { entries, hiddenByLodCount };
  }, [model.primitives, model.derivedParams, resolvedParams, lodMode]);

  const activeConnectors = useMemo(() => {
    if (!model.connectors || model.connectors.length === 0) return [];
    return model.connectors.filter((c) =>
      evalVisibilityParam(c.visibilityParamId, resolvedParams, model.derivedParams)
    );
  }, [model.connectors, model.derivedParams, resolvedParams]);

  const errorIdSet = useMemo(() => new Set(errorPrimitiveIds ?? []), [errorPrimitiveIds]);

  const activeSelectedIdSet = useMemo(() => {
    if (selectedPrimitiveIds !== undefined) {
      return new Set(selectedPrimitiveIds);
    }
    return selectedPrimitiveId ? new Set([selectedPrimitiveId]) : new Set<string>();
  }, [selectedPrimitiveIds, selectedPrimitiveId]);

  const selectedPrimitive = useMemo(() => {
    if (activeSelectedIdSet.size === 0) return null;
    if (selectedPrimitiveId && activeSelectedIdSet.has(selectedPrimitiveId)) {
      const exact = primitiveVisibility.entries.find(
        (item) => item.primitive.id === selectedPrimitiveId && item.visible
      );
      if (exact) return exact.primitive;
    }
    const match = primitiveVisibility.entries.find(
      (item) => activeSelectedIdSet.has(item.primitive.id) && item.visible
    );
    return match ? match.primitive : null;
  }, [primitiveVisibility.entries, activeSelectedIdSet, selectedPrimitiveId]);

  useEffect(() => {
    if (selectedPrimitiveIds === undefined && selectedPrimitiveId && !selectedPrimitive) {
      setSelectedPrimitiveId(null);
    }
  }, [selectedPrimitiveIds, selectedPrimitiveId, selectedPrimitive]);

  const selectedMaterial = selectedPrimitive
    ? materialMap[selectedPrimitive.materialId] ?? null
    : null;

  const gridCenter = useMemo(() => {
    const [minX, maxX, minY, maxY] = model.fullBounds;
    return [(minX + maxX) * 0.5, 0, -(minY + maxY) * 0.5] as [number, number, number];
  }, [model.fullBounds]);

  const activeDims = useMemo(
    () => computeBoundsDimensions(model.activeBounds),
    [model.activeBounds]
  );

  const shadowScale = Math.max(4.5, Math.max(activeDims.dx, activeDims.dy) * 2.8);
  const shadowFar = Math.max(2.6, activeDims.dz * 2.2);
  const shadowKey = `${model.templateId}:${model.activeBounds.join(',')}:${model.primitives.length}:${lodMode}`;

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
      <div
        data-testid="viewport-container"
        data-render-mode={renderMode}
        data-brep-error-count={errorIdSet.size}
        data-brep-error-ids={Array.from(errorIdSet).join(',')}
        data-selected-bay-id={selectedModularBayId ?? ''}
        className={`relative h-full w-full ${
          renderMode === 'presentation' ? 'bg-[#181C22]' : 'bg-[#0E1013]'
        } ${hoveredPrimitiveId || hoveredBayId ? 'cursor-pointer' : ''}`}
      >
        <Canvas
          shadows
          dpr={[1, 2]}
          onPointerMissed={() => {
            setSelectedPrimitiveId(null);
            onSelectPrimitive?.(null);
          }}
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
          {renderMode === 'presentation' ? (
            <>
              <color attach="background" args={['#181C22']} />
              <hemisphereLight args={['#F8FAFC', '#334155', 0.92]} />
              <directionalLight
                position={[4.5, 7.5, 5.5]}
                intensity={1.55}
                color="#FFF7ED"
                castShadow
                shadow-mapSize-width={1024}
                shadow-mapSize-height={1024}
                shadow-bias={-0.0004}
              />
              <directionalLight position={[-5, 4.5, 2.5]} intensity={0.68} color="#DBEAFE" />
              <directionalLight position={[-2, 5, -6]} intensity={0.55} color="#E2E8F0" />
            </>
          ) : (
            <>
              <color attach="background" args={['#0E1013']} />
              <ambientLight intensity={0.75} />
              <directionalLight position={[5, 8, 6]} intensity={1.15} castShadow />
              <directionalLight position={[-4, 4, -5]} intensity={0.45} />
            </>
          )}

          <group ref={gridGroupRef}>
            {renderMode === 'presentation' ? (
              <>
                <mesh
                  rotation={[-Math.PI / 2, 0, 0]}
                  position={[gridCenter[0], -0.003, gridCenter[2]]}
                  receiveShadow
                  raycast={NOOP_RAYCAST}
                >
                  <circleGeometry args={[Math.max(7, shadowScale * 1.6), 48]} />
                  <meshStandardMaterial color="#1D222B" roughness={0.94} metalness={0.02} />
                </mesh>
                <ContactShadows
                  key={shadowKey}
                  position={[gridCenter[0], 0.001, gridCenter[2]]}
                  opacity={0.52}
                  scale={shadowScale}
                  blur={2.1}
                  far={shadowFar}
                  resolution={256}
                  frames={1}
                  color="#07090C"
                />
              </>
            ) : (
              <gridHelper
                args={[14, 28, '#2A2F38', '#1A1E24']}
                position={[gridCenter[0], -0.001, gridCenter[2]]}
              />
            )}
          </group>

          {/* Root rotation -90 deg on X keeps 1:1 parity with Revit Z-up coordinates */}
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <group ref={overlaysGroupRef}>
              <OriginTriad />
              <FloorOrientationMarkers
                bounds={model.fullBounds}
                frontSideLabel={frontSideLabel}
                language={language}
              />
              {showBounds && (
                <ActiveBoundsOverlay3D bounds={model.activeBounds} unitMode={unitMode} />
              )}
              {showWall && (
                <WallReferenceMesh bounds={model.fullBounds} frontSideLabel={frontSideLabel} />
              )}
              {showHuman && (
                <HumanScaleSilhouette bounds={model.fullBounds} frontSideLabel={frontSideLabel} />
              )}
              {showMep && activeConnectors.length > 0 && (
                <MepConnectorMarkers connectors={activeConnectors} />
              )}
              {modularBayGuides && modularBayGuides.length > 0 && (
                <group name="modular-bay-guides-group">
                  {modularBayGuides.map((guide) => (
                    <ModularBayGuideVolume
                      key={guide.bayId}
                      guide={guide}
                      isSelected={selectedModularBayId === guide.bayId}
                      isHovered={hoveredBayId === guide.bayId}
                      onSelect={onSelectModularBay}
                      onHoverChange={handleBayHoverChange}
                    />
                  ))}
                </group>
              )}
            </group>
            <group ref={furnitureGroupRef}>
              {primitiveVisibility.entries.map(({ primitive, visible }) => {
                const mat = materialMap[primitive.materialId] ?? model.materials[0];
                const isSelected = activeSelectedIdSet.has(primitive.id);
                const isError = errorIdSet.has(primitive.id);
                return (
                  <PrimitiveMesh
                    key={primitive.id}
                    primitive={primitive}
                    material={mat}
                    visible={visible}
                    renderMode={renderMode}
                    isSelected={isSelected}
                    isError={isError}
                    onSelect={(id) => {
                      if (onSelectPrimitive) {
                        setSelectedPrimitiveId(id);
                        onSelectPrimitive(id);
                      } else {
                        setSelectedPrimitiveId((prev) => (prev === id ? null : id));
                      }
                    }}
                    onHoverChange={handleHoverChange}
                  />
                );
              })}
            </group>
          </group>

          <ViewportCaptureBridge
            activeBounds={model.activeBounds}
            usageDirection={usageDirection}
            gridGroupRef={gridGroupRef}
            overlaysGroupRef={overlaysGroupRef}
            furnitureGroupRef={furnitureGroupRef}
            onRegisterCapture={onRegisterCapture}
          />

          <ViewportControls
            templateId={model.templateId}
            viewMode={viewMode}
            activeBounds={model.activeBounds}
            usageDirection={usageDirection}
            frontSideLabel={frontSideLabel}
            fitTrigger={fitTrigger}
          />
        </Canvas>

        <ViewportHud
          activeBounds={model.activeBounds}
          unitMode={unitMode}
          language={language}
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
          onFitView={onFitView}
          renderMode={renderMode}
          onChangeRenderMode={setRenderMode}
          showBounds={showBounds}
          onToggleBounds={() => setShowBounds((prev) => !prev)}
          lodMode={lodMode}
          onChangeLodMode={setLodMode}
          showWall={showWall}
          onToggleWall={() => setShowWall((prev) => !prev)}
          showHuman={showHuman}
          onToggleHuman={() => setShowHuman((prev) => !prev)}
          showMep={showMep}
          mepCount={activeConnectors.length}
          onToggleMep={() => setShowMep((prev) => !prev)}
          selectedPrimitive={selectedPrimitive}
          selectedMaterial={selectedMaterial}
          onClearSelection={() => {
            setSelectedPrimitiveId(null);
            onSelectPrimitive?.(null);
          }}
          hiddenByLodCount={primitiveVisibility.hiddenByLodCount}
          errorPrimitiveCount={errorIdSet.size}
          isSelectedError={selectedPrimitive ? errorIdSet.has(selectedPrimitive.id) : false}
          builderActions={hudBuilderActions}
        />
      </div>
    </WebGLErrorBoundary>
  );
}
