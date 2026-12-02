import { useEffect, useRef } from 'react';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Bounds3D } from '../core';

export type CameraViewMode = 'iso' | 'plan' | 'front' | 'back';

interface ViewportControlsProps {
  templateId: string;
  viewMode: CameraViewMode;
  activeBounds: Bounds3D;
  usageDirection: [number, number, number];
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  fitTrigger: number;
}

const PLAN_UP: [number, number, number] = [0, 0, -1];
const PERSP_UP: [number, number, number] = [0, 1, 0];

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
}: ViewportControlsProps) {
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { size } = useThree();

  const lastFramingKeyRef = useRef<string>('');

  useEffect(() => {
    const key = `${templateId}:${viewMode}:${fitTrigger}`;
    if (lastFramingKeyRef.current === key) {
      return;
    }
    lastFramingKeyRef.current = key;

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
      const cam = orthoRef.current;
      if (cam) {
        cam.up.set(0, 0, -1);
        cam.position.set(cx, cy + Math.max(8, radius * 4), cz);
        const pad = 1.4;
        const zoomX = size.width / (spanX * pad);
        const zoomY = size.height / (spanZ * pad);
        cam.zoom = Math.max(20, Math.min(zoomX, zoomY));
        cam.updateProjectionMatrix();
        cam.lookAt(target);
      }
    } else {
      const cam = perspRef.current;
      if (cam) {
        cam.up.set(0, 1, 0);
        let dir: THREE.Vector3;
        if (viewMode === 'iso') {
          dir = revitDirToThree(usageDirection);
        } else if (viewMode === 'front') {
          dir = frontSideToThreeDir(frontSideLabel);
        } else {
          dir = frontSideToThreeDir(frontSideLabel).multiplyScalar(-1);
          dir.y = Math.abs(dir.y);
        }
        const dist = radius * 2.45;
        cam.position.copy(target).addScaledVector(dir, dist);
        cam.updateProjectionMatrix();
        cam.lookAt(target);
      }
    }

    if (controlsRef.current) {
      controlsRef.current.target.copy(target);
      controlsRef.current.update();
    }
  }, [
    templateId,
    viewMode,
    fitTrigger,
    activeBounds,
    usageDirection,
    frontSideLabel,
    size.width,
    size.height,
  ]);

  if (viewMode === 'plan') {
    return (
      <>
        <OrthographicCamera
          ref={orthoRef}
          makeDefault
          up={PLAN_UP}
          near={0.05}
          far={200}
          zoom={180}
        />
        <OrbitControls
          key="ortho-controls"
          ref={controlsRef}
          makeDefault
          enableDamping={false}
          enableRotate={false}
          enablePan
          enableZoom
          minZoom={20}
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
        far={200}
      />
      <OrbitControls
        key="persp-controls"
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.12}
        enableRotate
        enablePan
        enableZoom
        minDistance={0.4}
        maxDistance={25}
      />
    </>
  );
}
