import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { filterActivePrimitives, MaterialSpec, ModelIR } from '../core';
import { buildMaterialParams, buildPrimitiveGeometry } from '../viewport/primitiveGeometry';

function buildExportSceneGroup(model: ModelIR): { root: THREE.Group; dispose: () => void } {
  const root = new THREE.Group();
  root.name = model.typeName || model.templateId;
  // Convert CAD Z-up coordinates cleanly into standard Y-up 3D exchange space
  root.rotation.x = -Math.PI / 2;

  const geometries: THREE.BufferGeometry[] = [];
  const threeMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const matSpecs = new Map<string, MaterialSpec>(model.materials.map((m) => [m.id, m]));

  for (const prim of filterActivePrimitives(model)) {
    if (prim.isVoid) continue;
    const built = buildPrimitiveGeometry(prim);
    geometries.push(built.geometry);

    let mat = threeMaterials.get(prim.materialId);
    if (!mat) {
      const spec = matSpecs.get(prim.materialId) ?? model.materials[0];
      const p = buildMaterialParams(spec);
      mat = new THREE.MeshStandardMaterial({
        name: spec.revitName,
        color: new THREE.Color(p.colorCss),
        roughness: p.roughness,
        metalness: p.metalness,
      });
      threeMaterials.set(prim.materialId, mat);
    }

    const mesh = new THREE.Mesh(built.geometry, mat);
    mesh.name = prim.id;
    mesh.position.set(built.position[0], built.position[1], built.position[2]);
    mesh.rotation.set(built.rotation[0], built.rotation[1], built.rotation[2]);
    root.add(mesh);
  }

  root.updateMatrixWorld(true);

  return {
    root,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of threeMaterials.values()) m.dispose();
    },
  };
}

export async function exportModelGlb(model: ModelIR): Promise<ArrayBuffer> {
  const { root, dispose } = buildExportSceneGroup(model);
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

export function exportModelStl(model: ModelIR): Uint8Array {
  const { root, dispose } = buildExportSceneGroup(model);
  try {
    const exporter = new STLExporter();
    const view = exporter.parse(root, { binary: true });
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  } finally {
    dispose();
  }
}

export function exportModelObj(model: ModelIR): string {
  const { root, dispose } = buildExportSceneGroup(model);
  try {
    const exporter = new OBJExporter();
    return exporter.parse(root);
  } finally {
    dispose();
  }
}
