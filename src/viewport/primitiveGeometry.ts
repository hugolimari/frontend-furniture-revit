import * as THREE from 'three';
import {
  buildRotationMatrixZYX,
  computePrimitiveBounds,
  hasNonZeroRotation,
  Loop2D,
  MaterialSpec,
  MeshData,
  resolvePrimitivePivot,
  SolidPrimitive,
  tessellatePrimitiveMesh,
} from '../core';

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

export interface BuiltPrimitiveGeometry {
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotation: [number, number, number];
}

function meshDataToBufferGeometry(data: MeshData, fallbackPrim: SolidPrimitive): THREE.BufferGeometry {
  if (data.positions.length === 0 || data.indices.length === 0) {
    const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(fallbackPrim);
    const dx = Math.max(0.003, x2 - x1);
    const dy = Math.max(0.003, y2 - y1);
    const dz = Math.max(0.003, z2 - z1);
    const box = new THREE.BoxGeometry(dx, dy, dz);
    box.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    return box;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geom.setIndex(data.indices);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function buildUnrotatedPrimitiveGeometry(primitive: SolidPrimitive): BuiltPrimitiveGeometry {
  if (primitive.kind === 'box') {
    const depth = primitive.zFin - primitive.zIni;
    const dx = primitive.x2 - primitive.x1;
    const dy = primitive.y2 - primitive.y1;
    const geom = new THREE.BoxGeometry(dx, dy, depth);
    return {
      geometry: geom,
      position: [
        (primitive.x1 + primitive.x2) * 0.5,
        (primitive.y1 + primitive.y2) * 0.5,
        (primitive.zIni + primitive.zFin) * 0.5,
      ],
      rotation: [0, 0, 0],
    };
  }

  if (primitive.kind === 'cylinder') {
    const depth = primitive.zFin - primitive.zIni;
    const axis = primitive.axis ?? 'Z';
    if (axis === 'X') {
      const x1 = primitive.xIni ?? primitive.cx - 0.1;
      const x2 = primitive.xFin ?? primitive.cx + 0.1;
      const cz = primitive.cz ?? (primitive.zIni + primitive.zFin) * 0.5;
      const len = Math.max(0.003, x2 - x1);
      const geom = new THREE.CylinderGeometry(primitive.radius, primitive.radius, len, 32);
      return {
        geometry: geom,
        position: [(x1 + x2) * 0.5, primitive.cy, cz],
        rotation: [0, 0, Math.PI / 2],
      };
    }
    if (axis === 'Y') {
      const y1 = primitive.yIni ?? primitive.cy - 0.1;
      const y2 = primitive.yFin ?? primitive.cy + 0.1;
      const cz = primitive.cz ?? (primitive.zIni + primitive.zFin) * 0.5;
      const len = Math.max(0.003, y2 - y1);
      const geom = new THREE.CylinderGeometry(primitive.radius, primitive.radius, len, 32);
      return {
        geometry: geom,
        position: [primitive.cx, (y1 + y2) * 0.5, cz],
        rotation: [0, 0, 0],
      };
    }
    const geom = new THREE.CylinderGeometry(primitive.radius, primitive.radius, depth, 32);
    return {
      geometry: geom,
      position: [primitive.cx, primitive.cy, (primitive.zIni + primitive.zFin) * 0.5],
      rotation: [Math.PI / 2, 0, 0],
    };
  }

  if (primitive.kind === 'polygon') {
    const depth = primitive.zFin - primitive.zIni;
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
      position: [0, 0, primitive.zIni],
      rotation: [0, 0, 0],
    };
  }

  if (primitive.kind === 'stadium') {
    const depth = primitive.zFin - primitive.zIni;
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
      position: [0, 0, primitive.zIni],
      rotation: [0, 0, 0],
    };
  }

  if (primitive.kind === 'arc_band') {
    const depth = primitive.zFin - primitive.zIni;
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
      position: [0, 0, primitive.zIni],
      rotation: [0, 0, 0],
    };
  }

  const meshData = tessellatePrimitiveMesh(primitive, { detail: 'high' });
  return {
    geometry: meshDataToBufferGeometry(meshData, primitive),
    position: [0, 0, 0],
    rotation: [0, 0, 0],
  };
}

function applyZyxPivotTransform(
  built: BuiltPrimitiveGeometry,
  primitive: SolidPrimitive
): BuiltPrimitiveGeometry {
  if (!hasNonZeroRotation(primitive.rotation)) {
    return built;
  }

  const [px, py, pz] = resolvePrimitivePivot(primitive);
  const m = buildRotationMatrixZYX(primitive.rotation);

  const localPos = new THREE.Matrix4().makeTranslation(
    built.position[0],
    built.position[1],
    built.position[2]
  );
  const localRot = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(built.rotation[0], built.rotation[1], built.rotation[2], 'XYZ')
  );
  const mLocal = localPos.multiply(localRot);

  const rZyx = new THREE.Matrix4().set(
    m[0][0], m[0][1], m[0][2], 0,
    m[1][0], m[1][1], m[1][2], 0,
    m[2][0], m[2][1], m[2][2], 0,
    0, 0, 0, 1
  );

  const tPos = new THREE.Matrix4().makeTranslation(px, py, pz);
  const tNeg = new THREE.Matrix4().makeTranslation(-px, -py, -pz);
  const mPivot = tPos.multiply(rZyx).multiply(tNeg);

  built.geometry.applyMatrix4(mPivot.multiply(mLocal));
  built.geometry.computeBoundingBox();
  built.geometry.computeBoundingSphere();

  return {
    geometry: built.geometry,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
  };
}

export function buildPrimitiveGeometry(primitive: SolidPrimitive): BuiltPrimitiveGeometry {
  // revolve/sweep/blend already bake rotation + pivot in tessellatePrimitiveMesh
  if (primitive.kind === 'revolve' || primitive.kind === 'sweep' || primitive.kind === 'blend') {
    return buildUnrotatedPrimitiveGeometry(primitive);
  }
  const built = buildUnrotatedPrimitiveGeometry(primitive);
  return applyZyxPivotTransform(built, primitive);
}

export function buildMaterialParams(material: MaterialSpec): {
  colorCss: string;
  roughness: number;
  metalness: number;
} {
  const [r, g, b] = material.rgb;
  const smoothnessNorm = Math.max(0, Math.min(100, material.smoothness)) / 100;
  const shininessNorm = Math.max(0, Math.min(128, material.shininess)) / 128;
  const roughness = Number(
    Math.min(0.95, Math.max(0.08, 1 - smoothnessNorm * 0.78 - shininessNorm * 0.14)).toFixed(3)
  );
  const metalness =
    material.shininess >= 95
      ? Number(Math.min(0.85, 0.5 + ((material.shininess - 95) / 33) * 0.3).toFixed(3))
      : Number((shininessNorm * 0.18).toFixed(3));
  return {
    colorCss: `rgb(${r}, ${g}, ${b})`,
    roughness,
    metalness,
  };
}
