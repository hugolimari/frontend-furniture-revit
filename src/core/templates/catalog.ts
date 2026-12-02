import { TemplateDefinition } from '../types';
import { estanteriaTemplate } from './estanteria';

const REGISTRY: TemplateDefinition[] = [estanteriaTemplate];

export function listTemplates(): TemplateDefinition[] {
  return [...REGISTRY];
}

export function getTemplateById(id: string): TemplateDefinition | undefined {
  return REGISTRY.find((t) => t.id === id);
}
