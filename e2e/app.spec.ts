import fs from 'node:fs/promises';
import { expect, Page, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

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

async function selectTemplateFromCatalog(page: Page, templateId: string) {
  await page.getByTestId('template-catalog-trigger').click();
  const modal = page.getByTestId('template-catalog-modal');
  await expect(modal).toBeVisible();
  await modal.getByTestId('catalog-env-all').click();
  const search = modal.getByTestId('catalog-search-input');
  await search.fill('');
  await modal.getByTestId(`catalog-card-${templateId}`).click();
  await expect(modal).not.toBeVisible();
  await expect(page.getByTestId('template-catalog-trigger')).toHaveAttribute(
    'data-active-template',
    templateId
  );
}

async function openSettingsMenu(page: Page) {
  const menu = page.getByTestId('topbar-settings-menu');
  if (!(await menu.isVisible())) {
    await page.getByTestId('topbar-settings-btn').click();
    await expect(menu).toBeVisible();
  }
  return menu;
}

async function switchLanguage(page: Page, lang: 'es' | 'en') {
  const menu = await openSettingsMenu(page);
  await menu.getByTestId(`settings-lang-${lang}`).click();
  await page.getByTestId('topbar-settings-btn').click();
}

async function switchUnitMode(page: Page, unit: 'm' | 'mm') {
  const menu = await openSettingsMenu(page);
  await menu.getByTestId(`settings-unit-${unit}`).click();
  await page.getByTestId('topbar-settings-btn').click();
}

async function clickSettingsAction(page: Page, name: string) {
  const menu = await openSettingsMenu(page);
  await menu.getByRole('menuitem', { name, exact: true }).click();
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

    for (const templateId of [
      'lavamanos',
      'mostrador_caja',
      'cocina_modular',
      'recepcion_curva',
      'estanteria',
    ]) {
      await selectTemplateFromCatalog(page, templateId);
    }

    const camBar = page.getByTestId('viewport-camera-bar');
    await expect(camBar).toBeVisible();
    await camBar.getByRole('button', { name: 'Planta', exact: true }).click();
    await camBar.getByRole('button', { name: 'Frente', exact: true }).click();
    await camBar.getByRole('button', { name: 'Posterior', exact: true }).click();

    const lateralBtn = page.getByTestId('view-lateral-btn');
    await lateralBtn.click();
    await expect(lateralBtn).toContainText('I');
    await lateralBtn.click();
    await expect(lateralBtn).toContainText('D');

    await camBar.getByRole('button', { name: 'Iso', exact: true }).click();
    await camBar.getByRole('button', { name: 'Encuadrar', exact: true }).click();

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
    await selectTemplateFromCatalog(page, 'mostrador_caja');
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

    // Switch language ES -> EN and units m -> mm via discrete Settings menu
    await switchLanguage(page, 'en');
    await expect(page.getByRole('button', { name: 'Export .py' })).toBeVisible();

    await switchUnitMode(page, 'mm');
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

    // Customize insertion point (originMode -> center)
    await page.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    await page.getByTestId('origin-mode-center').click();
    await expect(page.getByTestId('origin-mode-center')).toHaveAttribute('aria-pressed', 'true');

    // Export JSON preset via Settings menu
    const jsonDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        clickSettingsAction(page, 'Save JSON'),
      ]).then(([dl]) => dl)
    );
    expect(jsonDownload.filename).toMatch(/\.json$/);
    const parsed = JSON.parse(jsonDownload.content);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.language).toBe('en');
    expect(parsed.unitMode).toBe('mm');
    expect(parsed.originMode).toBe('center');
    expect(parsed.paramsByTemplate.estanteria.Mostrar_Puertas_Inferiores).toBe(true);
    expect(parsed.materialsByTemplate.estanteria.estructura).toEqual([82, 54, 38]);

    // Reset state & switch back to ES / m / corner
    await page.getByTestId('origin-mode-corner').click();
    await clickSettingsAction(page, 'Reset');
    await switchLanguage(page, 'es');
    await switchUnitMode(page, 'm');
    await expect(page.getByRole('button', { name: 'Exportar .py' })).toBeVisible();

    // Re-import exported JSON preset via file input
    await page.locator('input[type="file"][accept*=".json"]').setInputFiles(jsonDownload.path);

    // Confirm exact restoration
    await expect(page.getByRole('button', { name: 'Export .py' })).toBeVisible();
    await page.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    await expect(page.getByTestId('origin-mode-center')).toHaveAttribute('aria-pressed', 'true');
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

  test('5. validates exported Revit 2024–2027 .py payload (materials, strong ref planes, originMode) and .svg/.dxf/.csv downloads', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');

    // Switch insertion point (originMode) to 'back-center' in Revit / LOD tab
    await page.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    const backCenterBtn = page.getByTestId('origin-mode-back-center');
    await expect(backCenterBtn).toBeVisible();
    await backCenterBtn.click();
    await expect(backCenterBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('revit-material-params-card')).toContainText('Mat_Estructura');

    await page.getByRole('button', { name: 'Exportar .py' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Revit 2024–2027');
    await expect(dialog).toContainText('Centro posterior');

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

    // Revit 2024–2027 Pro features: editable material params & strong perimeter reference planes
    expect(pyDownload.content).toContain('Revit 2024-2027');
    expect(pyDownload.content).toContain('GroupTypeId.Materials');
    expect(pyDownload.content).toContain('SpecTypeId.Reference.Material');
    expect(pyDownload.content).toContain('fm.AssociateElementParameterToFamilyParameter(p_mat, mat_fp)');
    expect(pyDownload.content).toContain('RP_IS_REFERENCE_STRONG = 13');
    expect(pyDownload.content).toContain('"MG_Ref_Izquierda"');
    expect(pyDownload.content).toContain('"MG_Ref_Superior"');

    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64Chunks = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]);
    expect(b64Chunks.length).toBeGreaterThan(0);

    const decodedJson = Buffer.from(b64Chunks.join(''), 'base64').toString('utf-8');
    const payload = JSON.parse(decodedJson);
    expect(payload.templateId).toBe('estanteria');
    expect(payload.category).toBe('OST_Furniture');
    expect(payload.originMode).toBe('back-center');
    expect(payload.activeBounds[0]).toBeCloseTo(-0.8, 3);
    expect(payload.activeBounds[1]).toBeCloseTo(0.8, 3);
    expect(payload.activeBounds[3]).toBeCloseTo(0, 3);
    expect(Array.isArray(payload.primitives)).toBe(true);
    expect(payload.primitives.length).toBeGreaterThan(0);
    expect(Array.isArray(payload.materials)).toBe(true);
    expect(payload.materials.length).toBeGreaterThan(0);
    expect(payload.materials[0].paramName).toBe('Mat_Estructura');
    expect(Array.isArray(payload.infoParams)).toBe(true);

    // 2) Download and verify .SVG reflects active originMode marker
    const svgDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.SVG/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(svgDownload.filename).toMatch(/\.svg$/);
    expect(svgDownload.content).toContain('<svg');
    expect(svgDownload.content).toContain('data-origin-mode="back-center"');
    expect(svgDownload.content).toContain('</svg>');

    // 3) Download and verify .DXF reflects shifted back-center coordinates (-0.8000 / 0.8000)
    const dxfDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.DXF/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(dxfDownload.filename).toMatch(/\.dxf$/);
    expect(dxfDownload.content).toContain('SECTION');
    expect(dxfDownload.content).toContain('ENTITIES');
    expect(dxfDownload.content).toContain('-0.8000');
    expect(dxfDownload.content).toContain('0.8000');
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

  test('6. validates Part 3 Advanced BIM: extended metadata, Multi-Type variants, Shared Parameters .txt, and MEP connectors', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Select lavamanos (has 9 default MEP connectors: 3 basins x sanitary/cold/hot)
    await selectTemplateFromCatalog(page, 'lavamanos');

    // Verify 3D Viewport MEP toggle button appears and toggles state cleanly
    const mepToggle = page.getByTestId('toggle-mep-connectors');
    await expect(mepToggle).toBeVisible();
    await expect(mepToggle).toContainText('MEP (9)');
    await expect(mepToggle).toHaveAttribute('aria-pressed', 'true');
    await mepToggle.click();
    await expect(mepToggle).toHaveAttribute('aria-pressed', 'false');
    await mepToggle.click();
    await expect(mepToggle).toHaveAttribute('aria-pressed', 'true');

    // Switch to Revit / LOD tab and verify MEP connectors card + originMode translation
    await page.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    const mepCard = page.getByTestId('mep-connectors-card');
    await expect(mepCard).toBeVisible();
    await expect(mepCard).toContainText('Ø40mm');

    await page.getByTestId('origin-mode-back-center').click();
    await expect(page.getByTestId('origin-mode-back-center')).toHaveAttribute('aria-pressed', 'true');

    // Fill extended BIM metadata fields
    await page.locator('#bim-manufacturer').fill('Estudio BIM Pro');
    await page.locator('#bim-model-code').fill('LAV-3B-PRO');
    await page.locator('#bim-keynote').fill('22 42 16');
    await page.locator('#bim-classification-code').fill('23.40.20.11');
    await page.locator('#bim-unit-cost').fill('1850.5');
    await page.locator('#bim-url').fill('https://mueblegen.local/lav-3b');

    // Configure optional Shared Parameters local file path
    await page.locator('#shared-params-path').fill('C:\\BIM\\MuebleGen_SharedParameters.txt');

    // Capture a Multi-Type variant
    await page.locator('#type-variant-name').fill('Lavamanos Grafito Pro');
    await page.getByTestId('add-type-variant-btn').click();
    await expect(page.getByTestId('type-variants-card')).toContainText('Lavamanos Grafito Pro');

    // Open Export Modal and inspect summaries
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('export-summary-type-variants')).toContainText('2');
    await expect(dialog.getByTestId('export-summary-mep')).toContainText('9');
    await expect(dialog.getByTestId('export-summary-shared-params')).toBeVisible();

    // Download .py and validate extended metadata, Multi-Type, Shared Parameters, and shifted MEP connectors
    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(pyDownload.filename).toBe('lavamanos_revit2027.py');
    expect(pyDownload.content).toContain('ConnectorElement.CreatePipeConnector');
    expect(pyDownload.content).toContain('ConnectorElement.CreateElectricalConnector');
    expect(pyDownload.content).toContain('apply_type_variants');
    expect(pyDownload.content).toContain('OpenSharedParameterFile()');
    expect(pyDownload.content).toContain('BuiltInParameter.ALL_MODEL_MANUFACTURER');
    expect(pyDownload.content).toContain('BuiltInParameter.ALL_MODEL_COST');

    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64Chunks = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]);
    const payload = JSON.parse(Buffer.from(b64Chunks.join(''), 'base64').toString('utf-8'));
    expect(payload.originMode).toBe('back-center');
    expect(payload.identity.manufacturer).toBe('Estudio BIM Pro');
    expect(payload.identity.modelCode).toBe('LAV-3B-PRO');
    expect(payload.identity.keynote).toBe('22 42 16');
    expect(payload.identity.classificationCode).toBe('23.40.20.11');
    expect(payload.identity.unitCost).toBe(1850.5);
    expect(payload.identity.url).toBe('https://mueblegen.local/lav-3b');
    expect(payload.sharedParameters).toEqual({
      filePath: 'C:\\BIM\\MuebleGen_SharedParameters.txt',
      bindInfoParams: true,
    });
    expect(payload.typeVariants).toHaveLength(1);
    expect(payload.typeVariants[0].typeName).toBe('Lavamanos Grafito Pro');
    expect(payload.connectors).toHaveLength(9);
    // Back-center shifts X around 0 (minX = -0.7, maxX = +0.7 for default 1.4m lavamanos)
    const sanitary1 = payload.connectors.find((c: { id: string }) => c.id === 'mep_sanitary_1');
    const siphon1 = payload.primitives.find((p: { id: string }) => p.id === 'sifon_1');
    expect(sanitary1.position[0]).toBeCloseTo(siphon1.cx, 3);
    expect(sanitary1.position[1]).toBeCloseTo(siphon1.cy, 3);
    expect(sanitary1.position[2]).toBeCloseTo(siphon1.zIni, 3);

    // Download MuebleGen_SharedParameters.txt twice and verify exact byte determinism
    const spDownload1 = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-shared-params-btn').click(),
      ]).then(([dl]) => dl)
    );
    const spDownload2 = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-shared-params-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(spDownload1.filename).toBe('MuebleGen_SharedParameters.txt');
    expect(spDownload1.content).toBe(spDownload2.content);
    expect(spDownload1.content).toContain('*META\tVERSION\tMINVERSION');
    expect(spDownload1.content).toContain('MuebleGen_ClassificationCode\tTEXT');
    expect(spDownload1.content).toContain('MuebleGen_Info_Ancho_Total_X\tLENGTH');

    // Close modal and verify MEP connector HUD count updates across estacion_trabajo and isla_cocina
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await selectTemplateFromCatalog(page, 'estacion_trabajo');
    await expect(page.getByTestId('toggle-mep-connectors')).toContainText('MEP (4)');

    await selectTemplateFromCatalog(page, 'isla_cocina');
    await expect(page.getByTestId('toggle-mep-connectors')).toContainText('MEP (1)');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('7. Part 4 Revit Bridge stays 100% offline with zero local network requests or console errors when off', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);
    const bridgeRequests: string[] = [];

    page.on('request', (req) => {
      if (req.url().includes('127.0.0.1:48621')) {
        bridgeRequests.push(req.url());
      }
    });

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    const topbarBridge = page.getByTestId('topbar-bridge-indicator');
    await expect(topbarBridge).toBeVisible();
    await expect(topbarBridge).toHaveAttribute('data-bridge-status', 'offline');

    // Open ExportModal and inspect offline bridge state + intact .py download
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('bridge-status-badge')).toHaveAttribute(
      'data-bridge-status',
      'offline'
    );
    await expect(dialog.getByTestId('bridge-send-btn')).toBeDisabled();

    // Traditional .py download still works cleanly while bridge is off
    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(pyDownload.filename).toBe('estanteria_revit2027.py');
    expect(pyDownload.content).toContain('PAYLOAD_B64');

    expect(bridgeRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('8. Part 4 Revit Bridge connects and sends validated JSON ModelIR via 1-click for .rfa and .rft->.rvt actions', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);
    const expectedToken = 'session_token_e2e_1234567890';
    const capturedSends: Array<Record<string, unknown>> = [];

    await page.route('http://127.0.0.1:48621/api/v1/*', async (route) => {
      const req = route.request();
      const origin = req.headers()['origin'] ?? 'http://127.0.0.1:4173';
      const corsHeaders = {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, X-MuebleGen-Token, X-MuebleGen-Protocol, Authorization',
        'Access-Control-Allow-Private-Network': 'true',
        Vary: 'Origin',
      };

      if (req.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }

      const token = req.headers()['x-mueblegen-token'] ?? '';
      const authed = token === expectedToken;

      if (req.url().endsWith('/api/v1/health')) {
        await route.fulfill({
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ok: true,
            service: 'mueblegen-revit-bridge',
            protocolVersion: 1,
            bridgeVersion: '1.0.0',
            supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
            authRequired: true,
            authenticated: authed,
            ...(authed
              ? {
                  revitVersion: '2026',
                  activeDocumentType: 'family',
                  activeDocumentTitle: 'Estanteria.rfa',
                }
              : {}),
          }),
        });
        return;
      }

      if (req.url().endsWith('/api/v1/send') && req.method() === 'POST') {
        expect(authed).toBe(true);
        expect(req.headers()['x-mueblegen-protocol']).toBe('1');
        const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
        capturedSends.push(body);

        // Zero-RCE assertion: payload must never contain executable Python fields
        expect(body.protocolVersion).toBe(1);
        expect(body.python).toBeUndefined();
        expect(body.script).toBeUndefined();
        const modelObj = body.model as Record<string, unknown>;
        expect(modelObj.templateId).toBe('estanteria');
        expect(Array.isArray(modelObj.primitives)).toBe(true);

        const action = String(body.action);
        const solidsCount = (modelObj.primitives as unknown[]).length;
        await route.fulfill({
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ok: true,
            protocolVersion: 1,
            requestId: body.requestId,
            action,
            message:
              action === 'create_and_load_rvt'
                ? 'Familia creada desde .rft y cargada en proyecto .rvt.'
                : 'Familia generada en el documento .rfa activo.',
            summary: {
              solids: solidsCount,
              materialParams: 2,
              referencePlanes: 5,
              symbolicLines: 1,
              mepConnectors: 0,
              familyTypes: 1,
              sharedParams: 0,
              ...(action === 'create_and_load_rvt'
                ? {
                    savedRfaPath: 'C:\\BIM\\Estanteria.rfa',
                    loadedIntoProject: true,
                    familyName: 'Estanteria',
                  }
                : { familyName: 'Estanteria.rfa' }),
            },
          }),
        });
        return;
      }

      await route.fulfill({ status: 404, headers: corsHeaders, body: '{}' });
    });

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Open bridge settings directly from TopBar indicator
    const topbarBridge = page.getByTestId('topbar-bridge-indicator');
    await topbarBridge.click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('bridge-settings-panel')).toBeVisible();

    // Enter session token and connect
    await dialog.locator('#bridge-token').fill(expectedToken);
    await dialog.getByTestId('bridge-check-btn').click();

    await expect(dialog.getByTestId('bridge-status-badge')).toHaveAttribute(
      'data-bridge-status',
      'connected'
    );
    await expect(dialog.getByTestId('bridge-status-badge')).toContainText('Revit 2026');
    await expect(topbarBridge).toHaveAttribute('data-bridge-status', 'connected');

    // Action 1: Send to active .rfa
    await dialog.getByTestId('bridge-send-btn').click();
    const banner = dialog.getByTestId('bridge-result-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Familia generada en el documento .rfa activo.');

    // Action 2: Switch to create_and_load_rvt with .rft path and send
    await dialog.locator('#bridge-action-select').selectOption('create_and_load_rvt');
    await dialog.locator('#bridge-rft-path').fill('C:\\Templates\\Metric Furniture.rft');
    await dialog.getByTestId('bridge-send-btn').click();

    await expect(banner).toContainText('Familia creada desde .rft y cargada en proyecto .rvt.');
    await expect(banner).toContainText('C:\\BIM\\Estanteria.rfa');

    expect(capturedSends).toHaveLength(2);
    expect(capturedSends[0].action).toBe('generate_active_rfa');
    expect(capturedSends[1].action).toBe('create_and_load_rvt');
    expect((capturedSends[1].options as Record<string, unknown>).rftPath).toBe(
      'C:\\Templates\\Metric Furniture.rft'
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('9. Part 5 Cutting & Costs Optimizer: 2D Nesting SVG, grain lock, edge banding, hardware, persisted prices, and .CSV/.SVG exports', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch to closet_vestidor and enable front doors so panels, doors, drawers, hinges, pulls & rods are all active
    await selectTemplateFromCatalog(page, 'closet_vestidor');

    const doorsCheckbox = page
      .locator('label', { hasText: 'Mostrar puertas frontales' })
      .locator('input[type="checkbox"]');
    await doorsCheckbox.check();
    await expect(doorsCheckbox).toBeChecked();

    // Open Cutting & Costs modal from TopBar
    await page.getByTestId('topbar-cutting-btn').click();
    const modal = page.getByTestId('cutting-cost-modal');
    await expect(modal).toBeVisible();

    // Verify KPI strip & interactive SVG sheet viewer
    await expect(modal.getByTestId('kpi-total-sheets')).not.toHaveText('0');
    const svgViewer = modal.getByTestId('cutting-svg-viewer');
    await expect(svgViewer).toBeVisible();

    // Click a placed piece in the SVG to inspect exact coordinates & edge banding
    const firstPiece = svgViewer.locator('[data-testid^="svg-piece-"]').first();
    await firstPiece.click();
    await expect(modal.getByTestId('cutting-piece-inspector')).toContainText('mm');

    // Switch commercial sheet to 2750x1830, algorithm to guillotine, and toggle grain lock
    await modal.locator('#cutting-sheet-select').selectOption('sheet_2750x1830');
    await modal.locator('#cutting-algorithm-select').selectOption('guillotine');
    const grainToggle = modal.getByTestId('grain-toggle-casco');
    const beforeGrain = await grainToggle.getAttribute('aria-pressed');
    await grainToggle.click();
    await expect(grainToggle).toHaveAttribute(
      'aria-pressed',
      beforeGrain === 'true' ? 'false' : 'true'
    );

    // Inspect Edge Banding & Hardware tab
    await modal.getByTestId('cutting-tab-materials').click();
    await expect(modal.getByTestId('edge-045-gross')).toContainText('m');
    await expect(modal.getByTestId('edge-20-gross')).toContainText('m');
    await expect(modal.getByTestId('hw-row-pulls')).toBeVisible();
    await expect(modal.getByTestId('hw-row-hinges')).toBeVisible();
    await expect(modal.getByTestId('hw-row-drawer_slides')).toBeVisible();
    await expect(modal.getByTestId('hw-row-hanging_rods')).toBeVisible();

    // Inspect Cost Estimator tab, edit currency & unit price, verify live total & localStorage persistence
    await modal.getByTestId('cutting-tab-budget').click();
    await modal.locator('#budget-currency').selectOption('MXN');
    await modal.locator('#budget-default-sheet-price').fill('1250');
    await modal.locator('#budget-overhead-pct').fill('15');
    await expect(modal.getByTestId('budget-grand-total')).toContainText('MXN');

    // Export .CSV and .SVG cutting plans and inspect downloaded files
    const csvDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        modal.getByTestId('cutting-export-csv-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(csvDownload.filename).toBe('closet_vestidor_corte_costos.csv');
    expect(csvDownload.content).toContain('CUT_PIECE');
    expect(csvDownload.content).toContain('GRAND_TOTAL');
    expect(csvDownload.content).toContain('MXN');

    const svgDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        modal.getByTestId('cutting-export-svg-all-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(svgDownload.filename).toBe('closet_vestidor_plano_corte.svg');
    expect(svgDownload.content).toContain('<svg ');
    expect(svgDownload.content).toContain('data-algorithm="guillotine"');
    expect(svgDownload.content).toContain('</svg>');

    // Reload page and confirm edited unit prices & settings persisted in localStorage
    await page.waitForTimeout(350);
    await page.reload();
    await expect(page.locator('canvas').first()).toBeVisible();
    await page.getByTestId('topbar-cutting-btn').click();
    await expect(modal).toBeVisible();
    await expect(modal.locator('#cutting-sheet-select')).toHaveValue('sheet_2750x1830');
    await expect(modal.locator('#cutting-algorithm-select')).toHaveValue('guillotine');
    await modal.getByTestId('cutting-tab-budget').click();
    await expect(modal.locator('#budget-currency')).toHaveValue('MXN');
    await expect(modal.locator('#budget-default-sheet-price')).toHaveValue('1250');
    await expect(modal.locator('#budget-overhead-pct')).toHaveValue('15');

    // Switch UI language to EN and verify bilingual labels in modal
    await modal.getByRole('button', { name: 'Cerrar' }).click();
    await switchLanguage(page, 'en');
    await expect(page.getByTestId('topbar-cutting-btn')).toContainText('Cutting & Costs');
    await page.getByTestId('topbar-cutting-btn').click();
    await expect(modal).toContainText('2D Cutting Plan');
    await expect(modal).toContainText('Cost Estimator');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('10. Part 6 Shareable URL (#s=...) hydration, reload, corrupt-hash safety, and lazy-loaded Multi-Page PDF Dossier export', async ({
    page,
    context,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Customize a template (mesa_reuniones): dimensions, material finish, originMode, BIM identity
    await selectTemplateFromCatalog(page, 'mesa_reuniones');

    const lengthInput = page.locator('#param-largo_total');
    await lengthInput.fill('3.4');
    await lengthInput.press('Enter');
    await expect(lengthInput).toHaveValue('3.4');

    await page.getByRole('button', { name: 'Materiales', exact: true }).click();
    await page.getByTestId('finish-preset-cubierta-nogal').click();
    await expect(page.getByTestId('material-card-cubierta')).toContainText('RGB(82, 54, 38)');

    await page.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    await page.getByTestId('origin-mode-center').click();
    await page.locator('#bim-manufacturer').fill('Estudio Patito');
    await page.locator('#bim-model-code').fill('MR-340-PRO');

    // 2) Copy shareable link from TopBar and verify compressed #s=... hash
    const copyLinkBtn = page.getByTestId('topbar-share-link-btn');
    await expect(copyLinkBtn).toBeVisible();
    await copyLinkBtn.click();
    await expect(copyLinkBtn).toHaveAttribute('data-copy-state', 'copied');
    await expect(page.getByTestId('workspace-status-banner')).toContainText(
      'Enlace compartible copiado al portapapeles.'
    );

    const sharedUrl = await page.evaluate(() => navigator.clipboard.readText());
    expect(sharedUrl).toContain('#s=');
    const hashToken = sharedUrl.split('#s=')[1];
    expect(hashToken).toMatch(/^[A-Za-z0-9_-]+$/);

    // 3) Open shared URL in a brand-new clean page (cleared localStorage) and verify exact restoration + reload
    const freshPage = await context.newPage();
    const freshErrors = trackRuntimeErrors(freshPage);
    await freshPage.addInitScript(() => {
      window.localStorage.clear();
    });
    await freshPage.goto(sharedUrl);
    await expect(freshPage.locator('canvas').first()).toBeVisible();
    await expect(freshPage.getByTestId('workspace-status-banner')).toContainText(
      'Configuración cargada desde enlace compartido.'
    );
    await expect(freshPage.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'mesa_reuniones'
    );
    await expect(freshPage.locator('#param-largo_total')).toHaveValue('3.4');

    await freshPage.getByRole('button', { name: 'Materiales', exact: true }).click();
    await expect(freshPage.getByTestId('material-card-cubierta')).toContainText('RGB(82, 54, 38)');

    await freshPage.getByRole('button', { name: 'Revit / LOD', exact: true }).click();
    await expect(freshPage.getByTestId('origin-mode-center')).toHaveAttribute('aria-pressed', 'true');
    await expect(freshPage.locator('#bim-manufacturer')).toHaveValue('Estudio Patito');
    await expect(freshPage.locator('#bim-model-code')).toHaveValue('MR-340-PRO');

    // Reload from shared URL and confirm deterministic re-hydration
    await freshPage.reload();
    await expect(freshPage.locator('canvas').first()).toBeVisible();
    await expect(freshPage.getByTestId('workspace-status-banner')).toContainText(
      'Configuración cargada desde enlace compartido.'
    );
    await expect(freshPage.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'mesa_reuniones'
    );
    await expect(freshPage.locator('#param-largo_total')).toHaveValue('3.4');

    // 4) Navigate to corrupted #s=... hash and confirm graceful rejection without crashing
    const baseUrl = new URL(sharedUrl);
    baseUrl.hash = '#s=not_valid_corrupted_payload!!!';
    await freshPage.goto(baseUrl.toString());
    await expect(freshPage.locator('canvas').first()).toBeVisible();
    await expect(freshPage.locator('[role="alert"]')).toHaveCount(0);
    const corruptBanner = freshPage.getByTestId('workspace-status-banner');
    await expect(corruptBanner).toHaveAttribute('data-banner-kind', 'error');
    await expect(corruptBanner).toContainText('inválido o está corrupto');

    expect(freshErrors.pageErrors).toEqual([]);
    expect(freshErrors.consoleErrors).toEqual([]);
    await freshPage.close();

    // 5) Configure Title Block and export Multi-Page Technical Dossier PDF (lazy-loaded) in ES and EN
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('pdf-dossier-card')).toBeVisible();

    await dialog.getByTestId('pdf-titleblock-toggle').click();
    await expect(dialog.getByTestId('pdf-titleblock-panel')).toBeVisible();
    await dialog.locator('#pdf-studio-name').fill('Estudio Patito BIM');
    await dialog.locator('#pdf-project-name').fill('Sala de Juntas Piso 4');
    await dialog.locator('#pdf-furniture-code').fill('MR-340-P4');
    await dialog.locator('#pdf-notes').fill('Incluir pasa-cables metálicos y acabado nogal mate.');

    const pdfDownloadPromise = page.waitForEvent('download');
    await dialog.getByTestId('export-pdf-dossier-btn').click();
    const pdfDownload = await pdfDownloadPromise;
    expect(pdfDownload.suggestedFilename()).toBe('mesa_reuniones_ficha_tecnica.pdf');

    const pdfPath = await pdfDownload.path();
    expect(pdfPath).toBeTruthy();
    const pdfBytes = await fs.readFile(pdfPath!);
    expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBytes.subarray(pdfBytes.length - 32).toString('latin1')).toContain('%%EOF');
    expect(pdfBytes.byteLength).toBeGreaterThan(8000);
    await expect(dialog.getByTestId('pdf-dossier-status')).toContainText('páginas');

    // Switch to English and verify bilingual PDF dossier export
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await switchLanguage(page, 'en');
    await expect(page.getByTestId('topbar-share-link-btn')).toContainText('Copy link');

    await page.getByRole('button', { name: 'Export .py' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('pdf-dossier-card')).toContainText(
      'Multi-Page Technical Dossier (PDF)'
    );
    const pdfEnDownloadPromise = page.waitForEvent('download');
    await dialog.getByTestId('export-pdf-dossier-btn').click();
    const pdfEnDownload = await pdfEnDownloadPromise;
    expect(pdfEnDownload.suggestedFilename()).toBe('mesa_reuniones_technical_dossier.pdf');
    const pdfEnPath = await pdfEnDownload.path();
    const pdfEnBytes = await fs.readFile(pdfEnPath!);
    expect(pdfEnBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(dialog.getByTestId('pdf-dossier-status')).toContainText('pages');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('11. Part 7 Visual Catalog with vector thumbnails, CAD <-> Presentation PBR mode, and lazy-loaded .USDZ / OpenBIM .IFC4 downloads', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Verify KubicBIM brand, floating viewport camera bar, visual presets, and compact (i) dimensions tooltip
    await expect(page.getByTestId('brand-wordmark')).toContainText('KubicBIM');
    await expect(page.getByTestId('viewport-camera-bar')).toBeVisible();
    await expect(page.locator('[data-testid^="preset-schematic-"]').first()).toBeVisible();
    await expect(page.getByTestId('dimensions-help-tooltip')).toHaveCount(0);
    await page.getByTestId('dimensions-help-btn').click();
    await expect(page.getByTestId('dimensions-help-tooltip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dimensions-help-tooltip')).toHaveCount(0);

    // 2) Open Visual Catalog, inspect vector thumbnails, filter by environment and live search
    await expect(page.locator('#template-select')).toHaveCount(0);
    await page.getByTestId('template-catalog-trigger').click();
    const catalog = page.getByTestId('template-catalog-modal');
    await expect(catalog).toBeVisible();

    // Verify all 13 templates render vector SVG thumbnails with polygons
    await expect(catalog.locator('[data-testid^="catalog-card-"]')).toHaveCount(13);
    const lavThumbPolys = await catalog
      .getByTestId('catalog-thumb-lavamanos')
      .locator('polygon')
      .count();
    expect(lavThumbPolys).toBeGreaterThan(2);

    // Filter by Cocina -> 2 templates (cocina_modular, isla_cocina)
    await catalog.getByTestId('catalog-env-cocina').click();
    await expect(catalog.getByTestId('catalog-env-cocina')).toHaveAttribute('aria-pressed', 'true');
    await expect(catalog.locator('[data-testid^="catalog-card-"]')).toHaveCount(2);

    // Live search within Cocina for "isla" -> 1 template, select in 1 click
    await catalog.getByTestId('catalog-search-input').fill('isla');
    await expect(catalog.locator('[data-testid^="catalog-card-"]')).toHaveCount(1);
    await catalog.getByTestId('catalog-card-isla_cocina').click();
    await expect(catalog).not.toBeVisible();
    await expect(page.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'isla_cocina'
    );

    // 2) Toggle 3D Viewport render mode CAD -> Presentation (PBR procedural + ContactShadows) -> CAD
    const viewport = page.getByTestId('viewport-container');
    await expect(viewport).toHaveAttribute('data-render-mode', 'cad');
    await expect(page.getByTestId('render-mode-cad')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('render-mode-presentation').click();
    await expect(viewport).toHaveAttribute('data-render-mode', 'presentation');
    await expect(page.getByTestId('render-mode-presentation')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('canvas').first()).toBeVisible();
    // Allow a frame for procedural textures & ContactShadows to bake cleanly
    await page.waitForTimeout(250);

    await page.getByTestId('render-mode-cad').click();
    await expect(viewport).toHaveAttribute('data-render-mode', 'cad');

    // 3) Export lazy-loaded .USDZ and OpenBIM .IFC (IfcFurniture) for isla_cocina
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();

    const usdzDownloadPromise = page.waitForEvent('download');
    await dialog.getByTestId('export-usdz-btn').click();
    const usdzDownload = await usdzDownloadPromise;
    expect(usdzDownload.suggestedFilename()).toBe('isla_cocina_mueblegen.usdz');
    const usdzPath = await usdzDownload.path();
    expect(usdzPath).toBeTruthy();
    const usdzBytes = new Uint8Array(await fs.readFile(usdzPath!));
    expect(usdzBytes.byteLength).toBeGreaterThan(256);
    expect(usdzBytes[0]).toBe(0x50);
    expect(usdzBytes[1]).toBe(0x4b);
    const usdzEntries = unzipSync(usdzBytes);
    expect(usdzEntries['model.usda']).toBeDefined();
    const usdaText = strFromU8(usdzEntries['model.usda']);
    expect(usdaText).toContain('#usda 1.0');
    expect(usdaText).toContain('metersPerUnit = 1');
    expect(usdaText).toContain('preliminary:anchoring:type = "plane"');

    const ifcFurniture = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-ifc-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(ifcFurniture.filename).toBe('isla_cocina_mueblegen.ifc');
    expect(ifcFurniture.content.startsWith('ISO-10303-21;\nHEADER;\n')).toBe(true);
    expect(ifcFurniture.content).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifcFurniture.content).toContain('IFCFURNITURE(');
    expect(ifcFurniture.content).toContain('IFCEXTRUDEDAREASOLID(');
    expect(ifcFurniture.content).toContain("'Pset_FurnitureTypeCommon'");
    expect(ifcFurniture.content).toContain("'Pset_MuebleGen_Dimensions'");
    expect(ifcFurniture.content).toContain("'Pset_MuebleGen_Identity'");
    expect(ifcFurniture.content.trimEnd().endsWith('ENDSEC;\nEND-ISO-10303-21;')).toBe(true);

    // 4) Switch to Baño -> lavamanos via Visual Catalog (testing EN bilingual labels too) and verify IfcSanitaryTerminal
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await switchLanguage(page, 'en');
    await expect(page.getByTestId('render-mode-presentation')).toContainText('Presentation');

    await page.getByTestId('template-catalog-trigger').click();
    await expect(catalog).toBeVisible();
    await catalog.getByTestId('catalog-clear-search-btn').click();
    await catalog.getByTestId('catalog-env-bano').click();
    await expect(catalog.getByTestId('catalog-env-bano')).toContainText('Bathroom');
    await catalog.getByTestId('catalog-card-lavamanos').click();
    await expect(catalog).not.toBeVisible();

    await page.getByRole('button', { name: 'Export .py' }).click();
    await expect(dialog).toBeVisible();
    const ifcSanitary = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-ifc-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(ifcSanitary.filename).toBe('lavamanos_mueblegen.ifc');
    expect(ifcSanitary.content).toContain('IFCSANITARYTERMINAL(');
    expect(ifcSanitary.content).toContain("'Pset_SanitaryTerminalTypeCommon'");
    expect(ifcSanitary.content).toContain("'Pset_MuebleGen_MEP'");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('12. Part 8B 3D Engine: renders sweep/revolve/blend/rotation templates cleanly and exports 3D .py/.svg/.dxf/.ifc', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Inspect upgraded templates across CAD & Presentation modes and camera views
    const upgradedTemplates = [
      { id: 'lavamanos', expectedKind: 'sweep', revitApi: 'NewSweep' },
      { id: 'cocina_modular', expectedKind: 'sweep', revitApi: 'NewSweep' },
      { id: 'mesa_reuniones', expectedKind: 'blend', revitApi: 'NewBlend' },
      { id: 'booth_restaurante', expectedKind: 'revolve', revitApi: 'RotateElement' },
    ] as const;

    const camBar = page.getByTestId('viewport-camera-bar');
    for (const tpl of upgradedTemplates) {
      await selectTemplateFromCatalog(page, tpl.id);
      await camBar.getByRole('button', { name: 'Planta', exact: true }).click();
      await camBar.getByRole('button', { name: 'Frente', exact: true }).click();
      await camBar.getByRole('button', { name: 'Iso', exact: true }).click();
      await page.getByTestId('render-mode-presentation').click();
      await page.waitForTimeout(120);
      await page.getByTestId('render-mode-cad').click();
    }

    // 2) On booth_restaurante (tilted backrest + revolved table pedestal), verify .py, .svg, .dxf, and .ifc exports
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();

    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(pyDownload.content).toContain('NewRevolution');
    expect(pyDownload.content).toContain('RotateElement');

    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64 = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]).join('');
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as {
      primitives: Array<{ id: string; kind: string; rotation?: number[] }>;
    };
    expect(payload.primitives.some((p) => p.kind === 'revolve')).toBe(true);
    expect(payload.primitives.some((p) => p.id.endsWith('_respaldo') && Array.isArray(p.rotation))).toBe(true);

    const svgDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.SVG/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(svgDownload.content).toContain('<path ');
    expect(svgDownload.content).not.toContain('NaN');

    const dxfDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.DXF/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(dxfDownload.content).toContain('3DFACE');
    expect(dxfDownload.content).not.toContain('NaN');

    const ifcDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-ifc-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(ifcDownload.content).toContain('IFCREVOLVEDAREASOLID(');
    expect(ifcDownload.content).not.toContain('NaN');

    // 3) Switch to mesa_reuniones and confirm IFC4 Tessellation (IFCTRIANGULATEDFACESET) for A-frame blend legs
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await selectTemplateFromCatalog(page, 'mesa_reuniones');
    await page.getByRole('button', { name: 'Exportar .py' }).click();
    await expect(dialog).toBeVisible();
    const ifcMesaDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByTestId('export-ifc-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(ifcMesaDownload.content).toContain('IFCTRIANGULATEDFACESET(');
    expect(ifcMesaDownload.content).toContain("'Tessellation'");
    expect(ifcMesaDownload.content).not.toContain('NaN');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('13. Part 9B Visual Custom Template Builder: duplicate example, live formula & B-Rep error isolation + fix, persistence, catalog thumbnail, and .py/.svg export', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Open Visual Custom Template Builder from TopBar
    await page.getByTestId('topbar-custom-builder-btn').click();
    const builder = page.getByTestId('custom-builder-panel');
    await expect(builder).toBeVisible();

    // 2) Duplicate example credenza from CUSTOM_EXAMPLE_SPECS
    await builder.getByTestId('builder-dup-example-custom_credenza_alistonada').click();
    await expect(builder.getByTestId('builder-validation-status')).toHaveAttribute(
      'data-valid',
      'true'
    );

    // 3) Trigger live ExpressionError on costado_izq.x2 -> verify error message & disabled save without crashing WebGL
    const x2Input = builder.getByTestId('part-field-x2');
    await expect(x2Input).toBeVisible();
    await x2Input.fill('variable_inexistente * 2');
    await expect(builder.getByTestId('part-field-x2-error')).toContainText('UNKNOWN_IDENTIFIER');
    await expect(builder.getByTestId('builder-validation-status')).toHaveAttribute(
      'data-valid',
      'false'
    );
    await expect(builder.getByTestId('builder-save-btn')).toBeDisabled();
    await expect(page.locator('canvas').first()).toBeVisible();

    // 4) Trigger single-part B-Rep geometry error (x2 = 0 -> zero width on costado_izq)
    //    Verify red B-Rep highlight indicator in viewport while keeping rest of furniture rendered
    await x2Input.fill('0');
    await expect(builder.getByTestId('builder-brep-error-count')).toContainText('B-Rep: 1');
    await expect(page.getByTestId('viewport-container')).toHaveAttribute(
      'data-brep-error-count',
      '1'
    );
    await expect(page.getByTestId('viewport-brep-error-badge')).toBeVisible();
    await expect(builder.getByTestId('builder-part-row-0')).toHaveAttribute(
      'data-has-error',
      'true'
    );

    // 5) Fix via autocomplete suggestion (`espesor_tablero`) -> error clears live
    await x2Input.click();
    await x2Input.fill('espesor_t');
    const suggestion = builder.getByTestId('part-field-x2-suggestion-espesor_tablero');
    await expect(suggestion).toBeVisible();
    await suggestion.dispatchEvent('mousedown');
    await expect(x2Input).toHaveValue('espesor_tablero');
    await expect(builder.getByTestId('builder-validation-status')).toHaveAttribute(
      'data-valid',
      'true'
    );
    await expect(page.getByTestId('viewport-container')).toHaveAttribute(
      'data-brep-error-count',
      '0'
    );

    // 6) Customize bilingual label in General tab, Save & Close
    await builder.getByTestId('builder-tab-meta').click();
    await builder.getByTestId('builder-meta-label-es').fill('Credenza Estudio 9B');
    await builder.getByTestId('builder-meta-label-en').fill('Studio 9B Credenza');
    await builder.getByTestId('builder-save-btn').click();
    await expect(page.getByTestId('workspace-status-banner')).toContainText('Credenza Estudio 9B');
    await builder.getByTestId('builder-close-btn').click();

    // 7) Reload page and confirm custom template persisted in localStorage & Visual Catalog with SVG thumbnail
    await page.waitForTimeout(350);
    await page.reload();
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'custom_credenza_alistonada_copia'
    );

    await page.getByTestId('template-catalog-trigger').click();
    const catalog = page.getByTestId('template-catalog-modal');
    await expect(catalog).toBeVisible();
    await catalog.getByTestId('catalog-env-custom').click();
    const customCard = catalog.getByTestId('catalog-card-custom_credenza_alistonada_copia');
    await expect(customCard).toBeVisible();
    await expect(customCard).toContainText('Credenza Estudio 9B');
    await expect(
      catalog.getByTestId('catalog-thumb-custom_credenza_alistonada_copia')
    ).toBeVisible();
    await customCard.click();

    // 8) Export .py and .svg for the user custom template and inspect payloads
    await page.getByTestId('topbar-export-btn').click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();

    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(pyDownload.filename).toBe('custom_credenza_alistonada_copia_revit2027.py');
    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64 = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]).join('');
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as {
      templateId: string;
      primitives: Array<{ id: string }>;
    };
    expect(payload.templateId).toBe('custom_credenza_alistonada_copia');
    expect(payload.primitives.length).toBeGreaterThan(20);
    expect(payload.primitives.some((p) => p.id === 'repisa_1')).toBe(true);

    const svgDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: /\.SVG/i }).click(),
      ]).then(([dl]) => dl)
    );
    expect(svgDownload.filename).toMatch(/\.svg$/);
    expect(svgDownload.content).toContain('<svg');
    expect(svgDownload.content).not.toContain('NaN');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('14. Part 9B Studio .json Custom Template export/import round-trip, blank creation, and cross-browser shareable URL', async ({
    page,
    context,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Open Builder, start a fresh blank template, add a cylinder part & save
    await page.getByTestId('topbar-custom-builder-btn').click();
    const builder = page.getByTestId('custom-builder-panel');
    await builder.getByTestId('builder-new-blank-btn').click();
    await builder.getByTestId('builder-new-part-kind').selectOption('cylinder');
    await builder.getByTestId('builder-add-part-btn').click();

    await builder.getByTestId('builder-tab-meta').click();
    await builder.getByTestId('builder-meta-id').fill('custom_banco_estudio');
    await builder.getByTestId('builder-meta-label-es').fill('Banco de Estudio Custom');
    await builder.getByTestId('builder-meta-label-en').fill('Custom Studio Bench');
    await builder.getByTestId('builder-save-btn').click();
    await expect(page.getByTestId('workspace-status-banner')).toContainText(
      'Banco de Estudio Custom'
    );

    // 2) Export CustomTemplateSpecV1 .json file for studio sharing
    const jsonDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        builder.getByTestId('builder-export-json-btn').click(),
      ]).then(([dl]) => dl)
    );
    expect(jsonDownload.filename).toBe('custom_banco_estudio.custom-template.json');
    const exportedSpec = JSON.parse(jsonDownload.content) as {
      schemaVersion: number;
      id: string;
      parts: unknown[];
    };
    expect(exportedSpec.schemaVersion).toBe(1);
    expect(exportedSpec.id).toBe('custom_banco_estudio');
    expect(exportedSpec.parts.length).toBe(4);

    // 3) Delete the saved template, then re-import it from the exported .json file
    await builder.getByTestId('builder-delete-btn').click();
    await expect(page.getByTestId('workspace-status-banner')).toContainText('eliminada');

    await builder.getByTestId('builder-import-json-input').setInputFiles(jsonDownload.path);
    await expect(page.getByTestId('workspace-status-banner')).toContainText(
      'Banco de Estudio Custom'
    );
    await expect(page.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'custom_banco_estudio'
    );

    // 4) Copy shareable URL and hydrate into a clean browser tab with empty localStorage
    await builder.getByTestId('builder-close-btn').click();
    await page.getByTestId('topbar-share-link-btn').click();
    const copiedUrl = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedUrl).toContain('#s=');

    const freshPage = await context.newPage();
    const freshErrors = trackRuntimeErrors(freshPage);
    await freshPage.addInitScript(() => {
      window.localStorage.clear();
    });
    await freshPage.goto(copiedUrl);
    await expect(freshPage.locator('canvas').first()).toBeVisible();
    await expect(freshPage.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'custom_banco_estudio'
    );
    await freshPage.close();

    expect(freshErrors.pageErrors).toEqual([]);
    expect(freshErrors.consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
