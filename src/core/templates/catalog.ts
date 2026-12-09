import { TemplateDefinition } from '../types';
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
