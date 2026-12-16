import { Language, RevitCategoryId, TemplateDefinition, TemplateEnvironment } from '../types';
import { bancaJardineraTemplate } from './bancaJardinera';
import { boothRestauranteTemplate } from './boothRestaurante';
import { camaCabeceraTemplate } from './camaCabecera';
import { closetVestidorTemplate } from './closetVestidor';
import { cocinaModularTemplate } from './cocinaModular';
import { estacionTrabajoTemplate } from './estacionTrabajo';
import { estanteriaTemplate } from './estanteria';
import { islaCocinaTemplate } from './islaCocina';
import { lavamanosTemplate } from './lavamanos';
import { mesaReunionesTemplate } from './mesaReuniones';
import { mostradorCajaTemplate } from './mostradorCaja';
import { muebleTvAlistonadoTemplate } from './muebleTvAlistonado';
import { recepcionCurvaTemplate } from './recepcionCurva';

export interface TemplateEnvironmentInfo {
  id: TemplateEnvironment;
  label: Record<Language, string>;
}

export const TEMPLATE_ENVIRONMENTS: readonly TemplateEnvironmentInfo[] = [
  { id: 'cocina', label: { es: 'Cocina', en: 'Kitchen' } },
  { id: 'bano', label: { es: 'Baño', en: 'Bathroom' } },
  { id: 'oficina', label: { es: 'Oficina', en: 'Office' } },
  { id: 'comercio', label: { es: 'Comercio', en: 'Commercial' } },
  { id: 'hogar', label: { es: 'Hogar', en: 'Home' } },
] as const;

export interface RevitCategoryInfo {
  id: RevitCategoryId;
  label: Record<Language, string>;
}

export const REVIT_CATEGORY_LIST: readonly RevitCategoryInfo[] = [
  { id: 'OST_Furniture', label: { es: 'Mobiliario', en: 'Furniture' } },
  { id: 'OST_Casework', label: { es: 'Carpintería fija / Obra', en: 'Casework / Millwork' } },
  { id: 'OST_PlumbingFixtures', label: { es: 'Aparatos sanitarios', en: 'Plumbing Fixtures' } },
  { id: 'OST_GenericModel', label: { es: 'Modelo genérico', en: 'Generic Model' } },
] as const;

export function getRevitCategoryLabel(
  category: RevitCategoryId,
  language: Language
): string {
  const entry = REVIT_CATEGORY_LIST.find((c) => c.id === category);
  return entry ? entry.label[language] : category;
}

export interface TemplateCatalogMeta {
  environment: TemplateEnvironment;
  tags: string[];
}

const DEFAULT_TEMPLATE_META: Record<string, TemplateCatalogMeta> = {
  cocina_modular: {
    environment: 'cocina',
    tags: ['cocina', 'kitchen', 'alacena', 'gabinete', 'tarja', 'fregadero', 'casework', 'modular'],
  },
  isla_cocina: {
    environment: 'cocina',
    tags: ['isla', 'island', 'cocina', 'kitchen', 'barra', 'bar', 'desayunador', 'cascada'],
  },
  lavamanos: {
    environment: 'bano',
    tags: ['bano', 'bathroom', 'lavamanos', 'lavabo', 'vanity', 'sink', 'sanitario', 'plumbing'],
  },
  estacion_trabajo: {
    environment: 'oficina',
    tags: ['escritorio', 'desk', 'workstation', 'oficina', 'office', 'cajonera', 'puesto', 'trabajo'],
  },
  mesa_reuniones: {
    environment: 'oficina',
    tags: ['mesa', 'table', 'reuniones', 'meeting', 'conference', 'conferencia', 'juntas', 'oficina'],
  },
  mostrador_caja: {
    environment: 'comercio',
    tags: ['mostrador', 'caja', 'counter', 'checkout', 'retail', 'tienda', 'comercio', 'pos'],
  },
  recepcion_curva: {
    environment: 'comercio',
    tags: ['recepcion', 'reception', 'curva', 'curved', 'lobby', 'hotel', 'comercio', 'atencion'],
  },
  booth_restaurante: {
    environment: 'comercio',
    tags: ['booth', 'cabina', 'restaurante', 'restaurant', 'acustico', 'hospitality', 'comedor', 'comercio'],
  },
  banca_jardinera: {
    environment: 'comercio',
    tags: ['banca', 'bench', 'jardinera', 'planter', 'urbana', 'urban', 'lobby', 'exterior', 'comercio'],
  },
  estanteria: {
    environment: 'hogar',
    tags: ['estanteria', 'librero', 'bookshelf', 'shelving', 'repisa', 'almacenaje', 'hogar', 'home', 'oficina'],
  },
  closet_vestidor: {
    environment: 'hogar',
    tags: ['closet', 'vestidor', 'wardrobe', 'armario', 'ropero', 'dormitorio', 'bedroom', 'hogar'],
  },
  mueble_tv_alistonado: {
    environment: 'hogar',
    tags: ['tv', 'television', 'media', 'sala', 'living', 'alistonado', 'slat', 'consola', 'hogar'],
  },
  cama_cabecera: {
    environment: 'hogar',
    tags: ['cama', 'bed', 'cabecera', 'headboard', 'buro', 'nightstand', 'dormitorio', 'bedroom', 'hogar'],
  },
};

