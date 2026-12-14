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

async function readDownloadBuffer(downloadPromise: Promise<import('@playwright/test').Download>) {
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const bytes = new Uint8Array(await fs.readFile(path!));
  return { filename: download.suggestedFilename(), bytes };
}

function decodePyBase64Const(script: string, constName: string): Record<string, unknown> {
  const re = new RegExp(`${constName}\\s*=\\s*\\(([\\s\\S]*?)\\)`);
  const match = script.match(re);
  expect(match, `Missing ${constName} in exported Python script`).not.toBeNull();
  const b64 = match![1].replace(/["\s]/g, '');
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as Record<string, unknown>;
}

test.describe('Part 10B — Room Batch .ZIP Export, Consolidated BOM/Nesting & Unified Scene E2E', () => {
  test('1. exports complete multi-furniture room .zip package and verifies real unzipped contents end-to-end', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch to Room ("Ambiente") mode
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('room-composer-panel')).toBeVisible();

    // Duplicate the first furniture piece and rotate it +90° to verify collision-free naming & rotation parity
    await page.getByTestId('room-selected-duplicate').click();
    await page.getByTestId('room-rotate-right').click();
    await expect(page.locator('[data-testid^="room-instance-item-"]')).toHaveCount(3);

    // Open Room Export modal via TopBar ("Exportar Ambiente")
    await expect(page.getByTestId('topbar-export-btn')).toContainText('Exportar Ambiente');
    await page.getByTestId('topbar-export-btn').click();

    const modal = page.getByTestId('room-export-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('room-export-row-M01')).toBeVisible();
    await expect(modal.getByTestId('room-export-row-M02')).toBeVisible();
    await expect(modal.getByTestId('room-export-row-M03')).toBeVisible();

    // Inspect Consolidated BOM / Nesting / Budget tab
    await modal.getByTestId('room-export-tab-production').click();
    await expect(modal.getByTestId('room-export-production-panel')).toBeVisible();
    const piecesText = await modal.getByTestId('room-kpi-pieces').textContent();
    const sheetsText = await modal.getByTestId('room-kpi-sheets').textContent();
    expect(Number(piecesText)).toBeGreaterThan(10);
    expect(Number(sheetsText)).toBeGreaterThan(0);

    // Switch back to .ZIP Bundle tab and download the full .zip package
    await modal.getByTestId('room-export-tab-bundle').click();
    const zipDownloadPromise = page.waitForEvent('download');
    await modal.getByTestId('room-export-zip-btn').click();

    const { filename, bytes } = await readDownloadBuffer(zipDownloadPromise);
    expect(filename).toMatch(/_kubicbim_ambiente\.zip$/);
    await expect(modal.getByTestId('room-export-status')).toHaveAttribute('data-status-kind', 'ok');

    // Unzip the real downloaded .zip file using fflate and verify every artifact
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
    const entries = unzipSync(bytes);
    const paths = Object.keys(entries);

    // README + manifest + master .py + 3 family .py + .glb + .ifc + .svg + .dxf + bom.csv + corte.csv + corte.svg = 13 files
    expect(paths).toHaveLength(13);
    expect(new Set(paths).size).toBe(13);

    expect(entries['README.md']).toBeDefined();
    expect(entries['room_manifest.json']).toBeDefined();
    expect(entries['revit/assemble_room_revit2027.py']).toBeDefined();

    const manifest = JSON.parse(strFromU8(entries['room_manifest.json'])) as {
      schemaVersion: number;
      files: {
        familyScripts: string[];
        sceneGlb: string;
        sceneIfc: string;
        planSvg: string;
        sceneDxf: string;
        bomCsv: string;
        nestingCsv: string;
        nestingSvg: string;
      };
      instances: Array<{
        code: string;
        position: { x: number; y: number; z: number };
        rotationDeg: number;
        scriptPath: string;
      }>;
    };

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.instances).toHaveLength(3);
    expect(manifest.instances[2].rotationDeg).toBe(90);

    // Verify master Revit script payload matches manifest
    const masterPy = strFromU8(entries['revit/assemble_room_revit2027.py']);
    const masterPayload = decodePyBase64Const(masterPy, 'ROOM_PAYLOAD_B64') as {
      instances: Array<{ code: string; rotationDeg: number }>;
    };
    expect(masterPayload.instances).toHaveLength(3);
    expect(masterPayload.instances[2].rotationDeg).toBe(90);

    // Verify all 3 individual family scripts decode valid ModelIR payloads
    for (const scriptPath of manifest.files.familyScripts) {
      expect(entries[scriptPath]).toBeDefined();
      const py = strFromU8(entries[scriptPath]);
      const ir = decodePyBase64Const(py, 'PAYLOAD_B64') as { primitives: unknown[] };
      expect(ir.primitives.length).toBeGreaterThan(0);
    }

    // Verify unified GLB, OpenBIM IFC4, SVG floorplan, CAD DXF, and consolidated BOM/Nesting
    const glbBytes = entries[manifest.files.sceneGlb];
    expect(new TextDecoder().decode(glbBytes.subarray(0, 4))).toBe('glTF');

    const ifcText = strFromU8(entries[manifest.files.sceneIfc]);
    expect(ifcText).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifcText).toContain('IFCSPACE(');
    expect(ifcText).toContain('IFCWALL(');

    const svgText = strFromU8(entries[manifest.files.planSvg]);
    expect(svgText).toContain('<svg ');
    expect(svgText).toContain('data-furniture-count="3"');

    const dxfText = strFromU8(entries[manifest.files.sceneDxf]);
    expect(dxfText).toContain('AC1009');
    expect(dxfText.trimEnd().endsWith('EOF')).toBe(true);

    const bomCsv = strFromU8(entries[manifest.files.bomCsv]);
    expect(bomCsv).toContain('ROOM_TOTAL');
    expect(bomCsv).toContain('M03');

    const nestingCsv = strFromU8(entries[manifest.files.nestingCsv]);
    expect(nestingCsv).toContain('CUT_PIECE');
    expect(nestingCsv).toContain('GRAND_TOTAL');

    const nestingSvg = strFromU8(entries[manifest.files.nestingSvg]);
    expect(nestingSvg).toContain('<svg ');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. supports individual room downloads (SVG, DXF, IFC4, BOM CSV), bilingual EN mode, and preserves single-furniture export', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackRuntimeErrors(page);

    await page.goto('/');
    await page.getByTestId('mode-room-btn').click();
    await expect(page.getByTestId('room-composer-panel')).toBeVisible();

    // Switch language to English and open Room Export modal from composer panel button
    await page.getByTestId('topbar-settings-btn').click();
    await page.getByTestId('settings-lang-en').click();
    await page.getByTestId('topbar-settings-btn').click();

    await expect(page.getByTestId('topbar-export-btn')).toContainText('Export Room');
    await page.getByTestId('room-open-export-btn').click();

    const modal = page.getByTestId('room-export-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Export Complete Room');

    // Toggle inline SVG floorplan preview
    await modal.getByTestId('room-export-preview-toggle').click();
    await expect(modal.locator('[data-testid="room-export-svg-preview"] svg')).toBeVisible();

    // Individual downloads: Floorplan SVG + OpenBIM IFC4 + Consolidated BOM CSV
    const svgDl = page.waitForEvent('download');
    await modal.getByTestId('room-download-svg-btn').click();
    const svgRes = await readDownloadBuffer(svgDl);
    expect(svgRes.filename).toMatch(/_plan\.svg$/);
    expect(strFromU8(svgRes.bytes)).toContain('<svg ');

    const ifcDl = page.waitForEvent('download');
    await modal.getByTestId('room-download-ifc-btn').click();
    const ifcRes = await readDownloadBuffer(ifcDl);
    expect(ifcRes.filename).toMatch(/_scene\.ifc$/);
    expect(strFromU8(ifcRes.bytes)).toContain("FILE_SCHEMA(('IFC4'));");

    const bomDl = page.waitForEvent('download');
    await modal.getByTestId('room-download-bom-btn').click();
    const bomRes = await readDownloadBuffer(bomDl);
    expect(bomRes.filename).toMatch(/_bom_consolidado\.csv$/);
    expect(strFromU8(bomRes.bytes)).toContain('ROOM_TOTAL');

    // Close modal, return to single-furniture mode, confirm single-furniture ExportModal still works
    await modal.getByTestId('room-export-close-btn').click();
    await expect(modal).not.toBeVisible();

    await page.getByTestId('mode-furniture-btn').click();
    await expect(page.getByTestId('topbar-export-btn')).toContainText('Export .py');
    await page.getByTestId('topbar-export-btn').click();
    await expect(page.locator('#export-modal-title')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
