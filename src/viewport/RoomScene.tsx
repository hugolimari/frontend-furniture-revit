import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContactShadows } from '@react-three/drei';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Grid3x3,
  Layers,
  Magnet,
  Maximize2,
  Move,
  Ruler,
  Sparkles,
} from 'lucide-react';
import * as THREE from 'three';
import {
  Bounds3D,
  computeDynamicClearanceDimensions,
  computeSnappedPlacement,
  degToRad,
  DoorSwingGeometry,
  evalVisibilityParam,
  Language,
  MaterialSpec,
  OBB2D,
  OpeningWorldFrame3D,
  RoomCirculationIssue,
  RoomClearanceDimension,
  RoomCollisionIssue,
  RoomEvaluationResult,
  RoomInstanceEvaluation,
  RoomSceneSpecV1,
  SnapMatch,
  UnitMode,
  Vec2,
  Vec3,
  WallSolidBox3D,
} from '../core';
import { translate } from '../i18n/strings';
import { PrimitiveMesh } from './PrimitiveMesh';
import { ViewportRenderMode } from './proceduralTextures';
import { CameraViewMode, ViewportControls } from './ViewportControls';
import { formatBoundsDimension } from './viewportHelpers';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

export type RoomWallDisplayMode = 'translucent' | 'cutaway' | 'solid';

interface RoomSceneProps {
  scene: RoomSceneSpecV1;
  evaluation: RoomEvaluationResult;
  selectedInstanceId: string | null;
  onSelectInstance: (instanceId: string | null) => void;
  onMoveInstance?: (instanceId: string, nextPosition: Vec3) => void;
  onDragInstanceStart?: (instanceId: string) => void;
  onDragInstanceEnd?: (instanceId: string, moved: boolean) => void;
  viewMode: CameraViewMode;
  onSelectViewMode?: (mode: CameraViewMode) => void;
  onFitView?: () => void;
  fitTrigger: number;
  language: Language;
  unitMode: UnitMode;
}

interface ActiveRoomDragState {
  instanceId: string;
  z: number;
  rotationDeg: number;
  localBounds: Bounds3D;
  grabOffsetX: number;
  grabOffsetY: number;
  startClientX: number;
  startClientY: number;
  hasMoved: boolean;
}

const DRAG_ACTIVATION_PX = 3;
const DRAG_MIN_RAY_DIR_Y = 0.025;
const DRAG_BOUND_MARGIN_M = 1.0;

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const CUTAWAY_HEIGHT_METERS = 1.15;

function createBadgeTexture(
  text: string,
  textColor: string,
  borderColor: string,
  bgColor = 'rgba(14, 16, 19, 0.90)'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = bgColor;
    ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.fillStyle = textColor;
    ctx.font = '700 34px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function WallBoxMesh({
  box,
  wallMode,
  renderMode,
}: {
  box: WallSolidBox3D;
  wallMode: RoomWallDisplayMode;
  renderMode: ViewportRenderMode;
}) {
  const [minX, maxX, minY, maxY, minZ, maxZ] = box.bounds;
  const effectiveMaxZ =
    wallMode === 'cutaway' ? Math.min(maxZ, CUTAWAY_HEIGHT_METERS) : maxZ;
  const dz = effectiveMaxZ - minZ;
  const dx = maxX - minX;
  const dy = maxY - minY;

  const geometry = useMemo(() => new THREE.BoxGeometry(Math.max(0.01, dx), Math.max(0.01, dy), Math.max(0.01, dz)), [dx, dy, dz]);
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry, 25), [geometry]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      edges.dispose();
    };
  }, [geometry, edges]);

  if (dz <= 0.005 || dx <= 0.005 || dy <= 0.005) {
    return null;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + effectiveMaxZ) * 0.5;
  const isTranslucent = wallMode === 'translucent';
  const baseColor = renderMode === 'presentation' ? '#64748B' : '#334155';

  return (
    <mesh
      geometry={geometry}
      position={[cx, cy, cz]}
      raycast={NOOP_RAYCAST}
      castShadow={!isTranslucent}
      receiveShadow
    >
      <meshStandardMaterial
        color={baseColor}
        roughness={0.86}
        metalness={0.04}
        transparent={isTranslucent}
        opacity={isTranslucent ? 0.28 : 0.94}
        depthWrite={!isTranslucent}
      />
      <lineSegments geometry={edges} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial
          color={isTranslucent ? '#94A3B8' : '#475569'}
          transparent
          opacity={isTranslucent ? 0.55 : 0.7}
        />
      </lineSegments>
    </mesh>
  );
}

