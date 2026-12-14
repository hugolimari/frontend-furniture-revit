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

test.describe('Part 11 — Offline v1.0 Polish (Auto-Layout, New Room Presets & Undo/Redo)', () => {
  test('1. loads new room presets (bath, bedroom, reception), resolves collisions via Auto-Layout, and supports 1-click Undo + Ctrl+Z/Ctrl+Y', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch to Room mode
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();
    await expect(page.getByTestId('room-composer-panel')).toBeVisible();

    const hudStatus = page.getByTestId('room-hud-status');

    // Verify all 3 new starter presets load cleanly with 0 collisions and 0 circulation alerts
    await page.getByTestId('room-tab-envelope').click();
    for (const presetId of ['bath', 'bedroom', 'reception'] as const) {
      await page.getByTestId(`room-preset-${presetId}`).click();
      await expect(hudStatus).toHaveAttribute('data-valid', 'true');
      await expect(hudStatus).toHaveAttribute('data-collisions', '0');
      await expect(hudStatus).toHaveAttribute('data-circulations', '0');
    }

    // Switch back to Office preset and induce a deliberate collision into the South door swing
    await page.getByTestId('room-preset-office').click();
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');

    await page.getByTestId('room-tab-furniture').click();
    const posX = page.locator('#room-pos-x');
    const posY = page.locator('#room-pos-y');
    await posX.fill('0.7');
    await posX.press('Enter');
    await posY.fill('0.35');
    await posY.press('Enter');
    await posY.blur();

    await expect(hudStatus).toHaveAttribute('data-valid', 'false');
    await expect
      .poll(async () => Number(await hudStatus.getAttribute('data-collisions')))
      .toBeGreaterThan(0);

    // Click deterministic offline Auto-Layout button -> resolves collisions & clearances
    await page.getByTestId('room-auto-layout-btn').click();
    await expect(page.getByTestId('room-auto-layout-feedback')).toBeVisible();
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');
    await expect(hudStatus).toHaveAttribute('data-collisions', '0');
    await expect(hudStatus).toHaveAttribute('data-circulations', '0');

    // Undo Auto-Layout in 1 click -> reverts to colliding state
    await page.getByTestId('room-auto-layout-undo-btn').click();
    await expect(hudStatus).toHaveAttribute('data-valid', 'false');

    // Redo via Ctrl+Y -> restores clean Auto-Layout state
    await page.keyboard.press('Control+y');
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');

    // Undo via Ctrl+Z -> back to colliding, then TopBar Redo button -> clean again
    await page.keyboard.press('Control+z');
    await expect(hudStatus).toHaveAttribute('data-valid', 'false');

    await page.getByTestId('topbar-redo-btn').click();
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. supports Undo/Redo in Furniture mode via TopBar & shortcuts without hijacking focused inputs', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    const catalogTrigger = page.getByTestId('template-catalog-trigger');
    const undoBtn = page.getByTestId('topbar-undo-btn');
    const redoBtn = page.getByTestId('topbar-redo-btn');

    const initialTemplate = await catalogTrigger.getAttribute('data-active-template');
    expect(initialTemplate).toBeTruthy();
    await expect(undoBtn).toBeDisabled();
    await expect(redoBtn).toBeDisabled();

    // Switch template via Visual Catalog modal
    const targetTemplate = initialTemplate === 'mesa_reuniones' ? 'estanteria' : 'mesa_reuniones';
    await catalogTrigger.click();
    const modal = page.getByTestId('template-catalog-modal');
    await expect(modal).toBeVisible();
    await modal.getByTestId(`catalog-card-${targetTemplate}`).click();
    await expect(modal).not.toBeVisible();

    await expect(catalogTrigger).toHaveAttribute('data-active-template', targetTemplate);
    await expect(undoBtn).toBeEnabled();

    // Focus a numeric parameter input -> Ctrl+Z must NOT undo the template switch
    const firstParamInput = page.locator('aside input[type="number"], aside input[type="text"]').first();
    await firstParamInput.focus();
    await page.keyboard.press('Control+z');
    await expect(catalogTrigger).toHaveAttribute('data-active-template', targetTemplate);

    // Blur input -> Ctrl+Z undoes template switch cleanly
    await firstParamInput.blur();
    await page.keyboard.press('Control+z');
    await expect(catalogTrigger).toHaveAttribute('data-active-template', initialTemplate!);
    await expect(redoBtn).toBeEnabled();

    // Ctrl+Shift+Z redoes template switch cleanly
    await page.keyboard.press('Control+Shift+Z');
    await expect(catalogTrigger).toHaveAttribute('data-active-template', targetTemplate);

    // TopBar Undo button works as well
    await undoBtn.click();
    await expect(catalogTrigger).toHaveAttribute('data-active-template', initialTemplate!);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
