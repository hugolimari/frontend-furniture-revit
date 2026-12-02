import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Loop2D, MaterialSpec, SolidPrimitive } from '../core';

interface PrimitiveMeshProps {
  primitive: SolidPrimitive;
  material: MaterialSpec;
  visible: boolean;
}

function appendStadiumPath(
  target: THREE.Path,
  cx: number,
  cy: number,
  rMinor: number,
  halfStraight: number,
  orientation: 'H' | 'V',
  clockwise: boolean
): void {
  if (halfStraight < 0.0015) {
    target.absarc(cx, cy, rMinor, 0, Math.PI * 2, clockwise);
    return;
  }

  if (orientation === 'H') {
    if (clockwise) {
      target.moveTo(cx + halfStraight, cy + rMinor);
      target.absarc(cx + halfStraight, cy, rMinor, Math.PI / 2, -Math.PI / 2, true);
      target.lineTo(cx - halfStraight, cy - rMinor);
      target.absarc(cx - halfStraight, cy, rMinor, -Math.PI / 2, Math.PI / 2, true);
      target.closePath();
    } else {
      target.moveTo(cx + halfStraight, cy - rMinor);
      target.absarc(cx + halfStraight, cy, rMinor, -Math.PI / 2, Math.PI / 2, false);
      target.lineTo(cx - halfStraight, cy + rMinor);
      target.absarc(cx - halfStraight, cy, rMinor, Math.PI / 2, Math.PI * 1.5, false);
      target.closePath();
    }
  } else {
    if (clockwise) {
      target.moveTo(cx - rMinor, cy + halfStraight);
      target.absarc(cx, cy + halfStraight, rMinor, Math.PI, 0, true);
      target.lineTo(cx + rMinor, cy - halfStraight);
      target.absarc(cx, cy - halfStraight, rMinor, 0, Math.PI, true);
      target.closePath();
    } else {
      target.moveTo(cx + rMinor, cy + halfStraight);
      target.absarc(cx, cy + halfStraight, rMinor, 0, Math.PI, false);
      target.lineTo(cx - rMinor, cy - halfStraight);
      target.absarc(cx, cy - halfStraight, rMinor, Math.PI, Math.PI * 2, false);
      target.closePath();
    }
  }
}

function createLoopHolePath(loop: Loop2D): THREE.Path {
  const path = new THREE.Path();
  if (loop.type === 'points') {
    const [x0, y0] = loop.points[0];
    path.moveTo(x0, y0);
    for (let i = 1; i < loop.points.length; i++) {
      path.lineTo(loop.points[i][0], loop.points[i][1]);
    }
    path.closePath();
    return path;
  }
  if (loop.type === 'circle') {
    path.absarc(loop.cx, loop.cy, loop.radius, 0, Math.PI * 2, true);
    return path;
  }
  appendStadiumPath(
    path,
    loop.cx,
    loop.cy,
    loop.rMinor,
    loop.halfStraight,
    loop.orientation,
    true
  );
  return path;
}

export function PrimitiveMesh({ primitive, material, visible }: PrimitiveMeshProps) {
  const { geometry, position, rotation } = useMemo(() => {
    const depth = primitive.zFin - primitive.zIni;

    if (primitive.kind === 'box') {
      const dx = primitive.x2 - primitive.x1;
      const dy = primitive.y2 - primitive.y1;
      const geom = new THREE.BoxGeometry(dx, dy, depth);
      return {
        geometry: geom,
        position: [
          (primitive.x1 + primitive.x2) * 0.5,
          (primitive.y1 + primitive.y2) * 0.5,
          (primitive.zIni + primitive.zFin) * 0.5,
        ] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      };
    }

    if (primitive.kind === 'cylinder') {
      const geom = new THREE.CylinderGeometry(primitive.radius, primitive.radius, depth, 32);
      return {
        geometry: geom,
        position: [
          primitive.cx,
          primitive.cy,
          (primitive.zIni + primitive.zFin) * 0.5,
        ] as [number, number, number],
        rotation: [Math.PI / 2, 0, 0] as [number, number, number],
      };
    }

    if (primitive.kind === 'polygon') {
      const shape = new THREE.Shape();
      const [x0, y0] = primitive.outer[0];
      shape.moveTo(x0, y0);
      for (let i = 1; i < primitive.outer.length; i++) {
        shape.lineTo(primitive.outer[i][0], primitive.outer[i][1]);
      }
      shape.closePath();

      if (primitive.holes) {
        for (const hole of primitive.holes) {
          shape.holes.push(createLoopHolePath(hole));
        }
      }

      const geom = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 32,
      });
      return {
        geometry: geom,
        position: [0, 0, primitive.zIni] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      };
    }

    if (primitive.kind === 'stadium') {
      const shape = new THREE.Shape();
      appendStadiumPath(
        shape,
        primitive.cx,
        primitive.cy,
        primitive.rMinor,
        primitive.halfStraight,
        primitive.orientation,
        false
      );
      if (primitive.innerHole) {
        const hole = new THREE.Path();
        appendStadiumPath(
          hole,
          primitive.cx,
          primitive.cy,
          primitive.innerHole.rMinor,
          primitive.innerHole.halfStraight,
          primitive.orientation,
          true
        );
        shape.holes.push(hole);
      }

      const geom = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 32,
      });
      return {
        geometry: geom,
        position: [0, 0, primitive.zIni] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      };
    }

    // arc_band
    const shape = new THREE.Shape();
    shape.moveTo(
      primitive.cx + primitive.rExt * Math.cos(primitive.angIni),
      primitive.cy + primitive.rExt * Math.sin(primitive.angIni)
    );
    shape.absarc(primitive.cx, primitive.cy, primitive.rExt, primitive.angIni, primitive.angFin, false);
    shape.lineTo(
      primitive.cx + primitive.rInt * Math.cos(primitive.angFin),
      primitive.cy + primitive.rInt * Math.sin(primitive.angFin)
    );
    shape.absarc(primitive.cx, primitive.cy, primitive.rInt, primitive.angFin, primitive.angIni, true);
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 48,
    });
    return {
      geometry: geom,
      position: [0, 0, primitive.zIni] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
    };
  }, [primitive]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const colorHex = useMemo(() => {
    const [r, g, b] = material.rgb;
    return `rgb(${r}, ${g}, ${b})`;
  }, [material.rgb]);

  const roughness = useMemo(
    () => Math.min(0.95, Math.max(0.12, 1 - material.smoothness / 120)),
    [material.smoothness]
  );
  const metalness = useMemo(() => (material.shininess >= 95 ? 0.55 : 0.08), [material.shininess]);

  return (
    <mesh
      geometry={geometry}
      position={position}
      rotation={rotation}
      visible={visible}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial color={colorHex} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}