function OpeningGlazingMesh({
  frame,
  wallMode,
}: {
  frame: OpeningWorldFrame3D;
  wallMode: RoomWallDisplayMode;
}) {
  if (frame.kind !== 'window_opening') return null;

  const [minX, maxX, minY, maxY, minZ, maxZ] = frame.bounds;
  const effectiveMaxZ =
    wallMode === 'cutaway' ? Math.min(maxZ, CUTAWAY_HEIGHT_METERS) : maxZ;
  const dz = effectiveMaxZ - minZ;
  if (dz <= 0.02) return null;

  const isHorizontal = frame.wall === 'north' || frame.wall === 'south';
  const spanX = isHorizontal ? Math.max(0.05, maxX - minX) : 0.025;
  const spanY = isHorizontal ? 0.025 : Math.max(0.05, maxY - minY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + effectiveMaxZ) * 0.5;

  const glassGeo = useMemo(() => new THREE.BoxGeometry(spanX, spanY, dz), [spanX, spanY, dz]);
  const edges = useMemo(() => new THREE.EdgesGeometry(glassGeo, 20), [glassGeo]);

  useEffect(() => {
    return () => {
      glassGeo.dispose();
      edges.dispose();
    };
  }, [glassGeo, edges]);

  return (
    <mesh geometry={glassGeo} position={[cx, cy, cz]} raycast={NOOP_RAYCAST}>
      <meshStandardMaterial
        color="#38BDF8"
        emissive="#0284C7"
        emissiveIntensity={0.18}
        transparent
        opacity={0.26}
        roughness={0.15}
        metalness={0.1}
        depthWrite={false}
      />
      <lineSegments geometry={edges} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial color="#7DD3FC" transparent opacity={0.85} />
      </lineSegments>
    </mesh>
  );
}

function DoorSwingOverlay3D({
  swing,
  isColliding,
  wallMode,
}: {
  swing: DoorSwingGeometry;
  isColliding: boolean;
  wallMode: RoomWallDisplayMode;
}) {
  const leafHeight =
    wallMode === 'cutaway' ? Math.min(swing.height, CUTAWAY_HEIGHT_METERS) : swing.height;

  const sectorGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(swing.hingePoint[0], swing.hingePoint[1]);
    for (const [x, y] of swing.arcPoints) {
      shape.lineTo(x, y);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [swing.hingePoint, swing.arcPoints]);

  const arcLineGeo = useMemo(() => {
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(swing.hingePoint[0], swing.hingePoint[1], 0.012),
      ...swing.arcPoints.map(([x, y]) => new THREE.Vector3(x, y, 0.012)),
      new THREE.Vector3(swing.hingePoint[0], swing.hingePoint[1], 0.012),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [swing.hingePoint, swing.arcPoints]);

  useEffect(() => {
    return () => {
      sectorGeo.dispose();
      arcLineGeo.dispose();
    };
  }, [sectorGeo, arcLineGeo]);

  const leafMidX = (swing.hingePoint[0] + swing.openTipPoint[0]) * 0.5;
  const leafMidY = (swing.hingePoint[1] + swing.openTipPoint[1]) * 0.5;
  const leafAngle = Math.atan2(
    swing.openTipPoint[1] - swing.hingePoint[1],
    swing.openTipPoint[0] - swing.hingePoint[0]
  );

  const swingColor = isColliding ? '#EF4444' : '#38BDF8';

  return (
    <group name={`door-swing-${swing.openingId}`}>
      {/* 2D floor sweep sector */}
      <mesh geometry={sectorGeo} position={[0, 0, 0.009]} raycast={NOOP_RAYCAST}>
        <meshBasicMaterial
          color={swingColor}
          transparent
          opacity={isColliding ? 0.34 : 0.14}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Swing arc perimeter outline */}
      <lineLoop geometry={arcLineGeo} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial color={swingColor} transparent opacity={isColliding ? 0.98 : 0.8} />
      </lineLoop>
      {/* 3D door leaf standing open along the sweep end edge */}
      <mesh
        position={[leafMidX, leafMidY, leafHeight * 0.5]}
        rotation={[0, 0, leafAngle]}
        raycast={NOOP_RAYCAST}
      >
        <boxGeometry args={[swing.radius, 0.042, leafHeight]} />
        <meshStandardMaterial
          color={isColliding ? '#DC2626' : '#B4885B'}
          emissive={isColliding ? '#EF4444' : '#000000'}
          emissiveIntensity={isColliding ? 0.35 : 0}
          roughness={0.62}
          transparent={wallMode === 'translucent'}
          opacity={wallMode === 'translucent' ? 0.72 : 0.96}
        />
      </mesh>
    </group>
  );
}

