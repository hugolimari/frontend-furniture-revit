import { ARCHITECTURAL_FINISHES } from '../../templates/materialFinishes';
import {
  MODULAR_CABINET_SCHEMA_VERSION,
  ModularCabinetArchetype,
  ModularCabinetSpecV1,
  ModularMaterialRoleSpec,
  validateModularCabinetSpec,
} from './schema';

function finishRole(
  finishId: string,
  revitName: string,
  labelEs: string,
  labelEn: string
): ModularMaterialRoleSpec {
  const preset = ARCHITECTURAL_FINISHES.find((f) => f.id === finishId) ?? ARCHITECTURAL_FINISHES[0];
  return {
    revitName,
    label: { es: labelEs, en: labelEn },
    rgb: [preset.rgb[0], preset.rgb[1], preset.rgb[2]],
    shininess: preset.shininess,
    smoothness: preset.smoothness,
  };
}

export interface ModularArchetypePreset {
  archetype: ModularCabinetArchetype;
  createSpec: (idOverride?: string) => ModularCabinetSpecV1;
}

/** 1. Gabinete Bajo de Cocina (zócalo, cubierta con vuelo, 1 cajón superior + 2 puertas inferiores). */
export function createBaseCabinetPreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_gabinete_bajo',
    label: {
      es: 'Gabinete Bajo de Cocina',
      en: 'Kitchen Base Cabinet',
    },
    description: {
      es: 'Módulo bajo de cocina con zócalo remetido, cubierta con vuelo frontal, cajón superior y doble puerta inferior con repisa.',
      en: 'Kitchen base cabinet with recessed plinth, overhanging countertop, top drawer, and double lower doors with interior shelf.',
    },
    archetype: 'base_cabinet',
    environment: 'cocina',
    defaultCategory: 'OST_Casework',
    tags: ['cocina', 'gabinete', 'bajo'],
    width: { default: 0.9, min: 0.45, max: 1.8, step: 0.05 },
    depth: { default: 0.6, min: 0.4, max: 0.8, step: 0.02 },
    height: { default: 0.88, min: 0.7, max: 1.05, step: 0.02 },
    boardThickness: 0.018,
    backThickness: 0.006,
    shell: {
      baseType: 'plinth',
      baseHeight: 0.1,
      plinthSetback: 0.05,
      topType: 'overlay',
      topThickness: 0.03,
      topOverhangFront: 0.025,
      topOverhangSides: 0,
      backPanel: 'inset',
    },
    rootBay: {
      kind: 'split',
      id: 'raiz',
      axis: 'vertical',
      children: [
        {
          kind: 'leaf',
          id: 'puertas_inf',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 1,
          hangingRail: false,
          front: {
            type: 'doors',
            count: 2,
            style: 'Overlay',
            hasHandles: true,
          },
        },
        {
          kind: 'leaf',
          id: 'cajon_sup',
          sizing: { mode: 'fixed', meters: 0.16 },
          shelvesCount: 0,
          hangingRail: false,
          front: {
            type: 'drawers',
            count: 1,
            hasHandles: true,
          },
        },
      ],
    },
    materials: {
      carcassMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Casco',
        'Estructura / Casco',
        'Carcass / Structure'
      ),
      frontMaterial: finishRole(
        'roble_natural',
        'Roble Natural - Frentes',
        'Puertas y Cajones',
        'Doors and Drawers'
      ),
      countertopMaterial: finishRole(
        'marmol_claro',
        'Marmol Claro - Cubierta',
        'Cubierta / Mesón',
        'Countertop'
      ),
      hardwareMaterial: finishRole(
        'acero_cepillado',
        'Acero Cepillado - Herrajes',
        'Herrajes y Tiradores',
        'Hardware and Pulls'
      ),
    },
  });
}