const REGISTRY: TemplateDefinition[] = [
  estanteriaTemplate,
  lavamanosTemplate,
  mostradorCajaTemplate,
  cocinaModularTemplate,
  closetVestidorTemplate,
  recepcionCurvaTemplate,
  mesaReunionesTemplate,
  bancaJardineraTemplate,
  estacionTrabajoTemplate,
  islaCocinaTemplate,
  muebleTvAlistonadoTemplate,
  camaCabeceraTemplate,
  boothRestauranteTemplate,
];

export function listTemplates(): TemplateDefinition[] {
  return [...REGISTRY];
}

export function getTemplateById(id: string): TemplateDefinition | undefined {
  return REGISTRY.find((t) => t.id === id);
}

export function getTemplateEnvironment(tpl: TemplateDefinition): TemplateEnvironment {
  if (tpl.environment) {
    return tpl.environment;
  }
  const meta = DEFAULT_TEMPLATE_META[tpl.id];
  if (meta) {
    return meta.environment;
  }
  if (tpl.defaultCategory === 'OST_PlumbingFixtures') return 'bano';
  if (tpl.defaultCategory === 'OST_Casework') return 'cocina';
  return 'hogar';
}

export function getTemplateEnvironmentLabel(
  env: TemplateEnvironment,
  language: Language
): string {
  const entry = TEMPLATE_ENVIRONMENTS.find((e) => e.id === env);
  return entry ? entry.label[language] : env;
}

export function getTemplateCatalogTags(tpl: TemplateDefinition): string[] {
  const base = DEFAULT_TEMPLATE_META[tpl.id]?.tags ?? [];
  const custom = tpl.tags ?? [];
  return Array.from(new Set([...base, ...custom]));
}

export function normalizeCatalogSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface CatalogFilterOptions {
  query?: string;
  environment?: TemplateEnvironment | 'all';
}

export function filterTemplatesCatalog(
  templates: readonly TemplateDefinition[],
  options: CatalogFilterOptions = {}
): TemplateDefinition[] {
  const envFilter = options.environment ?? 'all';
  const normalizedQuery = normalizeCatalogSearch(options.query ?? '');
  const tokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  return templates.filter((tpl) => {
    const env = getTemplateEnvironment(tpl);
    if (envFilter !== 'all' && env !== envFilter) {
      return false;
    }
    if (tokens.length === 0) {
      return true;
    }
    const envInfo = TEMPLATE_ENVIRONMENTS.find((e) => e.id === env);
    const haystack = normalizeCatalogSearch(
      [
        tpl.id,
        tpl.label.es,
        tpl.label.en,
        tpl.description.es,
        tpl.description.en,
        tpl.defaultCategory,
        getRevitCategoryLabel(tpl.defaultCategory, 'es'),
        getRevitCategoryLabel(tpl.defaultCategory, 'en'),
        env,
        envInfo?.label.es ?? '',
        envInfo?.label.en ?? '',
        ...getTemplateCatalogTags(tpl),
      ].join(' ')
    );
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function countTemplatesByEnvironment(
  templates: readonly TemplateDefinition[]
): Record<TemplateEnvironment | 'all', number> {
  const counts: Record<TemplateEnvironment | 'all', number> = {
    all: templates.length,
    cocina: 0,
    bano: 0,
    oficina: 0,
    comercio: 0,
    hogar: 0,
  };
  for (const tpl of templates) {
    const env = getTemplateEnvironment(tpl);
    counts[env] += 1;
  }
  return counts;
}
