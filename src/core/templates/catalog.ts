import { TemplateDefinition } from '../types';
import { estanteriaTemplate } from './estanteria';
import { lavamanosTemplate } from './lavamanos';
import { mostradorCajaTemplate } from './mostradorCaja';

const REGISTRY: TemplateDefinition[] = [
  estanteriaTemplate,
  lavamanosTemplate,
  mostradorCajaTemplate,
];

export function listTemplates(): TemplateDefinition[] {
  return [...REGISTRY];
}

export function getTemplateById(id: string): TemplateDefinition | undefined {
  return REGISTRY.find((t) => t.id === id);
}
