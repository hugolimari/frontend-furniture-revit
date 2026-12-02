import { useEffect, useMemo } from 'react';
import { MaterialSpec, SolidPrimitive } from '../core';
import { buildMaterialParams, buildPrimitiveGeometry } from './primitiveGeometry';

interface PrimitiveMeshProps {
  primitive: SolidPrimitive;
  material: MaterialSpec;
  visible: boolean;
}

export function PrimitiveMesh({ primitive, material, visible }: PrimitiveMeshProps) {
  const { geometry, position, rotation } = useMemo(
    () => buildPrimitiveGeometry(primitive),
    [primitive]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const matProps = useMemo(() => buildMaterialParams(material), [material]);

  return (
    <mesh
      geometry={geometry}
      position={position}
      rotation={rotation}
      visible={visible}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        color={matProps.colorCss}
        roughness={matProps.roughness}
        metalness={matProps.metalness}
      />
    </mesh>
  );
}
