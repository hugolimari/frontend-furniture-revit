import { TemplateDefinition } from '../types';
import { closetVestidorTemplate } from './closetVestidor';
import { cocinaModularTemplate } from './cocinaModular';
import { estanteriaTemplate } from './estanteria';
import { lavamanosTemplate } from './lavamanos';
import { mostradorCajaTemplate } from './mostradorCaja';
import { recepcionCurvaTemplate } from './recepcionCurva';

const REGISTRY: TemplateDefinition[] = [
  estanteriaTemplate,
  lavamanosTemplate,
  mostradorCajaTemplate,
  cocinaModularTemplate,
  closetVestidorTemplate,
  recepcionCurvaTemplate,
];

export function listTemplates(): TemplateDefinition[] {
  return [...REGISTRY];
}

export function getTemplateById(id: string): TemplateDefinition | undefined {
  return REGISTRY.find((t) => t.id === id);
}
