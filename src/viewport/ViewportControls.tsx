import { useEffect, useRef } from 'react';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Bounds3D } from '../core';
import { CameraViewMode } from './viewportHelpers';

export type { CameraViewMode };

interface ViewportControlsProps {
  templateId: string;
  viewMode: CameraViewMode;
  activeBounds: Bounds3D;
  usageDirection: [number, number, number];
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  fitTrigger: number;
  enabled?: boolean;
}

const PLAN_UP: [number, number, number] = [0, 0, -1];
const PERSP_UP: [number, number, number] = [0, 1, 0];
const PLAN_MOUSE_BUTTONS = {
  LEFT: THREE.MOUSE.PAN,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.PAN,
};

function revitDirToThree(dir: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(dir[0], dir[2], -dir[1]).normalize();
}

function frontSideToThreeDir(side: '+Y' | '-Y' | '+X' | '-X'): THREE.Vector3 {
  switch (side) {
    case '+Y':
      return new THREE.Vector3(0, 0.14, -1).normalize();
    case '-Y':
      return new THREE.Vector3(0, 0.14, 1).normalize();
    case '+X':
      return new THREE.Vector3(1, 0.14, 0).normalize();
    case '-X':
      return new THREE.Vector3(-1, 0.14, 0).normalize();
  }
}

export function ViewportControls({
  templateId,
  viewMode,
  activeBounds,
  usageDirection,
  frontSideLabel,
  fitTrigger,
  enabled = true,
}: ViewportControlsProps) {
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera: activeThreeCamera, size } = useThree();

  const lastFramedRef = useRef<{
    key: string;
    cam: THREE.Camera | null;
    controls: OrbitControlsImpl | null;
  }>({ key: '', cam: null, controls: null });

  const boundSpanX = Math.max(0.4, activeBounds[1] - activeBounds[0]);
  const boundSpanY = Math.max(0.4, activeBounds[5] - activeBounds[4]);
  const boundSpanZ = Math.max(0.4, activeBounds[3] - activeBounds[2]);
  const modelRadius = Math.max(0.5, Math.hypot(boundSpanX, boundSpanY, boundSpanZ) * 0.5);
  const maxOrbitDist = Math.max(25, modelRadius * 6);
  const cameraFar = Math.max(200, modelRadius * 12);

  useEffect(() => {
    const targetCam = viewMode === 'plan' ? orthoRef.current : perspRef.current;
    const controls = controlsRef.current;
    if (!targetCam || !controls) return;
    // Wait until OrbitControls is bound to the newly activated camera instance
    if (activeThreeCamera !== targetCam || controls.object !== targetCam) return;

    const key = `${templateId}:${viewMode}:${fitTrigger}`;
    if (
      lastFramedRef.current.key === key &&
      lastFramedRef.current.cam === targetCam &&
      lastFramedRef.current.controls === controls
    ) {
      return;
    }
    lastFramedRef.current = { key, cam: targetCam, controls };

    const [minX, maxX, minY, maxY, minZ, maxZ] = activeBounds;
    const cx = (minX + maxX) * 0.5;
    const cy = (minZ + maxZ) * 0.5;
    const cz = -(minY + maxY) * 0.5;
    const spanX = Math.max(0.4, maxX - minX);
    const spanY = Math.max(0.4, maxZ - minZ);
    const spanZ = Math.max(0.4, maxY - minY);
    const radius = Math.max(0.5, Math.hypot(spanX, spanY, spanZ) * 0.5);
    const target = new THREE.Vector3(cx, cy, cz);

    if (viewMode === 'plan') {
      const cam = targetCam as THREE.OrthographicCamera;
      cam.up.set(0, 0, -1);
      cam.position.set(cx, cy + Math.max(8, radius * 4), cz);
      const pad = 1.4;
      const zoomX = size.width / (spanX * pad);
      const zoomY = size.height / (spanZ * pad);
      cam.zoom = Math.max(2, Math.min(zoomX, zoomY));
      cam.updateProjectionMatrix();
      cam.lookAt(target);
    } else {
      const cam = targetCam as THREE.PerspectiveCamera;
      cam.up.set(0, 1, 0);
      let dir: THREE.Vector3;
      if (viewMode === 'iso') {
        dir = revitDirToThree(usageDirection);
      } else if (viewMode === 'front') {
        dir = frontSideToThreeDir(frontSideLabel);
      } else if (viewMode === 'back') {
        dir = frontSideToThreeDir(frontSideLabel).multiplyScalar(-1);
        dir.y = Math.abs(dir.y);
      } else if (viewMode === 'left') {
        const frontDir = frontSideToThreeDir(frontSideLabel);
        dir = new THREE.Vector3(-frontDir.z, 0.14, frontDir.x).normalize();
      } else {
        const frontDir = frontSideToThreeDir(frontSideLabel);
        dir = new THREE.Vector3(frontDir.z, 0.14, -frontDir.x).normalize();
      }
      const dist = radius * 2.45;
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.updateProjectionMatrix();
      cam.lookAt(target);
    }

    controls.target.copy(target);
    controls.update();
  }, [
    activeThreeCamera,
    templateId,
    viewMode,
    fitTrigger,
    activeBounds,
    usageDirection,
    frontSideLabel,
    size.width,
    size.height,
  ]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = enabled;
    }
  }, [enabled]);

  if (viewMode === 'plan') {
    return (
      <>
        <OrthographicCamera
          ref={orthoRef}
          makeDefault
          up={PLAN_UP}
          near={0.05}
          far={cameraFar}
        />
        <OrbitControls
          key="ortho-controls"
          ref={controlsRef}
          makeDefault
          enabled={enabled}
          enableDamping={false}
          enableRotate={false}
          enablePan
          enableZoom
          mouseButtons={PLAN_MOUSE_BUTTONS}
          minZoom={2}
          maxZoom={1200}
        />
      </>
    );
  }

  return (
    <>
      <PerspectiveCamera
        ref={perspRef}
        makeDefault
        up={PERSP_UP}
        fov={45}
        near={0.05}
        far={cameraFar}
      />
      <OrbitControls
        key="persp-controls"
        ref={controlsRef}
        makeDefault
        enabled={enabled}
        enableDamping
        dampingFactor={0.12}
        enableRotate
        enablePan
        enableZoom
        minDistance={0.4}
        maxDistance={maxOrbitDist}
      />
    </>
  );
}
