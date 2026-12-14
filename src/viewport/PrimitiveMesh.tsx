import { useEffect, useMemo, useState } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { MaterialSpec, SolidPrimitive } from '../core';
import { buildMaterialParams, buildPrimitiveGeometry } from './primitiveGeometry';
import {
  buildPresentationMaterialParams,
  getProceduralMaterialTextures,
  ViewportRenderMode,
} from './proceduralTextures';

interface PrimitiveMeshProps {
  primitive: SolidPrimitive;
  material: MaterialSpec;
  visible: boolean;
  renderMode?: ViewportRenderMode;
  isSelected?: boolean;
  isError?: boolean;
  onSelect?: (primitiveId: string) => void;
  onHoverChange?: (primitiveId: string, hovered: boolean) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export function PrimitiveMesh({
  primitive,
  material,
  visible,
  renderMode = 'cad',
  isSelected = false,
  isError = false,
  onSelect,
  onHoverChange,
  onPointerDown,
}: PrimitiveMeshProps) {
  const [isHovered, setIsHovered] = useState(false);
  const isVoid = Boolean(primitive.isVoid);

  const { geometry, position, rotation } = useMemo(() => {
    try {
      return buildPrimitiveGeometry(primitive);
    } catch {
      return {
        geometry: new THREE.BoxGeometry(0.06, 0.06, 0.06),
        position: [0, 0, 0.03] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      };
    }
  }, [primitive]);

  const edgesGeometry = useMemo(
    () => (isVoid || isError ? new THREE.EdgesGeometry(geometry, 25) : null),
    [geometry, isVoid, isError]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      edgesGeometry?.dispose();
    };
  }, [edgesGeometry]);

  useEffect(() => {
    if (!visible && isHovered) {
      setIsHovered(false);
      onHoverChange?.(primitive.id, false);
    }
  }, [visible, isHovered, onHoverChange, primitive.id]);

  const matProps = useMemo(() => buildMaterialParams(material), [material]);
  const presentationProps = useMemo(
    () =>
      !isVoid && renderMode === 'presentation' ? buildPresentationMaterialParams(material) : null,
    [isVoid, material, renderMode]
  );
  const proceduralTextures = useMemo(
    () => (!isVoid && renderMode === 'presentation' ? getProceduralMaterialTextures(material) : null),
    [isVoid, material, renderMode]
  );

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!visible || !onSelect) return;
    e.stopPropagation();
    onSelect(primitive.id);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!visible || !onSelect) return;
    e.stopPropagation();
    setIsHovered(true);
    onHoverChange?.(primitive.id, true);
  };

  const handlePointerOut = () => {
    if (isHovered) {
      setIsHovered(false);
      onHoverChange?.(primitive.id, false);
    }
  };

  useEffect(() => {
    return () => {
      onHoverChange?.(primitive.id, false);
    };
  }, [onHoverChange, primitive.id]);

  const emissiveColor = isSelected ? '#2563EB' : isHovered ? '#60A5FA' : '#000000';
  const emissiveIntensity = isSelected ? 0.45 : isHovered ? 0.18 : 0;

  return (
    <mesh
      geometry={geometry}
      position={position}
      rotation={rotation}
      visible={visible}
      raycast={visible ? THREE.Mesh.prototype.raycast : NOOP_RAYCAST}
      castShadow={!isVoid}
      receiveShadow={!isVoid}
      onClick={handleClick}
      onPointerDown={visible ? onPointerDown : undefined}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {isError ? (
        <meshStandardMaterial
          key="brep-error"
          color="#EF4444"
          emissive="#DC2626"
          emissiveIntensity={isSelected ? 0.85 : isHovered ? 0.7 : 0.55}
          roughness={0.45}
          metalness={0.05}
          transparent
          opacity={isSelected ? 0.9 : 0.78}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      ) : isVoid ? (
        <meshBasicMaterial
          key="void"
          color={isSelected ? '#EA580C' : '#F97316'}
          transparent
          opacity={isSelected ? 0.36 : isHovered ? 0.26 : 0.16}
          depthWrite={false}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      ) : renderMode === 'presentation' && presentationProps ? (
        <meshStandardMaterial
          key="presentation"
          color={proceduralTextures?.map ? '#ffffff' : presentationProps.colorCss}
          map={proceduralTextures?.map ?? null}
          bumpMap={proceduralTextures?.bumpMap ?? null}
          bumpScale={proceduralTextures?.bumpMap ? presentationProps.bumpScale : 0}
          roughness={presentationProps.roughness}
          metalness={presentationProps.metalness}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      ) : (
        <meshStandardMaterial
          key="cad"
          color={matProps.colorCss}
          roughness={matProps.roughness}
          metalness={matProps.metalness}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      )}
      {(isVoid || isError) && edgesGeometry && (
        <lineSegments geometry={edgesGeometry} raycast={NOOP_RAYCAST}>
          <lineBasicMaterial
            color={
              isError
                ? isSelected
                  ? '#FEF08A'
                  : '#FCA5A5'
                : isSelected
                  ? '#2563EB'
                  : isHovered
                    ? '#60A5FA'
                    : '#F97316'
            }
            transparent
            opacity={isError ? 0.98 : 0.9}
          />
        </lineSegments>
      )}
    </mesh>
  );
}
