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

test.describe('Part 10A — Multi-Furniture Room Composer E2E', () => {
  test('1. creates a multi-furniture room, triggers & resolves live collision, and persists across reload', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch from Furniture mode to Room ("Ambiente") mode
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('mode-room-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();
    await expect(page.getByTestId('room-composer-panel')).toBeVisible();

    // Starter room boots valid with 0 collisions and 0 circulation alerts
    const hudStatus = page.getByTestId('room-hud-status');
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');
    await expect(hudStatus).toHaveAttribute('data-collisions', '0');

    // Add a 3rd furniture piece from the Visual Template Catalog (mesa_reuniones)
    await page.getByTestId('room-add-furniture-btn').click();
    const modal = page.getByTestId('template-catalog-modal');
    await expect(modal).toBeVisible();
    await modal.getByTestId('catalog-card-mesa_reuniones').click();
    await expect(modal).not.toBeVisible();

    await expect(page.locator('[data-testid^="room-instance-item-"]')).toHaveCount(3);

    // Move the newly added piece into live collision with North shelf (x = 2.2, y = 3.6)
    const posX = page.locator('#room-pos-x');
    const posY = page.locator('#room-pos-y');
    await posX.fill('2.2');
    await posX.press('Enter');
    await posY.fill('3.6');
    await posY.press('Enter');

    // Live collision detected in HUD and Alerts tab
    await expect(hudStatus).toHaveAttribute('data-valid', 'false');
    await expect
      .poll(async () => Number(await hudStatus.getAttribute('data-collisions')))
      .toBeGreaterThan(0);

    await page.getByTestId('room-tab-alerts').click();
    await expect(page.getByTestId('room-collisions-list')).toBeVisible();

    // Resolve the collision: switch back to Furniture tab, shrink width & place cleanly in South-East clear area
    await page.getByTestId('room-tab-furniture').click();
    const lengthParam = page.locator('#room-inst-param-largo_total');
    await lengthParam.fill('1.4');
    await lengthParam.press('Enter');
    await page.getByTestId('room-rotate-right').click();
    await expect(page.locator('#room-rotation-deg')).toHaveValue('90');

    // Snap flush to West wall at y = 2.2 -> collision resolved, tight <0.90m circulation to North shelf detected
    await posY.fill('2.2');
    await posY.press('Enter');
    await page.getByTestId('room-snap-west').click();

    await expect(hudStatus).toHaveAttribute('data-collisions', '0');
    await expect(hudStatus).toHaveAttribute('data-circulations', '1');

    // Slide down to y = 1.80 -> opens >= 0.90m clear circulation everywhere!
    await posY.fill('1.8');
    await posY.press('Enter');
    await page.getByTestId('room-snap-west').click();

    await expect(hudStatus).toHaveAttribute('data-collisions', '0');
    await expect(hudStatus).toHaveAttribute('data-circulations', '0');
    await expect(hudStatus).toHaveAttribute('data-valid', 'true');

    // Wait for debounced localStorage save (250ms) and reload browser
    await page.waitForTimeout(400);
    await page.reload();

    // Confirm Room mode, 3 furniture pieces, rotation, and valid state persisted cleanly!
    await expect(page.getByTestId('mode-room-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();
    await expect(page.locator('[data-testid^="room-instance-item-"]')).toHaveCount(3);
    await expect(page.getByTestId('room-hud-status')).toHaveAttribute('data-valid', 'true');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. edits room envelope/openings, toggles wall cutaway & dimensions, and switches bilingual ES/EN cleanly', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('room-viewport-container')).toBeVisible();

    // Toggle wall display modes (Translucent -> Cutaway -> Solid) and dynamic dimensions
    await page.getByTestId('room-wall-mode-cutaway').click();
    await expect(page.getByTestId('room-viewport-container')).toHaveAttribute(
      'data-wall-mode',
      'cutaway'
    );
    await page.getByTestId('room-wall-mode-solid').click();
    await expect(page.getByTestId('room-viewport-container')).toHaveAttribute(
      'data-wall-mode',
      'solid'
    );

    const dimsToggle = page.getByTestId('room-toggle-dimensions');
    await expect(dimsToggle).toHaveAttribute('aria-pressed', 'true');
    await dimsToggle.click();
    await expect(dimsToggle).toHaveAttribute('aria-pressed', 'false');
    await dimsToggle.click();
    await expect(dimsToggle).toHaveAttribute('aria-pressed', 'true');

    // Switch to Room / Walls tab, resize room, and add a new door + window opening
    await page.getByTestId('room-tab-envelope').click();
    await page.locator('#room-name-input').fill('Estudio Arquitectura');
    await expect(page.getByTestId('topbar-room-name')).toContainText('Estudio Arquitectura');

    const beforeOpenings = await page.locator('[data-testid^="room-opening-card-"]').count();
    await page.getByTestId('room-add-door-btn').click();
    await page.getByTestId('room-add-window-btn').click();
    await expect(page.locator('[data-testid^="room-opening-card-"]')).toHaveCount(
      beforeOpenings + 2
    );

    // Switch UI language to EN via Settings menu and confirm Room Composer bilingual labels
    await page.getByTestId('topbar-settings-btn').click();
    await page.getByTestId('settings-lang-en').click();
    await page.getByTestId('topbar-settings-btn').click();

    await expect(page.getByTestId('mode-room-btn')).toContainText('Room');
    await expect(page.getByTestId('room-tab-furniture')).toContainText('Furniture');
    await expect(page.getByTestId('room-tab-envelope')).toContainText('Room / Walls');
    await expect(page.getByTestId('room-tab-alerts')).toContainText('Alerts');

    // Switch back to Furniture mode and confirm single-furniture viewport still works 100%
    await page.getByTestId('mode-furniture-btn').click();
    await expect(page.getByTestId('viewport-container')).toBeVisible();
    await expect(page.getByTestId('template-catalog-trigger')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