function ObbFloorOutline({
  obb,
  color,
  fillOpacity = 0,
  z = 0.008,
}: {
  obb: OBB2D;
  color: string;
  fillOpacity?: number;
  z?: number;
}) {
  const lineGeo = useMemo(() => {
    const pts = obb.corners.map(([x, y]) => new THREE.Vector3(x, y, z));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [obb.corners, z]);

  const fillGeo = useMemo(() => {
    if (fillOpacity <= 0) return null;
    const shape = new THREE.Shape();
    const [c0, c1, c2, c3] = obb.corners;
    shape.moveTo(c0[0], c0[1]);
    shape.lineTo(c1[0], c1[1]);
    shape.lineTo(c2[0], c2[1]);
    shape.lineTo(c3[0], c3[1]);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [obb.corners, fillOpacity]);

  useEffect(() => {
    return () => {
      lineGeo.dispose();
      fillGeo?.dispose();
    };
  }, [lineGeo, fillGeo]);

  return (
    <group>
      {fillGeo && (
        <mesh geometry={fillGeo} position={[0, 0, z - 0.002]} raycast={NOOP_RAYCAST}>
          <meshBasicMaterial
            color={color}
            transparent
            opacity={fillOpacity}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      <lineLoop geometry={lineGeo} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial color={color} />
      </lineLoop>
    </group>
  );
}

function FloorDimensionSegment({
  from,
  to,
  label,
  color,
  textColor,
  z = 0.02,
}: {
  from: Vec3;
  to: Vec3;
  label: string;
  color: string;
  textColor: string;
  z?: number;
}) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const midX = (from[0] + to[0]) * 0.5;
  const midY = (from[1] + to[1]) * 0.5;

  const badgeTex = useMemo(
    () => createBadgeTexture(label, textColor, color),
    [label, textColor, color]
  );

  useEffect(() => {
    return () => {
      badgeTex.dispose();
    };
  }, [badgeTex]);

  if (len < 0.04) return null;

  // Keep floor label right-side up for readability
  const textRot = angle > Math.PI * 0.5 || angle < -Math.PI * 0.5 ? angle + Math.PI : angle;

  return (
    <group>
      {/* Main bar */}
      <mesh position={[midX, midY, z]} rotation={[0, 0, angle]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[len, 0.012, 0.006]} />
        <meshBasicMaterial color={color} />
      </mesh>
      {/* End ticks */}
      <mesh position={[from[0], from[1], z]} rotation={[0, 0, angle]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.012, 0.09, 0.008]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[to[0], to[1], z]} rotation={[0, 0, angle]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.012, 0.09, 0.008]} />
        <meshBasicMaterial color={color} />
      </mesh>
      {/* Badge */}
      <mesh position={[midX, midY, z + 0.008]} rotation={[0, 0, textRot]} raycast={NOOP_RAYCAST}>
        <planeGeometry args={[Math.min(0.54, Math.max(0.32, len * 0.72)), 0.095]} />
        <meshBasicMaterial
          map={badgeTex}
          transparent
          opacity={0.96}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function CollisionBeacon3D({ issue }: { issue: RoomCollisionIssue }) {
  const [x, y] = issue.point;
  return (
    <group position={[x, y, 0.025]}>
      <mesh raycast={NOOP_RAYCAST}>
        <ringGeometry args={[0.06, 0.11, 24]} />
        <meshBasicMaterial color="#EF4444" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.25]} raycast={NOOP_RAYCAST}>
        <cylinderGeometry args={[0.012, 0.012, 0.5, 10]} />
        <meshBasicMaterial color="#EF4444" transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

function RoomFurnitureGroup({
  item,
  isSelected,
  isDragging,
  renderMode,
  onSelectInstance,
  onHoverChange,
  onStartDrag,
}: {
  item: RoomInstanceEvaluation;
  isSelected: boolean;
  isDragging: boolean;
  renderMode: ViewportRenderMode;
  onSelectInstance: (id: string) => void;
  onHoverChange: (id: string, hovered: boolean) => void;
  onStartDrag?: (item: RoomInstanceEvaluation, e: ThreeEvent<PointerEvent>) => void;
}) {
  const { instance, model, resolvedParams } = item;

  const materialMap = useMemo(() => {
    const map: Record<string, MaterialSpec> = {};
    if (model) {
      for (const m of model.materials) {
        map[m.id] = m;
      }
    }
    return map;
  }, [model]);

  const handleSelect = useCallback(() => {
    onSelectInstance(instance.id);
  }, [instance.id, onSelectInstance]);

  const handleHover = useCallback(
    (_primId: string, hovered: boolean) => {
      onHoverChange(instance.id, hovered);
    },
    [instance.id, onHoverChange]
  );

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (onStartDrag) {
        onStartDrag(item, e);
      }
    },
    [item, onStartDrag]
  );

  const outlineColor = item.hasCollision
    ? '#EF4444'
    : isDragging
      ? '#38BDF8'
      : isSelected
        ? '#3B82F6'
        : item.hasCirculationIssue
          ? '#F59E0B'
          : null;

  return (
    <group name={`room-instance-${instance.id}`}>
      {outlineColor && (
        <ObbFloorOutline
          obb={item.footprint.obb2d}
          color={outlineColor}
          fillOpacity={item.hasCollision ? 0.2 : isDragging ? 0.22 : isSelected ? 0.12 : 0.08}
          z={isSelected || isDragging ? 0.013 : 0.009}
        />
      )}

      <group
        position={instance.position}
        rotation={[0, 0, degToRad(instance.rotationDeg)]}
      >
        {model ? (
          model.primitives.map((prim) => {
            const visible = evalVisibilityParam(
              prim.visibilityParamId,
              resolvedParams,
              model.derivedParams
            );
            const mat = materialMap[prim.materialId] ?? model.materials[0];
            return (
              <PrimitiveMesh
                key={prim.id}
                primitive={prim}
                material={mat}
                visible={visible}
                renderMode={renderMode}
                isSelected={isSelected}
                isError={item.hasCollision}
                onSelect={handleSelect}
                onHoverChange={handleHover}
                onPointerDown={handlePointerDown}
              />
            );
          })
        ) : (
          <mesh
            position={[0, 0, item.footprint.height * 0.5]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectInstance(instance.id);
            }}
            onPointerDown={handlePointerDown}
          >
            <boxGeometry
              args={[item.footprint.width, item.footprint.depth, item.footprint.height]}
            />
            <meshStandardMaterial color="#EF4444" transparent opacity={0.6} />
          </mesh>
        )}
      </group>
    </group>
  );
}

