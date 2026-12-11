import * as THREE from 'three';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { filterActivePrimitives, MaterialSpec, ModelIR } from '../core';
import { buildMaterialParams, buildPrimitiveGeometry } from '../viewport/primitiveGeometry';

/**
 * Exports active ModelIR solids to a 1:1 scale (meters) USDZ archive
 * configured for horizontal-plane AR Quick Look on iOS / iPadOS.
 */
export async function exportModelUsdz(model: ModelIR): Promise<Uint8Array> {
  const root = new THREE.Group();
  root.name = model.typeName || model.templateId;
  // Convert CAD Z-up coordinates cleanly into USDZ Y-up AR space (determinant = +1)
  root.rotation.x = -Math.PI / 2;

  const geometries: THREE.BufferGeometry[] = [];
  const threeMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const matSpecs = new Map<string, MaterialSpec>(model.materials.map((m) => [m.id, m]));

  try {
    for (const prim of filterActivePrimitives(model)) {
      if (prim.isVoid) continue;
      const built = buildPrimitiveGeometry(prim);
      if (!built.geometry.attributes.normal) {
        built.geometry.computeVertexNormals();
      }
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

    const exporter = new USDZExporter();
    const bytes = await exporter.parseAsync(root, {
      ar: {
        anchoring: { type: 'plane' },
        planeAnchoring: { alignment: 'horizontal' },
      },
      includeAnchoringProperties: true,
      quickLookCompatible: true,
    });
    return bytes;
  } finally {
    for (const g of geometries) g.dispose();
    for (const m of threeMaterials.values()) m.dispose();
  }
}