/** 2. Alacena / Mueble Aéreo (suspendido, 2 puertas, 2 repisas interiores). */
export function createWallCabinetPreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_alacena_aerea',
    label: {
      es: 'Alacena / Mueble Aéreo',
      en: 'Wall-Hung Upper Cabinet',
    },
    description: {
      es: 'Mueble superior suspendido de cocina o baño con dos puertas frontales y dos repisas interiores regulables.',
      en: 'Wall-hung upper cabinet for kitchen or bath with double front doors and two adjustable interior shelves.',
    },
    archetype: 'wall_cabinet',
    environment: 'cocina',
    defaultCategory: 'OST_Casework',
    tags: ['cocina', 'alacena', 'aereo'],
    width: { default: 0.8, min: 0.4, max: 1.6, step: 0.05 },
    depth: { default: 0.35, min: 0.25, max: 0.5, step: 0.02 },
    height: { default: 0.72, min: 0.45, max: 1.1, step: 0.02 },
    boardThickness: 0.018,
    backThickness: 0.006,
    shell: {
      baseType: 'wall_hung',
      topType: 'inset',
      backPanel: 'inset',
    },
    rootBay: {
      kind: 'leaf',
      id: 'vano_principal',
      shelvesCount: 2,
      hangingRail: false,
      front: {
        type: 'doors',
        count: 2,
        style: 'Overlay',
        hasHandles: true,
      },
    },
    materials: {
      carcassMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Casco',
        'Estructura / Casco',
        'Carcass / Structure'
      ),
      frontMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Frentes',
        'Puertas',
        'Doors'
      ),
      hardwareMaterial: finishRole(
        'acero_cepillado',
        'Acero Cepillado - Herrajes',
        'Herrajes y Tiradores',
        'Hardware and Pulls'
      ),
    },
  });
}

/** 3. Estantería / Librero Modular (al piso, 3 columnas con repisas asimétricas/simétricas). */
export function createBookcasePreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_estanteria',
    label: {
      es: 'Estantería / Librero Modular',
      en: 'Modular Bookcase / Shelving',
    },
    description: {
      es: 'Librero modular de piso en tres columnas con distribución proporcional y múltiples repisas abiertas.',
      en: 'Floor-standing modular bookcase with three proportional columns and open shelving.',
    },
    archetype: 'bookcase',
    environment: 'hogar',
    defaultCategory: 'OST_Furniture',
    tags: ['librero', 'estanteria', 'repisas'],
    width: { default: 1.5, min: 0.75, max: 3.0, step: 0.05 },
    depth: { default: 0.34, min: 0.24, max: 0.55, step: 0.02 },
    height: { default: 2.0, min: 0.9, max: 2.6, step: 0.05 },
    boardThickness: 0.018,
    backThickness: 0.006,
    shell: {
      baseType: 'floor',
      topType: 'inset',
      backPanel: 'inset',
    },
    rootBay: {
      kind: 'split',
      id: 'columnas',
      axis: 'horizontal',
      children: [
        {
          kind: 'leaf',
          id: 'col_izq',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 4,
          hangingRail: false,
          front: { type: 'open' },
        },
        {
          kind: 'leaf',
          id: 'col_centro',
          sizing: { mode: 'flex', weight: 1.2 },
          shelvesCount: 5,
          hangingRail: false,
          front: { type: 'open' },
        },
        {
          kind: 'leaf',
          id: 'col_der',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 4,
          hangingRail: false,
          front: { type: 'open' },
        },
      ],
    },
    materials: {
      carcassMaterial: finishRole(
        'roble_natural',
        'Roble Natural - Estructura',
        'Estructura y Repisas',
        'Structure and Shelves'
      ),
      frontMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Frentes',
        'Frentes Opcionales',
        'Optional Fronts'
      ),
      hardwareMaterial: finishRole(
        'acero_cepillado',
        'Acero Cepillado - Herrajes',
        'Herrajes',
        'Hardware'
      ),
    },
  });
}