function RoomFloorDragController({
  scene,
  evaluation,
  activeDragRef,
  draggingInstanceId,
  onFinishDrag,
  onMoveInstance,
  onDragInstanceStart,
  onSnapMatchesChange,
  controlsAccessRef,
}: {
  scene: RoomSceneSpecV1;
  evaluation: RoomEvaluationResult;
  activeDragRef: MutableRefObject<ActiveRoomDragState | null>;
  draggingInstanceId: string | null;
  onFinishDrag: (instanceId: string, moved: boolean) => void;
  onMoveInstance?: (instanceId: string, nextPosition: Vec3) => void;
  onDragInstanceStart?: (instanceId: string) => void;
  onSnapMatchesChange: (matches: SnapMatch[]) => void;
  controlsAccessRef: MutableRefObject<{ setEnabled: (enabled: boolean) => void }>;
}) {
  const { camera, gl, controls } = useThree();

  const latestSceneRef = useRef(scene);
  latestSceneRef.current = scene;
  const latestEvalRef = useRef(evaluation);
  latestEvalRef.current = evaluation;
  const latestMoveRef = useRef(onMoveInstance);
  latestMoveRef.current = onMoveInstance;
  const latestDragStartRef = useRef(onDragInstanceStart);
  latestDragStartRef.current = onDragInstanceStart;
  const latestFinishRef = useRef(onFinishDrag);
  latestFinishRef.current = onFinishDrag;

  useEffect(() => {
    controlsAccessRef.current = {
      setEnabled: (enabled: boolean) => {
        const ctrl = controls as { enabled?: boolean } | null;
        if (ctrl && typeof ctrl.enabled === 'boolean') {
          ctrl.enabled = enabled;
        }
      },
    };
  }, [controls, controlsAccessRef]);

  useEffect(() => {
    if (!draggingInstanceId) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const handlePointerMove = (ev: PointerEvent) => {
      const drag = activeDragRef.current;
      const moveFn = latestMoveRef.current;
      if (!drag || !moveFn) return;

      const dxPx = ev.clientX - drag.startClientX;
      const dyPx = ev.clientY - drag.startClientY;
      if (!drag.hasMoved) {
        if (Math.hypot(dxPx, dyPx) < DRAG_ACTIVATION_PX) {
          return;
        }
        drag.hasMoved = true;
        latestDragStartRef.current?.(drag.instanceId);
      }

      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(ndc, camera);
      if (Math.abs(raycaster.ray.direction.y) < DRAG_MIN_RAY_DIR_Y) {
        return;
      }

      floorPlane.constant = -drag.z;
      const hit = raycaster.ray.intersectPlane(floorPlane, hitPoint);
      if (!hit) return;

      const curScene = latestSceneRef.current;
      const curEval = latestEvalRef.current;

      const rawX = Math.max(
        -DRAG_BOUND_MARGIN_M,
        Math.min(curScene.envelope.width + DRAG_BOUND_MARGIN_M, hit.x + drag.grabOffsetX)
      );
      const rawY = Math.max(
        -DRAG_BOUND_MARGIN_M,
        Math.min(curScene.envelope.depth + DRAG_BOUND_MARGIN_M, -hit.z + drag.grabOffsetY)
      );

      const neighbors = curEval.instances
        .filter((other) => other.instance.id !== drag.instanceId)
        .map((other) => ({ id: other.instance.id, footprint: other.footprint }));

      const snapped = computeSnappedPlacement(
        [rawX, rawY, drag.z],
        drag.rotationDeg,
        drag.localBounds,
        curScene.envelope,
        neighbors,
        curScene.snap
      );

      onSnapMatchesChange(snapped.matches);
      moveFn(drag.instanceId, snapped.position);
    };

    const finish = () => {
      const drag = activeDragRef.current;
      if (!drag) return;
      const moved = drag.hasMoved;
      const id = drag.instanceId;
      activeDragRef.current = null;
      controlsAccessRef.current.setEnabled(true);
      onSnapMatchesChange([]);
      latestFinishRef.current(id, moved);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
  }, [
    draggingInstanceId,
    activeDragRef,
    camera,
    gl,
    controlsAccessRef,
    onSnapMatchesChange,
  ]);

  return null;
}

function RoomFloorMesh({
  width,
  depth,
  renderMode,
}: {
  width: number;
  depth: number;
  renderMode: ViewportRenderMode;
}) {
  const perimeterGeo = useMemo(() => {
    const pts: Vec2[] = [
      [0, 0],
      [width, 0],
      [width, depth],
      [0, depth],
    ];
    return new THREE.BufferGeometry().setFromPoints(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0.003))
    );
  }, [width, depth]);

  useEffect(() => {
    return () => {
      perimeterGeo.dispose();
    };
  }, [perimeterGeo]);

  return (
    <group>
      <mesh
        position={[width * 0.5, depth * 0.5, -0.012]}
        receiveShadow
        raycast={NOOP_RAYCAST}
      >
        <boxGeometry args={[width, depth, 0.024]} />
        <meshStandardMaterial
          color={renderMode === 'presentation' ? '#252B36' : '#13171F'}
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>
      <lineLoop geometry={perimeterGeo} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial color="#475569" />
      </lineLoop>
    </group>
  );
}

