import fs from 'node:fs/promises';
import { expect, Page, test } from '@playwright/test';

function trackRuntimeErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  return { pageErrors, consoleErrors };
}

async function readDownloadText(downloadPromise: Promise<import('@playwright/test').Download>) {
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const content = await fs.readFile(path!, 'utf-8');
  return { filename: download.suggestedFilename(), content, path: path! };
}

test.describe('MuebleGen E2E', () => {
  test('1. boots cleanly with live WebGL canvas and zero runtime errors', async ({ page }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');

    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible();

    await expect
      .poll(async () => {
        const box = await canvas.boundingBox();
        return box ? Math.min(box.width, box.height) : 0;
      })
      .toBeGreaterThan(200);

    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. navigates across templates, camera views, shortcuts, and inspector toggle', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    const templateSelect = page.locator('#template-select');
    for (const templateId of [
      'lavamanos',
      'mostrador_caja',
      'cocina_modular',
      'recepcion_curva',
      'estanteria',
    ]) {
      await templateSelect.selectOption(templateId);
      await expect(templateSelect).toHaveValue(templateId);
    }

    const header = page.locator('header');
    await header.getByRole('button', { name: 'Planta', exact: true }).click();
    await header.getByRole('button', { name: 'Frente', exact: true }).click();
    await header.getByRole('button', { name: 'Posterior', exact: true }).click();

    const lateralBtn = page.getByTestId('view-lateral-btn');
    await lateralBtn.click();
    await expect(lateralBtn).toContainText('I');
    await lateralBtn.click();
    await expect(lateralBtn).toContainText('D');

    await header.getByRole('button', { name: 'Iso', exact: true }).click();
    await header.getByRole('button', { name: 'Encuadrar', exact: true }).click();

    const toggleInspector = page.getByRole('button', { name: /Mostrar u ocultar panel lateral/i });
    await toggleInspector.click();
    await expect(toggleInspector).toHaveAttribute('aria-pressed', 'false');
    await toggleInspector.click();
    await expect(toggleInspector).toHaveAttribute('aria-pressed', 'true');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. supports manual numeric overrides with localStorage persistence and physical clamping', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Free manual override above slider max (3.0m -> 5.5m) without clamping notice
    const widthInput = page.locator('#param-ancho_total');
    await widthInput.fill('5.5');
    await widthInput.press('Enter');

    await expect(widthInput).toHaveValue('5.5');
    await expect(page.getByTestId('custom-override-badge')).toBeVisible();
    await expect(page.getByText('Ajuste geométrico automático')).toHaveCount(0);

    // Wait for debounced localStorage save (250ms) and reload
    await page.waitForTimeout(400);
    await page.reload();
    await expect(page.locator('#param-ancho_total')).toHaveValue('5.5');
    await expect(page.getByTestId('custom-override-badge')).toBeVisible();

    // Physically incompatible value in mostrador_caja triggers automatic clamping notice without crash
    await page.locator('#template-select').selectOption('mostrador_caja');
    const deskHeightInput = page.locator('#param-altura_escritorio');
    await deskHeightInput.fill('1.5');
    await deskHeightInput.press('Enter');

    await expect(page.getByText('Ajuste geométrico automático')).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4. round-trips JSON workspace preset with i18n, units, materials, and Yes/No toggles', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');

    // Switch language ES -> EN and units m -> mm
    await page.getByRole('button', { name: 'en', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Export .py' })).toBeVisible();

    await page.getByRole('button', { name: 'mm', exact: true }).click();
    await expect(page.locator('#param-ancho_total')).toHaveValue('1600');

    // Toggle a Yes/No visibility parameter ("Show lower doors")
    const lowerDoorsCheckbox = page
      .locator('label', { hasText: 'Show lower doors' })
      .locator('input[type="checkbox"]');
    await expect(lowerDoorsCheckbox).not.toBeChecked();
    await lowerDoorsCheckbox.check();
    await expect(lowerDoorsCheckbox).toBeChecked();

    // Customize material finish via quick architectural palette
    await page.getByRole('button', { name: 'Materials', exact: true }).click();
    const walnutBtn = page.getByTestId('finish-preset-estructura-nogal');
    await walnutBtn.click();
    await expect(page.getByTestId('material-card-estructura')).toContainText('RGB(82, 54, 38)');

    // Export JSON preset
    const jsonDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Save JSON' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(jsonDownload.filename).toMatch(/\.json$/);
    const parsed = JSON.parse(jsonDownload.content);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.language).toBe('en');
    expect(parsed.unitMode).toBe('mm');
    expect(parsed.paramsByTemplate.estanteria.Mostrar_Puertas_Inferiores).toBe(true);
    expect(parsed.materialsByTemplate.estanteria.estructura).toEqual([82, 54, 38]);

    // Reset state & switch back to ES / m
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.getByRole('button', { name: 'es', exact: true }).click();
    await page.getByRole('button', { name: 'm', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Exportar .py' })).toBeVisible();

    // Re-import exported JSON preset via file input
    await page.locator('input[type="file"][accept*=".json"]').setInputFiles(jsonDownload.path);

    // Confirm exact restoration
    await expect(page.getByRole('button', { name: 'Export .py' })).toBeVisible();
    await page.getByRole('button', { name: 'Parameters', exact: true }).click();
    await expect(page.locator('#param-ancho_total')).toHaveValue('1600');
    await expect(
      page.locator('label', { hasText: 'Show lower doors' }).locator('input[type="checkbox"]')
    ).toBeChecked();
    await page.getByRole('button', { name: 'Materials', exact: true }).click();
    await expect(page.getByTestId('material-card-estructura')).toContainText('RGB(82, 54, 38)');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('5. validates exported Revit 2027 .py payload and optional .svg/.dxf/.csv downloads', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await page.getByRole('button', { name: 'Exportar .py' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();

    // 1) Download and inspect .py script
    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );

    expect(pyDownload.filename).toBe('estanteria_revit2027.py');
    expect(pyDownload.content.startsWith('# -*- coding: utf-8 -*-\n#! python2\n')).toBe(true);
    expect(pyDownload.content).not.toContain('\r\n');
    expect(pyDownload.content.charCodeAt(0)).not.toBe(0xfeff);

    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64Chunks = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]);
    expect(b64Chunks.length).toBeGreaterThan(0);

    const decodedJson = Buffer.from(b64Chunks.join(''), 'base64').toString('utf-8');
    const payload = JSON.parse(decodedJson);
    expect(payload.templateId).toBe('estanteria');
    expect(payload.category).toBe('OST_Furniture');
    expect(Array.isArray(payload.primitives)).toBe(true);
    expect(payload.primitives.length).toBeGreaterThan(0);
    expect(Array.isArray(payload.materials)).toBe(true);
    expect(payload.materials.length).toBeGreaterThan(0);
    expect(Array.isArray(payload.infoParams)).toBe(true);

    // 2) Download and verify .SVG
    const svgDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.SVG/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(svgDownload.filename).toMatch(/\.svg$/);
    expect(svgDownload.content).toContain('<svg');
    expect(svgDownload.content).toContain('</svg>');

    // 3) Download and verify .DXF
    const dxfDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.DXF/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(dxfDownload.filename).toMatch(/\.dxf$/);
    expect(dxfDownload.content).toContain('SECTION');
    expect(dxfDownload.content).toContain('ENTITIES');
    expect(dxfDownload.content).toContain('EOF');

    // 4) Download and verify .CSV BOM
    const csvDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.CSV/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(csvDownload.filename).toMatch(/_despiece\.csv$/);
    expect(csvDownload.content).toContain(
      'role,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3'
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
