import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  buildRoomExportPlan,
  degToRad,
  filterActivePrimitives,
  MaterialSpec,
  RoomEvaluationResult,
  RoomExportPlan,
  RoomSceneSpecV1,
} from '../core';
import { buildMaterialParams, buildPrimitiveGeometry } from '../viewport/primitiveGeometry';

function buildUnifiedRoomSceneGroup(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan
): { root: THREE.Group; dispose: () => void } {
  const root = new THREE.Group();
  root.name = plan.roomSlug || 'KubicBIM_Room';
  // Convert CAD Z-up coordinates cleanly into standard glTF Y-up 3D exchange space
  root.rotation.x = -Math.PI / 2;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Floor Slab
  const { width, depth } = scene.envelope;
  const floorGeo = new THREE.BoxGeometry(Math.max(0.1, width), Math.max(0.1, depth), 0.024);
  const floorMat = new THREE.MeshStandardMaterial({
    name: 'KubicBIM_Floor',
    color: new THREE.Color('#2D3440'),
    roughness: 0.88,
    metalness: 0.04,
  });
  geometries.push(floorGeo);
  materials.push(floorMat);

  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'Room_Floor';
  floorMesh.position.set(width * 0.5, depth * 0.5, -0.012);
  root.add(floorMesh);

  // 2. Pierced Architectural Walls
  const wallsGroup = new THREE.Group();
  wallsGroup.name = 'Room_Walls';
  const wallMat = new THREE.MeshStandardMaterial({
    name: 'KubicBIM_Wall',
    color: new THREE.Color('#CBD5E1'),
    roughness: 0.85,
    metalness: 0.02,
  });
  materials.push(wallMat);

  for (const wb of evaluation.wallBoxes) {
    const [x1, x2, y1, y2, z1, z2] = wb.bounds;
    const dx = Math.max(0.005, x2 - x1);
    const dy = Math.max(0.005, y2 - y1);
    const dz = Math.max(0.005, z2 - z1);
    const geo = new THREE.BoxGeometry(dx, dy, dz);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, wallMat);
    mesh.name = wb.id;
    mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    wallsGroup.add(mesh);
  }
  root.add(wallsGroup);

  // 3. Architectural Openings (Glazing Panes & Door Leaves)
  const openingsGroup = new THREE.Group();
  openingsGroup.name = 'Room_Openings';

  const glassMat = new THREE.MeshStandardMaterial({
    name: 'KubicBIM_Glazing',
    color: new THREE.Color('#7DD3FC'),
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.35,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    name: 'KubicBIM_DoorLeaf',
    color: new THREE.Color('#B4885B'),
    roughness: 0.62,
    metalness: 0.04,
  });
  materials.push(glassMat, doorMat);

  for (const frame of evaluation.openingFrames) {
    if (frame.kind !== 'window_opening') continue;
    const [x1, x2, y1, y2, z1, z2] = frame.bounds;
    const isHoriz = frame.wall === 'north' || frame.wall === 'south';
    const sx = isHoriz ? Math.max(0.05, x2 - x1) : 0.025;
    const sy = isHoriz ? 0.025 : Math.max(0.05, y2 - y1);
    const sz = Math.max(0.05, z2 - z1);
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, glassMat);
    mesh.name = `Opening_${frame.openingId}`;
    mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    openingsGroup.add(mesh);
  }

  for (const sw of evaluation.doorSwings) {
    const leafGeo = new THREE.BoxGeometry(Math.max(0.1, sw.radius), 0.042, Math.max(0.5, sw.height));
    geometries.push(leafGeo);
    const leafMesh = new THREE.Mesh(leafGeo, doorMat);
    leafMesh.name = `Door_${sw.openingId}`;
    const midX = (sw.hingePoint[0] + sw.openTipPoint[0]) * 0.5;
    const midY = (sw.hingePoint[1] + sw.openTipPoint[1]) * 0.5;
    const leafAngle = Math.atan2(
      sw.openTipPoint[1] - sw.hingePoint[1],
      sw.openTipPoint[0] - sw.hingePoint[0]
    );
    leafMesh.position.set(midX, midY, sw.height * 0.5);
    leafMesh.rotation.set(0, 0, leafAngle);
    openingsGroup.add(leafMesh);
  }
  root.add(openingsGroup);

  // 4. Placed & Rotated Furniture Instances
  const furnitureRoot = new THREE.Group();
  furnitureRoot.name = 'Room_Furniture';

  for (const item of plan.items) {
    const instGroup = new THREE.Group();
    instGroup.name = `${item.code}_${item.slug}`;
    instGroup.position.set(item.position[0], item.position[1], item.position[2]);
    instGroup.rotation.set(0, 0, degToRad(item.rotationDeg));

    const matSpecs = new Map<string, MaterialSpec>(item.model.materials.map((m) => [m.id, m]));
    const instMats = new Map<string, THREE.MeshStandardMaterial>();

    for (const prim of filterActivePrimitives(item.model)) {
      if (prim.isVoid) continue;
      const built = buildPrimitiveGeometry(prim);
      geometries.push(built.geometry);

      let mat = instMats.get(prim.materialId);
      if (!mat) {
        const spec = matSpecs.get(prim.materialId) ?? item.model.materials[0];
        const p = buildMaterialParams(spec);
        mat = new THREE.MeshStandardMaterial({
          name: spec.revitName,
          color: new THREE.Color(p.colorCss),
          roughness: p.roughness,
          metalness: p.metalness,
        });
        instMats.set(prim.materialId, mat);
        materials.push(mat);
      }

      const mesh = new THREE.Mesh(built.geometry, mat);
      mesh.name = `${item.code}_${prim.id}`;
      mesh.position.set(built.position[0], built.position[1], built.position[2]);
      mesh.rotation.set(built.rotation[0], built.rotation[1], built.rotation[2]);
      instGroup.add(mesh);
    }

    furnitureRoot.add(instGroup);
  }
  root.add(furnitureRoot);

  root.updateMatrixWorld(true);

  return {
    root,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/**
 * Exports the unified multi-furniture room scene (floor, pierced walls, openings,
 * and all furniture instances at exact world position & rotation) as a binary .GLB.
 */
export async function exportRoomGlb(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan?: RoomExportPlan
): Promise<ArrayBuffer> {
  const effectivePlan = plan ?? buildRoomExportPlan(scene, evaluation);
  const { root, dispose } = buildUnifiedRoomSceneGroup(scene, evaluation, effectivePlan);
  try {
    const exporter = new GLTFExporter();
    const res = await exporter.parseAsync(root, { binary: true });
    if (res instanceof ArrayBuffer) {
      return res;
    }
    const jsonBytes = new TextEncoder().encode(JSON.stringify(res));
    return jsonBytes.buffer;
  } finally {
    dispose();
  }
}
