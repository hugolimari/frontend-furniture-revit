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
  onSelect?: (primitiveId: string) => void;
  onHoverChange?: (primitiveId: string, hovered: boolean) => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export function PrimitiveMesh({
  primitive,
  material,
  visible,
  renderMode = 'cad',
  isSelected = false,
  onSelect,
  onHoverChange,
}: PrimitiveMeshProps) {
  const [isHovered, setIsHovered] = useState(false);

  const { geometry, position, rotation } = useMemo(
    () => buildPrimitiveGeometry(primitive),
    [primitive]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    if (!visible && isHovered) {
      setIsHovered(false);
      onHoverChange?.(primitive.id, false);
    }
  }, [visible, isHovered, onHoverChange, primitive.id]);

  const matProps = useMemo(() => buildMaterialParams(material), [material]);
  const presentationProps = useMemo(
    () => (renderMode === 'presentation' ? buildPresentationMaterialParams(material) : null),
    [material, renderMode]
  );
  const proceduralTextures = useMemo(
    () => (renderMode === 'presentation' ? getProceduralMaterialTextures(material) : null),
    [material, renderMode]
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
      castShadow
      receiveShadow
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {renderMode === 'presentation' && presentationProps ? (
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
    </mesh>
  );
}