/** 4. Clóset / Vestidor 2 Cuerpos (barra colgador + maletero izq; cajonera + repisas der). */
export function createTallCabinetPreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_closet_2cuerpos',
    label: {
      es: 'Clóset / Vestidor 2 Cuerpos',
      en: '2-Bay Wardrobe / Tall Cabinet',
    },
    description: {
      es: 'Vestidor modular de dos cuerpos con colgador y maletero superior a la izquierda, y cajonera de 3 gavetas más repisas a la derecha.',
      en: 'Two-bay modular wardrobe with hanging rail and top luggage compartment on the left, and 3-drawer bank plus shelves on the right.',
    },
    archetype: 'tall_cabinet',
    environment: 'hogar',
    defaultCategory: 'OST_Casework',
    tags: ['closet', 'vestidor', 'ropero'],
    width: { default: 1.6, min: 0.95, max: 3.0, step: 0.05 },
    depth: { default: 0.6, min: 0.48, max: 0.75, step: 0.02 },
    height: { default: 2.2, min: 1.7, max: 2.7, step: 0.05 },
    boardThickness: 0.018,
    backThickness: 0.006,
    shell: {
      baseType: 'plinth',
      baseHeight: 0.08,
      plinthSetback: 0.04,
      topType: 'inset',
      backPanel: 'inset',
    },
    rootBay: {
      kind: 'split',
      id: 'cuerpos',
      axis: 'horizontal',
      children: [
        {
          kind: 'split',
          id: 'cuerpo_izq',
          sizing: { mode: 'flex', weight: 1 },
          axis: 'vertical',
          children: [
            {
              kind: 'leaf',
              id: 'zona_colgador',
              sizing: { mode: 'flex', weight: 1 },
              shelvesCount: 0,
              hangingRail: true,
              front: { type: 'open' },
            },
            {
              kind: 'leaf',
              id: 'maletero_sup',
              sizing: { mode: 'fixed', meters: 0.36 },
              shelvesCount: 0,
              hangingRail: false,
              front: { type: 'open' },
            },
          ],
        },
        {
          kind: 'split',
          id: 'cuerpo_der',
          sizing: { mode: 'flex', weight: 1 },
          axis: 'vertical',
          children: [
            {
              kind: 'leaf',
              id: 'cajonera_inf',
              sizing: { mode: 'fixed', meters: 0.62 },
              shelvesCount: 0,
              hangingRail: false,
              front: {
                type: 'drawers',
                count: 3,
                hasHandles: true,
              },
            },
            {
              kind: 'leaf',
              id: 'repisas_der',
              sizing: { mode: 'flex', weight: 1 },
              shelvesCount: 3,
              hangingRail: false,
              front: { type: 'open' },
            },
          ],
        },
      ],
    },
    materials: {
      carcassMaterial: finishRole(
        'roble_natural',
        'Roble Natural - Casco Closet',
        'Estructura y Repisas',
        'Carcass and Shelves'
      ),
      frontMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Frentes Closet',
        'Frentes de Cajón / Puertas',
        'Drawer / Door Fronts'
      ),
      hardwareMaterial: finishRole(
        'acero_cepillado',
        'Acero Cepillado - Barra y Herrajes',
        'Barra Colgador y Tiradores',
        'Hanging Rail and Pulls'
      ),
    },
  });
}

/** 5. Credenza / Mueble TV (patas, 3 vanos: puertas laterales y vano central abierto con repisa). */
export function createCredenzaPreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_credenza_tv',
    label: {
      es: 'Credenza / Mueble TV',
      en: 'Media Credenza / TV Console',
    },
    description: {
      es: 'Credenza baja sobre cuatro patas cilíndricas con dos vanos laterales con puerta abatible y compartimento central abierto con repisa.',
      en: 'Low credenza on four cylindrical legs with side hinged-door compartments and an open center media bay with shelf.',
    },
    archetype: 'credenza',
    environment: 'hogar',
    defaultCategory: 'OST_Furniture',
    tags: ['credenza', 'tv', 'sala'],
    width: { default: 1.8, min: 1.0, max: 3.0, step: 0.05 },
    depth: { default: 0.42, min: 0.32, max: 0.6, step: 0.02 },
    height: { default: 0.56, min: 0.42, max: 0.9, step: 0.02 },
    boardThickness: 0.018,
    backThickness: 0.006,
    shell: {
      baseType: 'legs',
      baseHeight: 0.14,
      topType: 'overlay',
      topOverhangFront: 0,
      topOverhangSides: 0,
      backPanel: 'inset',
    },
    rootBay: {
      kind: 'split',
      id: 'vanos_tv',
      axis: 'horizontal',
      children: [
        {
          kind: 'leaf',
          id: 'puerta_izq',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 1,
          hangingRail: false,
          front: {
            type: 'doors',
            count: 1,
            hinge: 'left',
            style: 'Overlay',
            hasHandles: true,
          },
        },
        {
          kind: 'leaf',
          id: 'equipos_centro',
          sizing: { mode: 'flex', weight: 1.2 },
          shelvesCount: 1,
          hangingRail: false,
          front: { type: 'open' },
        },
        {
          kind: 'leaf',
          id: 'puerta_der',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 1,
          hangingRail: false,
          front: {
            type: 'doors',
            count: 1,
            hinge: 'right',
            style: 'Overlay',
            hasHandles: true,
          },
        },
      ],
    },
    materials: {
      carcassMaterial: finishRole(
        'nogal',
        'Nogal - Casco Credenza',
        'Estructura / Casco',
        'Carcass / Structure'
      ),
      frontMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Puertas',
        'Puertas Frontales',
        'Front Doors'
      ),
      countertopMaterial: finishRole(
        'nogal',
        'Nogal - Cubierta Credenza',
        'Cubierta Superior',
        'Top Surface'
      ),
      hardwareMaterial: finishRole(
        'laton',
        'Laton Cepillado - Patas y Tiradores',
        'Patas y Tiradores',
        'Legs and Pulls'
      ),
    },
  });
}