const CAMERA_VIEW_BUTTONS: Array<{
  id: 'iso' | 'plan' | 'front' | 'back';
  key: string;
  shortcut: string;
}> = [
  { id: 'iso', key: 'topbar.view.iso', shortcut: '1' },
  { id: 'plan', key: 'topbar.view.plan', shortcut: '2' },
  { id: 'front', key: 'topbar.view.front', shortcut: '3' },
  { id: 'back', key: 'topbar.view.back', shortcut: '4' },
];

const WALL_MODES: Array<{ id: RoomWallDisplayMode; key: string }> = [
  { id: 'translucent', key: 'room.hud.wallsTranslucent' },
  { id: 'cutaway', key: 'room.hud.wallsCutaway' },
  { id: 'solid', key: 'room.hud.wallsSolid' },
];

export function RoomScene({
  scene,
  evaluation,
  selectedInstanceId,
  onSelectInstance,
  onMoveInstance,
  onDragInstanceStart,
  onDragInstanceEnd,
  viewMode,
  onSelectViewMode,
  onFitView,
  fitTrigger,
  language,
  unitMode,
}: RoomSceneProps) {
  const [contextLost, setContextLost] = useState(false);
  const [renderMode, setRenderMode] = useState<ViewportRenderMode>('cad');
  const [wallMode, setWallMode] = useState<RoomWallDisplayMode>('translucent');
  const [showDimensions, setShowDimensions] = useState(true);
  const [hoveredInstanceId, setHoveredInstanceId] = useState<string | null>(null);
  const [draggingInstanceId, setDraggingInstanceId] = useState<string | null>(null);
  const [activeSnapMatches, setActiveSnapMatches] = useState<SnapMatch[]>([]);

  const activeDragRef = useRef<ActiveRoomDragState | null>(null);
  const controlsAccessRef = useRef<{ setEnabled: (enabled: boolean) => void }>({
    setEnabled: () => {},
  });

  const handleHoverChange = useCallback((instanceId: string, hovered: boolean) => {
    setHoveredInstanceId((prev) => {
      if (hovered) return instanceId;
      return prev === instanceId ? null : prev;
    });
  }, []);

  const handleStartDrag = useCallback(
    (item: RoomInstanceEvaluation, e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      onSelectInstance(item.instance.id);

      if (!onMoveInstance || item.instance.locked) return;

      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -item.instance.position[2]);
      const hit = new THREE.Vector3();
      const intersected =
        Math.abs(e.ray.direction.y) >= DRAG_MIN_RAY_DIR_Y
          ? e.ray.intersectPlane(plane, hit)
          : null;
      const refPt = intersected ?? e.point;

      const hitRoomX = refPt.x;
      const hitRoomY = -refPt.z;

      controlsAccessRef.current.setEnabled(false);
      activeDragRef.current = {
        instanceId: item.instance.id,
        z: item.instance.position[2],
        rotationDeg: item.instance.rotationDeg,
        localBounds: item.footprint.localBounds,
        grabOffsetX: item.instance.position[0] - hitRoomX,
        grabOffsetY: item.instance.position[1] - hitRoomY,
        startClientX: e.nativeEvent.clientX,
        startClientY: e.nativeEvent.clientY,
        hasMoved: false,
      };
      setDraggingInstanceId(item.instance.id);
    },
    [onMoveInstance, onSelectInstance]
  );

  const handleFinishDrag = useCallback(
    (instanceId: string, moved: boolean) => {
      setDraggingInstanceId(null);
      if (moved) {
        onDragInstanceEnd?.(instanceId, true);
      }
    },
    [onDragInstanceEnd]
  );

  const collidingDoorSet = useMemo(
    () => new Set(evaluation.collidingDoorOpeningIds),
    [evaluation.collidingDoorOpeningIds]
  );

  const dynamicDimensions: RoomClearanceDimension[] = useMemo(
    () =>
      showDimensions
        ? computeDynamicClearanceDimensions(
            scene.envelope,
            evaluation.instances,
            selectedInstanceId,
            scene.minCirculationMeters
          )
        : [],
    [
      showDimensions,
      scene.envelope,
      evaluation.instances,
      selectedInstanceId,
      scene.minCirculationMeters,
    ]
  );

  const { width, depth, ceilingHeight } = scene.envelope;
  const gridSpan = Math.max(12, Math.ceil(Math.max(width, depth) * 2.2));
  const gridCenter: [number, number, number] = [width * 0.5, -0.026, -depth * 0.5];
  const shadowScale = Math.max(width, depth) * 1.65;
  const shadowKey = `${scene.id}:${width}:${depth}:${evaluation.instances.length}`;

  if (contextLost) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#0E1013] p-6 text-center">
        <div className="max-w-md border border-[#2A2F38] bg-[#141619] p-5">
          <p className="font-mono-cad text-sm font-semibold text-[#E5E7EB]">
            {language === 'es' ? 'Contexto WebGL perdido' : 'WebGL context lost'}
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
          ? 'No se pudo inicializar WebGL en el compositor de ambientes.'
          : 'WebGL could not be initialized for the Room Composer.'
      }
    >
      <div
        data-testid="room-viewport-container"
        data-wall-mode={wallMode}
        data-render-mode={renderMode}
        data-collision-count={evaluation.collisions.length}
        data-circulation-count={evaluation.circulationIssues.length}
        data-dragging-instance={draggingInstanceId ?? ''}
        className={`relative h-full w-full ${
          renderMode === 'presentation' ? 'bg-[#181C22]' : 'bg-[#0E1013]'
        } ${
          draggingInstanceId
            ? 'cursor-grabbing select-none'
            : hoveredInstanceId
              ? onMoveInstance
                ? 'cursor-grab'
                : 'cursor-pointer'
              : ''
        }`}
      >
        <Canvas
          shadows
          dpr={[1, 2]}
          onPointerMissed={() => {
            if (!draggingInstanceId) {
              onSelectInstance(null);
            }
          }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener(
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
                position={[width + 3, ceilingHeight + 6, depth + 4]}
                intensity={1.5}
                color="#FFF7ED"
                castShadow
                shadow-mapSize-width={1024}
                shadow-mapSize-height={1024}
              />
              <directionalLight position={[-4, 5, -3]} intensity={0.6} color="#DBEAFE" />
            </>
          ) : (
            <>
              <color attach="background" args={['#0E1013']} />
              <ambientLight intensity={0.82} />
              <directionalLight position={[width + 4, ceilingHeight + 7, depth + 4]} intensity={1.1} castShadow />
              <directionalLight position={[-5, 5, -5]} intensity={0.45} />
            </>
          )}

          {renderMode === 'presentation' ? (
            <ContactShadows
              key={shadowKey}
              position={[width * 0.5, 0.002, -depth * 0.5]}
              opacity={0.44}
              scale={shadowScale}
              blur={2.0}
              far={Math.max(3, ceilingHeight * 1.4)}
              resolution={256}
              frames={1}
              color="#07090C"
            />
          ) : (
            <gridHelper
              args={[gridSpan, gridSpan * 2, '#2A2F38', '#171B22']}
              position={gridCenter}
            />
          )}

          {/* Z-up Revit parity root */}
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <RoomFloorMesh width={width} depth={depth} renderMode={renderMode} />

            {/* Pierced perimeter walls */}
            <group name="room-walls-group">
              {evaluation.wallBoxes.map((box) => (
                <WallBoxMesh
                  key={box.id}
                  box={box}
                  wallMode={wallMode}
                  renderMode={renderMode}
                />
              ))}
            </group>

            {/* Window glazing */}
            <group name="room-openings-glazing">
              {evaluation.openingFrames.map((frame) => (
                <OpeningGlazingMesh
                  key={frame.openingId}
                  frame={frame}
                  wallMode={wallMode}
                />
              ))}
            </group>

            {/* Door swings (2D sweep + 3D leaf) */}
            <group name="room-door-swings">
              {evaluation.doorSwings.map((swing) => (
                <DoorSwingOverlay3D
                  key={swing.openingId}
                  swing={swing}
                  isColliding={collidingDoorSet.has(swing.openingId)}
                  wallMode={wallMode}
                />
              ))}
            </group>

            {/* Multi-furniture instances */}
            <group name="room-furniture-group">
              {evaluation.instances.map((item) => (
                <RoomFurnitureGroup
                  key={item.instance.id}
                  item={item}
                  isSelected={item.instance.id === selectedInstanceId}
                  isDragging={item.instance.id === draggingInstanceId}
                  renderMode={renderMode}
                  onSelectInstance={onSelectInstance}
                  onHoverChange={handleHoverChange}
                  onStartDrag={handleStartDrag}
                />
              ))}
            </group>

            {/* Collision markers */}
            <group name="room-collision-markers">
              {evaluation.collisions.map((col) => (
                <CollisionBeacon3D key={col.id} issue={col} />
              ))}
            </group>

            {/* Blocked / narrow circulation overlays (< minCirculationMeters) */}
            <group name="room-circulation-overlays">
              {evaluation.circulationIssues.map((circ: RoomCirculationIssue) => (
                <FloorDimensionSegment
                  key={circ.id}
                  from={circ.segmentStart}
                  to={circ.segmentEnd}
                  label={`${formatBoundsDimension(circ.clearanceMeters, unitMode)} < ${formatBoundsDimension(circ.requiredMeters, unitMode)}`}
                  color="#F59E0B"
                  textColor="#FDE68A"
                  z={0.032}
                />
              ))}
            </group>

            {/* Dynamic separation dimensions for the selected furniture */}
            {showDimensions && dynamicDimensions.length > 0 && (
              <group name="room-dynamic-dimensions">
                {dynamicDimensions.map((dim) => (
                  <FloorDimensionSegment
                    key={dim.id}
                    from={dim.from}
                    to={dim.to}
                    label={formatBoundsDimension(dim.distanceMeters, unitMode)}
                    color={dim.isTight ? '#F59E0B' : '#3B82F6'}
                    textColor={dim.isTight ? '#FDE68A' : '#DBEAFE'}
                    z={0.022}
                  />
                ))}
              </group>
            )}
          </group>

          <RoomFloorDragController
            scene={scene}
            evaluation={evaluation}
            activeDragRef={activeDragRef}
            draggingInstanceId={draggingInstanceId}
            onFinishDrag={handleFinishDrag}
            onMoveInstance={onMoveInstance}
            onDragInstanceStart={onDragInstanceStart}
            onSnapMatchesChange={setActiveSnapMatches}
            controlsAccessRef={controlsAccessRef}
          />

          <ViewportControls
            templateId={`room:${scene.id}`}
            viewMode={viewMode}
            activeBounds={evaluation.roomBounds}
            usageDirection={[-0.75, -1.0, 0.85]}
            frontSideLabel="-Y"
            fitTrigger={fitTrigger}
            enabled={!draggingInstanceId}
          />
        </Canvas>

        {/* Room HUD Overlay */}
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3">
          {/* Top row */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col items-start gap-1.5">
              <div
                data-testid="room-bounds-hud"
                className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 border border-[#2A2F38] bg-[#141619]/90 px-2.5 py-1.5 backdrop-blur-sm"
              >
                <span className="text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                  {scene.name}
                </span>
                <span className="font-mono-cad text-[11px] text-[#E5E7EB]">
                  {formatBoundsDimension(width, unitMode)} × {formatBoundsDimension(depth, unitMode)} ×{' '}
                  {formatBoundsDimension(ceilingHeight, unitMode)}
                </span>
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {evaluation.floorAreaM2.toFixed(1)} m²
                </span>
              </div>

              <div
                role="status"
                data-testid="room-hud-status"
                data-valid={evaluation.isValid ? 'true' : 'false'}
                data-collisions={evaluation.collisions.length}
                data-circulations={evaluation.circulationIssues.length}
                className={`pointer-events-auto flex flex-wrap items-center gap-2 border px-2.5 py-1 font-mono-cad text-[11px] backdrop-blur-sm ${
                  evaluation.collisions.length > 0
                    ? 'border-[#EF4444]/80 bg-[#1F1215]/95 text-[#FCA5A5]'
                    : evaluation.circulationIssues.length > 0
                      ? 'border-[#F59E0B]/80 bg-[#1F1A10]/95 text-[#FDE68A]'
                      : 'border-[#22C55E]/60 bg-[#0F1E16]/92 text-[#86EFAC]'
                }`}
              >
                {evaluation.isValid ? (
                  <>
                    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                    <span>{translate(language, 'room.statusValid')}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 ${
                        evaluation.collisions.length > 0 ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                      }`}
                    />
                    {evaluation.collisions.length > 0 && (
                      <span>
                        {translate(language, 'room.statusCollisions', {
                          count: evaluation.collisions.length,
                        })}
                      </span>
                    )}
                    {evaluation.circulationIssues.length > 0 && (
                      <span>
                        {translate(language, 'room.statusCirculations', {
                          count: evaluation.circulationIssues.length,
                          min: scene.minCirculationMeters.toFixed(2),
                        })}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Camera bar */}
            {onSelectViewMode && (
              <div
                role="toolbar"
                aria-label={translate(language, 'viewport.viewsTitle')}
                data-testid="viewport-camera-bar"
                className="pointer-events-auto flex flex-wrap items-center gap-1 border border-[#2A2F38] bg-[#141619]/88 px-1.5 py-1 shadow-lg backdrop-blur-md"
              >
                <span aria-hidden="true" className="hidden items-center px-1 text-[#60A5FA] sm:inline-flex">
                  <Box className="h-3.5 w-3.5" />
                </span>
                {CAMERA_VIEW_BUTTONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={viewMode === v.id}
                    title={`${translate(language, v.key)} (${v.shortcut})`}
                    onClick={() => onSelectViewMode(v.id)}
                    className={`border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                      viewMode === v.id
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-transparent bg-transparent text-[#9CA3AF] hover:border-[#2A2F38] hover:bg-[#0E1013] hover:text-[#E5E7EB]'
                    }`}
                  >
                    {translate(language, v.key)}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="view-lateral-btn"
                  aria-pressed={viewMode === 'left' || viewMode === 'right'}
                  onClick={() => onSelectViewMode(viewMode === 'left' ? 'right' : 'left')}
                  className={`border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                    viewMode === 'left' || viewMode === 'right'
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-transparent bg-transparent text-[#9CA3AF] hover:border-[#2A2F38] hover:bg-[#0E1013] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, 'topbar.view.lateral')}
                </button>
                {onFitView && (
                  <button
                    type="button"
                    onClick={onFitView}
                    aria-label={translate(language, 'topbar.view.fit')}
                    className="ml-0.5 flex items-center gap-1 border-l border-[#2A2F38] py-0.5 pl-2 pr-1.5 font-mono-cad text-[11px] text-[#9CA3AF] transition-colors hover:text-[#E5E7EB]"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span className="hidden xl:inline">{translate(language, 'topbar.view.fit')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bottom row */}
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 border border-[#2A2F38] bg-[#141619]/90 px-2 py-1.5 backdrop-blur-sm">
              {/* CAD / Presentation toggle */}
              <div className="flex items-center border-r border-[#2A2F38] pr-1.5">
                <div className="flex border border-[#2A2F38] bg-[#0E1013]">
                  <button
                    type="button"
                    data-testid="room-render-mode-cad"
                    aria-pressed={renderMode === 'cad'}
                    onClick={() => setRenderMode('cad')}
                    className={`flex items-center gap-1 px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                      renderMode === 'cad'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                  >
                    <Grid3x3 className="h-3 w-3" />
                    <span>{translate(language, 'viewport.renderMode.cad')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="room-render-mode-presentation"
                    aria-pressed={renderMode === 'presentation'}
                    onClick={() => setRenderMode('presentation')}
                    className={`flex items-center gap-1 px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                      renderMode === 'presentation'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{translate(language, 'viewport.renderMode.presentation')}</span>
                  </button>
                </div>
              </div>

              {/* Wall Display Mode: Translucent / Cutaway / Solid */}
              <div className="flex items-center border-r border-[#2A2F38] pr-1.5">
                <span className="mr-1.5 flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                  <Layers className="h-3 w-3" />
                  {translate(language, 'room.hud.wallsLabel')}
                </span>
                <div className="flex border border-[#2A2F38] bg-[#0E1013]">
                  {WALL_MODES.map((wm) => (
                    <button
                      key={wm.id}
                      type="button"
                      data-testid={`room-wall-mode-${wm.id}`}
                      aria-pressed={wallMode === wm.id}
                      onClick={() => setWallMode(wm.id)}
                      className={`px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                        wallMode === wm.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                      }`}
                    >
                      {translate(language, wm.key)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic separation dimensions toggle */}
              <button
                type="button"
                data-testid="room-toggle-dimensions"
                aria-pressed={showDimensions}
                onClick={() => setShowDimensions((prev) => !prev)}
                className={`flex items-center gap-1 border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                  showDimensions
                    ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#93C5FD]'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                <Ruler className="h-3 w-3" />
                <span>{translate(language, 'room.hud.dimensions')}</span>
              </button>
            </div>

            {draggingInstanceId ? (
              <div
                data-testid="room-drag-hud-badge"
                className="flex items-center gap-1.5 border border-[#38BDF8]/80 bg-[#0F1B26]/95 px-2.5 py-1 font-mono-cad text-[10px] text-[#BAE6FD]"
              >
                <Move className="h-3 w-3 shrink-0 text-[#38BDF8]" />
                <span>{translate(language, 'room.hud.draggingHint')}</span>
                {activeSnapMatches.length > 0 && (
                  <span className="flex items-center gap-1 border-l border-[#38BDF8]/40 pl-1.5 text-[#7DD3FC]">
                    <Magnet className="h-3 w-3" />
                    {activeSnapMatches.map((m) => m.targetId).join(' + ')}
                  </span>
                )}
              </div>
            ) : (
              <div className="hidden border border-[#2A2F38] bg-[#141619]/75 px-2 py-1 font-mono-cad text-[10px] text-[#9CA3AF] lg:block">
                {translate(language, 'room.hud.clickSelectHint')}
              </div>
            )}
          </div>
        </div>
      </div>
    </WebGLErrorBoundary>
  );
}
