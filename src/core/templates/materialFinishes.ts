import { ArchitecturalFinishPreset } from '../types';

export const ARCHITECTURAL_FINISHES: ArchitecturalFinishPreset[] = [
  {
    id: 'melamina_blanca',
    label: { es: 'Melamina Blanca', en: 'White Melamine' },
    rgb: [240, 242, 245],
    shininess: 35,
    smoothness: 62,
  },
  {
    id: 'roble_natural',
    label: { es: 'Roble Natural', en: 'Natural Oak' },
    rgb: [206, 174, 134],
    shininess: 42,
    smoothness: 52,
  },
  {
    id: 'nogal',
    label: { es: 'Nogal', en: 'Walnut' },
    rgb: [82, 54, 38],
    shininess: 48,
    smoothness: 58,
  },
  {
    id: 'acero_cepillado',
    label: { es: 'Acero Cepillado', en: 'Brushed Steel' },
    rgb: [196, 202, 208],
    shininess: 98,
    smoothness: 74,
  },
  {
    id: 'laton',
    label: { es: 'Latón', en: 'Brass' },
    rgb: [196, 164, 98],
    shininess: 110,
    smoothness: 84,
  },
  {
    id: 'marmol_claro',
    label: { es: 'Mármol Claro', en: 'Light Marble' },
    rgb: [232, 229, 222],
    shininess: 88,
    smoothness: 90,
  },
  {
    id: 'ceramico',
    label: { es: 'Cerámico', en: 'Ceramic' },
    rgb: [246, 247, 249],
    shininess: 92,
    smoothness: 92,
  },
];

export function clampShininess(value: number): number {
  if (!Number.isFinite(value)) return 60;
  return Math.max(0, Math.min(128, Math.round(value)));
}

export function clampSmoothness(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}