/** 6. Escritorio / Mesa con Cajonera (cubierta con vuelo, faldón/costados y columna lateral de 3 cajones). */
export function createDeskPreset(idOverride?: string): ModularCabinetSpecV1 {
  return validateModularCabinetSpec({
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id: idOverride ?? 'modular_escritorio',
    label: {
      es: 'Escritorio con Cajonera',
      en: 'Desk with 3-Drawer Pedestal',
    },
    description: {
      es: 'Escritorio de estudio u oficina con cubierta con vuelo, faldón trasero estructural y pedestal lateral fijo de 3 cajones.',
      en: 'Studio or office desk with overhanging top, structural rear modesty panel, and fixed side 3-drawer pedestal.',
    },
    archetype: 'desk',
    environment: 'oficina',
    defaultCategory: 'OST_Furniture',
    tags: ['escritorio', 'oficina', 'cajonera'],
    width: { default: 1.4, min: 0.95, max: 2.4, step: 0.05 },
    depth: { default: 0.68, min: 0.5, max: 0.9, step: 0.02 },
    height: { default: 0.75, min: 0.68, max: 0.85, step: 0.01 },
    boardThickness: 0.018,
    backThickness: 0.018,
    shell: {
      baseType: 'floor',
      hasBottomPanel: false,
      topType: 'overlay',
      topThickness: 0.025,
      topOverhangFront: 0.02,
      topOverhangSides: 0.02,
      backPanel: 'full',
    },
    rootBay: {
      kind: 'split',
      id: 'zonas_escritorio',
      axis: 'horizontal',
      children: [
        {
          kind: 'leaf',
          id: 'espacio_piernas',
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 0,
          hangingRail: false,
          front: { type: 'open' },
        },
        {
          kind: 'leaf',
          id: 'pedestal_cajones',
          sizing: { mode: 'fixed', meters: 0.42 },
          shelvesCount: 0,
          hangingRail: false,
          front: {
            type: 'drawers',
            count: 3,
            hasHandles: true,
          },
        },
      ],
    },
    materials: {
      carcassMaterial: finishRole(
        'melamina_blanca',
        'Melamina Blanca - Estructura Escritorio',
        'Estructura y Faldón',
        'Structure and Modesty Panel'
      ),
      frontMaterial: finishRole(
        'roble_natural',
        'Roble Natural - Frentes Cajonera',
        'Frentes de Cajón',
        'Drawer Fronts'
      ),
      countertopMaterial: finishRole(
        'roble_natural',
        'Roble Natural - Cubierta Escritorio',
        'Cubierta de Trabajo',
        'Desktop Surface'
      ),
      hardwareMaterial: finishRole(
        'acero_cepillado',
        'Acero Cepillado - Tiradores',
        'Herrajes y Tiradores',
        'Hardware and Pulls'
      ),
    },
  });
}

export const MODULAR_ARCHETYPE_PRESETS: readonly ModularArchetypePreset[] = [
  { archetype: 'base_cabinet', createSpec: createBaseCabinetPreset },
  { archetype: 'wall_cabinet', createSpec: createWallCabinetPreset },
  { archetype: 'bookcase', createSpec: createBookcasePreset },
  { archetype: 'tall_cabinet', createSpec: createTallCabinetPreset },
  { archetype: 'credenza', createSpec: createCredenzaPreset },
  { archetype: 'desk', createSpec: createDeskPreset },
];

export function createModularArchetypePreset(
  archetype: ModularCabinetArchetype,
  idOverride?: string
): ModularCabinetSpecV1 {
  const entry = MODULAR_ARCHETYPE_PRESETS.find((p) => p.archetype === archetype);
  if (!entry) {
    return createBaseCabinetPreset(idOverride);
  }
  return entry.createSpec(idOverride);
}
