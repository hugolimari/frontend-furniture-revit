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

async function switchUnitMode(page: Page, unit: 'm' | 'mm') {
  const menu = page.getByTestId('topbar-settings-menu');
  if (!(await menu.isVisible())) {
    await page.getByTestId('topbar-settings-btn').click();
    await expect(menu).toBeVisible();
  }
  await menu.getByTestId(`settings-unit-${unit}`).click();
  await page.getByTestId('topbar-settings-btn').click();
}

test.describe('Architect Builder Plan — Part 6 E2E (No-Code Catalog ↔ Builder ↔ Cutting ↔ Revit ↔ Room)', () => {
  test('1. designs a modular furniture piece in mm with 0 formulas, tests live slider + Ctrl+Z/Ctrl+Y + 3D HUD actions, verifies Cutting & Costs + Revit .py payload + Catalog quick actions', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // 1) Switch units to mm
    await switchUnitMode(page, 'mm');
    await expect(page.getByTestId('bounds-dim-x')).toContainText('mm');

    // 2) Open Visual Catalog and click featured "+ Crear mueble a medida" card
    await page.getByTestId('template-catalog-trigger').click();
    const catalogModal = page.getByTestId('template-catalog-modal');
    await expect(catalogModal).toBeVisible();
    const createCard = catalogModal.getByTestId('catalog-create-custom-card');
    await expect(createCard).toBeVisible();
    await expect(createCard).toContainText('+ Crear mueble a medida');
    await createCard.click();
    await expect(catalogModal).not.toBeVisible();

    // 3) Verify Modular Bay Builder opens by default
    const builderPanel = page.getByTestId('custom-builder-panel');
    await expect(builderPanel).toBeVisible();
    await expect(builderPanel.getByTestId('builder-mode-toggle')).toHaveAttribute(
      'data-mode',
      'modular'
    );
    await expect(builderPanel.getByTestId('modular-bay-builder')).toBeVisible();

    // Pick wall_cabinet archetype and configure dimensions in mm (1400 mm wide)
    await builderPanel.getByTestId('modular-archetype-wall_cabinet').click();
    const widthInput = builderPanel.locator('#modular-dim-width');
    await expect(widthInput).toHaveValue('800');
    await widthInput.fill('1400');
    await widthInput.press('Enter');
    await expect(widthInput).toHaveValue('1400');

    // Give the custom furniture a human name (no ID/EN inputs required)
    const nameInput = builderPanel.getByTestId('modular-name-input');
    await nameInput.fill('Mueble Cocina Arquitecto');

    // 4) Split bay into 2 columns -> left: 4 drawers, right: 2 doors + 2 shelves
    await builderPanel.getByTestId('modular-split-2cols').click();
    const bayNodes = builderPanel.locator('[data-testid^="modular-bay-node-"]');
    await expect(bayNodes).toHaveCount(2);

    await builderPanel.getByTestId('modular-front-drawers').click();
    await builderPanel.getByTestId('modular-drawer-count-4').click();

    await bayNodes.nth(1).click();
    await builderPanel.getByTestId('modular-front-door2').click();
    await builderPanel.getByTestId('modular-shelves-inc').click();
    await builderPanel.getByTestId('modular-shelves-inc').click();
    await expect(builderPanel.getByTestId('modular-shelves-count')).toHaveText('2');

    // 5) Test 3D HUD contextual quick actions (Change Finish + Go to Settings)
    const hudCard = page.getByTestId('selected-piece-hud');
    await expect(hudCard).toBeVisible();
    await expect(hudCard.getByTestId('hud-builder-quick-actions')).toBeVisible();
    await hudCard.getByTestId('hud-action-change-finish').click();
    await expect(hudCard.getByTestId('hud-finish-picker')).toBeVisible();
    await hudCard.getByTestId('hud-finish-chip-nogal').click();
    await expect(hudCard.getByTestId('hud-finish-picker')).toHaveCount(0);
    await hudCard.getByTestId('hud-action-focus-config').click();

    // 6) Test live "Probar mueble (Vista previa)" width slider in mm without saving
    await builderPanel.getByTestId('builder-test-accordion-summary').click();
    const testWidthInput = builderPanel.locator('#builder-test-param-ancho');
    await expect(testWidthInput).toBeVisible();
    await testWidthInput.fill('1550');
    await testWidthInput.press('Enter');
    await expect(page.getByTestId('bounds-dim-x')).toContainText('1550 mm');
    await builderPanel.getByTestId('builder-test-reset-btn').click();
    await expect(page.getByTestId('bounds-dim-x')).toContainText('1400 mm');

    // 7) Test dedicated Ctrl+Z / Ctrl+Y inside the builder
    // Increment shelves from 2 -> 3, blur focus, then Undo (3 -> 2) and Redo (2 -> 3)
    await builderPanel.getByTestId('modular-shelves-inc').click();
    await expect(builderPanel.getByTestId('modular-shelves-count')).toHaveText('3');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+z');
    await expect(builderPanel.getByTestId('modular-shelves-count')).toHaveText('2');
    await page.keyboard.press('Control+y');
    await expect(builderPanel.getByTestId('modular-shelves-count')).toHaveText('3');
    // Leave at 2 shelves cleanly
    await page.keyboard.press('Control+z');
    await expect(builderPanel.getByTestId('modular-shelves-count')).toHaveText('2');

    // 8) Save custom furniture & close builder
    await expect(builderPanel.getByTestId('builder-validation-status')).toHaveAttribute(
      'data-valid',
      'true'
    );
    await builderPanel.getByTestId('builder-save-btn').click();
    await expect(page.getByTestId('workspace-status-banner')).toBeVisible();
    await builderPanel.getByTestId('builder-close-btn').click();
    await expect(builderPanel).toHaveCount(0);

    // Active template is now our saved custom furniture
    await expect(page.getByTestId('template-catalog-trigger')).toHaveAttribute(
      'data-active-template',
      'mueble_cocina_arquitecto'
    );

    // 9) Verify Cutting & Costs computes sheets, edge banding & hardware accurately
    await page.getByTestId('topbar-cutting-btn').click();
    const cuttingModal = page.getByTestId('cutting-cost-modal');
    await expect(cuttingModal).toBeVisible();
    await expect(cuttingModal.getByTestId('kpi-total-sheets')).not.toHaveText('0');
    await expect(cuttingModal.getByTestId('cutting-svg-viewer')).toBeVisible();
    await cuttingModal.getByTestId('cutting-tab-materials').click();
    await expect(cuttingModal.getByTestId('edge-045-gross')).toContainText('m');
    await expect(cuttingModal.getByTestId('edge-20-gross')).toContainText('m');
    await expect(cuttingModal.getByTestId('hw-row-hinges')).toBeVisible();
    await expect(cuttingModal.getByTestId('hw-row-drawer_slides')).toBeVisible();
    await expect(cuttingModal.getByTestId('hw-row-pulls')).toBeVisible();
    await cuttingModal.getByRole('button', { name: 'Cerrar' }).click();
    await expect(cuttingModal).not.toBeVisible();

    // 10) Verify Revit .py export compiles a valid PAYLOAD_B64 with symbolicLines and Mat_* params
    await page.getByTestId('topbar-export-btn').click();
    const exportDialog = page.locator('dialog[open]');
    await expect(exportDialog).toBeVisible();
    const pyDownload = await readDownloadText(
      Promise.all([
        page.waitForEvent('download'),
        exportDialog.getByRole('button', { name: 'Descargar .py' }).click(),
      ]).then(([dl]) => dl)
    );
    expect(pyDownload.filename).toBe('mueble_cocina_arquitecto_revit2027.py');
    const payloadMatch = pyDownload.content.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(payloadMatch).not.toBeNull();
    const b64Chunks = Array.from(payloadMatch![1].matchAll(/"([^"]+)"/g), (m) => m[1]);
    const payload = JSON.parse(Buffer.from(b64Chunks.join(''), 'base64').toString('utf-8')) as {
      templateId: string;
      primitives: unknown[];
      symbolicLines: unknown[];
      materials: Array<{ paramName: string }>;
    };
    expect(payload.templateId).toBe('mueble_cocina_arquitecto');
    expect(payload.primitives.length).toBeGreaterThan(8);
    expect(Array.isArray(payload.symbolicLines)).toBe(true);
    expect(payload.symbolicLines.length).toBeGreaterThan(0);
    expect(payload.materials.length).toBeGreaterThan(0);
    expect(payload.materials.every((m) => m.paramName.startsWith('Mat_'))).toBe(true);
    await exportDialog.getByRole('button', { name: 'Cerrar' }).click();

    // 11) Verify Catalog custom card quick actions: Editar diseño, Duplicar & Eliminar
    await page.getByTestId('template-catalog-trigger').click();
    await expect(catalogModal).toBeVisible();
    await catalogModal.getByTestId('catalog-env-custom').click();
    await expect(catalogModal.getByTestId('catalog-edit-custom-mueble_cocina_arquitecto')).toBeVisible();
    await catalogModal.getByTestId('catalog-duplicate-custom-mueble_cocina_arquitecto').click();
    await expect(catalogModal.locator('[data-testid^="catalog-card-"]')).toHaveCount(2);
    // Delete the duplicated copy cleanly
    const dupDeleteBtn = catalogModal
      .locator('[data-testid^="catalog-delete-custom-"]')
      .last();
    await dupDeleteBtn.click();
    await expect(catalogModal.locator('[data-testid^="catalog-card-"]')).toHaveCount(1);
    await catalogModal.getByRole('button', { name: /Cerrar catálogo/i }).click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. creates a custom furniture directly from Room Composer ("Añadir mueble" -> "+ Crear mueble a medida") and places it collision-free on save', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch to mm & Room Composer ("Ambiente") mode
    await switchUnitMode(page, 'mm');
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();
    const initialCount = await page.locator('[data-testid^="room-instance-item-"]').count();

    // Open Room "Añadir mueble" catalog and click "+ Crear mueble a medida"
    await page.getByTestId('room-add-furniture-btn').click();
    const catalogModal = page.getByTestId('template-catalog-modal');
    await expect(catalogModal).toBeVisible();
    const createCard = catalogModal.getByTestId('catalog-create-custom-card');
    await expect(createCard).toHaveAttribute('data-room-picker', 'true');
    await createCard.click();
    await expect(catalogModal).not.toBeVisible();

    // Builder opens with "Guardar y colocar en sala" CTA
    const builderPanel = page.getByTestId('custom-builder-panel');
    await expect(builderPanel).toBeVisible();
    await expect(builderPanel.getByTestId('builder-room-return-strip')).toBeVisible();
    const saveBtn = builderPanel.getByTestId('builder-save-btn');
    await expect(saveBtn).toHaveAttribute('data-return-to-room', 'true');
    await expect(saveBtn).toContainText('Guardar y colocar en sala');

    // Configure a compact custom credenza in mm and save directly into the room
    await builderPanel.getByTestId('modular-archetype-credenza').click();
    const widthInput = builderPanel.locator('#modular-dim-width');
    await widthInput.fill('900');
    await widthInput.press('Enter');
    await builderPanel.getByTestId('modular-name-input').fill('Credenza Sala Medida');

    await saveBtn.click();

    // Automatically returns to Room Composer with the new furniture placed collision-free!
    await expect(builderPanel).toHaveCount(0);
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();
    await expect(page.getByTestId('mode-room-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid^="room-instance-item-"]')).toHaveCount(
      initialCount + 1
    );
    await expect(page.getByTestId('room-hud-status')).toHaveAttribute('data-collisions', '0');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
