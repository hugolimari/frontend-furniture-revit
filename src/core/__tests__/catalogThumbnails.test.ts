import { describe, expect, it } from 'vitest';
import {
  clearTemplateThumbnailCache,
  countTemplatesByEnvironment,
  exportTemplateThumbnailSvg,
  filterTemplatesCatalog,
  getStudioPresetsForTemplate,
  getStudioPresetThumbnailData,
  getTemplateEnvironment,
  getTemplateEnvironmentLabel,
  getTemplateThumbnailData,
  listTemplates,
  TEMPLATE_ENVIRONMENTS,
  TemplateDefinition,
  TemplateEnvironment,
} from '../index';

describe('Part 7 — Visual Catalog metadata, filtering & automatic SVG thumbnails', () => {
  it('assigns every built-in template to a valid environment with complete counts', () => {
    const templates = listTemplates();
    const counts = countTemplatesByEnvironment(templates);

    expect(counts.all).toBe(templates.length);
    let sum = 0;
    for (const env of TEMPLATE_ENVIRONMENTS) {
      expect(counts[env.id]).toBeGreaterThanOrEqual(1);
      expect(getTemplateEnvironmentLabel(env.id, 'es').length).toBeGreaterThan(0);
      expect(getTemplateEnvironmentLabel(env.id, 'en').length).toBeGreaterThan(0);
      sum += counts[env.id];
    }
    expect(sum).toBe(templates.length);

    for (const tpl of templates) {
      const env = getTemplateEnvironment(tpl);
      expect(TEMPLATE_ENVIRONMENTS.some((e) => e.id === env)).toBe(true);
    }
  });

  it('filters templates by environment and accent-insensitive bilingual live search', () => {
    const templates = listTemplates();

    const kitchen = filterTemplatesCatalog(templates, { environment: 'cocina' });
    expect(kitchen.map((t) => t.id)).toEqual(
      expect.arrayContaining(['cocina_modular', 'isla_cocina'])
    );
    expect(kitchen.every((t) => getTemplateEnvironment(t) === 'cocina')).toBe(true);

    const bathroom = filterTemplatesCatalog(templates, { query: 'bano' });
    expect(bathroom.some((t) => t.id === 'lavamanos')).toBe(true);

    const englishQuery = filterTemplatesCatalog(templates, { query: 'conference' });
    expect(englishQuery.some((t) => t.id === 'mesa_reuniones')).toBe(true);

    const combined = filterTemplatesCatalog(templates, {
      environment: 'comercio',
      query: 'recepcion',
    });
    expect(combined.map((t) => t.id)).toEqual(['recepcion_curva']);

    const empty = filterTemplatesCatalog(templates, { query: 'zzzz_no_match_999' });
    expect(empty).toHaveLength(0);
  });

  it('scales cleanly to 24+ templates for environment counting and live search', () => {
    const base = listTemplates();
    const envs: TemplateEnvironment[] = ['cocina', 'bano', 'oficina', 'comercio', 'hogar'];
    const synthetic: TemplateDefinition[] = [];
    for (let i = 0; i < 24; i++) {
      const src = base[i % base.length];
      synthetic.push({
        ...src,
        id: `custom_tpl_${i + 1}`,
        environment: envs[i % envs.length],
        label: {
          es: `Módulo Especial ${i + 1}`,
          en: `Special Module ${i + 1}`,
        },
        tags: [`batch_${i + 1}`],
      });
    }

    const counts = countTemplatesByEnvironment(synthetic);
    expect(counts.all).toBe(24);
    expect(
      counts.cocina + counts.bano + counts.oficina + counts.comercio + counts.hogar
    ).toBe(24);

    const hits = filterTemplatesCatalog(synthetic, {
      environment: 'oficina',
      query: 'batch_18',
    });
    expect(hits.map((t) => t.id)).toEqual(['custom_tpl_18']);
  });

  it('generates valid, cached isometric vector SVG thumbnails for every template without NaN', () => {
    clearTemplateThumbnailCache();
    const templates = listTemplates();

    for (const tpl of templates) {
      const data = getTemplateThumbnailData(tpl);
      expect(data.templateId).toBe(tpl.id);
      expect(data.polygons.length).toBeGreaterThan(0);
      expect(data.primitiveCount).toBeGreaterThan(0);
      expect(data.dimensionsMeters[0]).toBeGreaterThan(0);
      expect(data.dimensionsMeters[1]).toBeGreaterThan(0);
      expect(data.dimensionsMeters[2]).toBeGreaterThan(0);

      // Cached reference check
      expect(getTemplateThumbnailData(tpl)).toBe(data);

      const svg = exportTemplateThumbnailSvg(tpl);
      expect(svg).toContain('<svg ');
      expect(svg).toContain(`data-template-id="${tpl.id}"`);
      expect(svg).toContain('<polygon ');
      expect(svg).toContain('</svg>');
      expect(svg).not.toContain('NaN');
      expect(svg).not.toContain('Infinity');
    }
  });

  it('generates cached wireframe schematic thumbnails for every template studio preset', () => {
    clearTemplateThumbnailCache();
    const templates = listTemplates();
    let totalPresets = 0;

    for (const tpl of templates) {
      const presets = getStudioPresetsForTemplate(tpl.id);
      for (const preset of presets) {
        totalPresets += 1;
        const data = getStudioPresetThumbnailData(tpl, preset);
        expect(data.polygons.length).toBeGreaterThan(0);
        expect(data.width).toBe(140);
        expect(data.height).toBe(84);
        expect(data.floorPoints).not.toContain('NaN');
        expect(getStudioPresetThumbnailData(tpl, preset)).toBe(data);
      }
    }

    expect(totalPresets).toBeGreaterThan(10);
  });
});
