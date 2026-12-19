import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const bridgeRoot = path.join(frontendRoot, 'revit-bridge');
const extRoot = path.join(bridgeRoot, 'MuebleGenBridge.extension');
const outputDir = path.join(frontendRoot, 'public', 'downloads');
const outputZip = path.join(outputDir, 'KubicBIM-Revit-Bridge.zip');

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1].trim();
  }
  return '';
}

const prodOrigin = parseArg('--origin') || (process.env.KUBICBIM_PROD_ORIGIN ?? '').trim();

function collectFiles(dir, prefix, entries) {
  const names = readdirSync(dir).sort();
  for (const name of names) {
    if (name === '__pycache__' || name.endsWith('.pyc') || name.endsWith('.pyo') || name === '.DS_Store') {
      continue;
    }
    const fullPath = path.join(dir, name);
    const relPath = `${prefix}/${name}`;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      collectFiles(fullPath, relPath, entries);
    } else if (stat.isFile()) {
      let data = readFileSync(fullPath);
      if (prodOrigin && relPath.endsWith('/mueblegen_bridge/config.py')) {
        const cleanOrigin = prodOrigin.replace(/\/+$/, '');
        let text = data.toString('utf-8');
        if (!text.includes(`"${cleanOrigin}"`)) {
          text = text.replace(
            'DEFAULT_ALLOWED_ORIGINS = [\n',
            `DEFAULT_ALLOWED_ORIGINS = [\n    "${cleanOrigin}",\n`
          );
          text = text.replace(
            'DEFAULT_WEB_APP_URL = "http://localhost:5173"',
            `DEFAULT_WEB_APP_URL = "${cleanOrigin}"`
          );
          data = Buffer.from(text, 'utf-8');
        }
      }
      entries[relPath] = new Uint8Array(data);
    }
  }
}

const entries = {};
collectFiles(extRoot, 'MuebleGenBridge.extension', entries);

for (const helperFile of ['Instalar_KubicBIM_Bridge.bat', 'install_pyrevit_bridge.ps1']) {
  const full = path.join(bridgeRoot, helperFile);
  entries[helperFile] = new Uint8Array(readFileSync(full));
}

const quickReadme = [
  'KubicBIM / MuebleGen Live Bridge para Autodesk Revit 2024-2027',
  '==============================================================',
  '',
  'Instalacion en 1 paso:',
  '  1. Haz doble clic en "Instalar_KubicBIM_Bridge.bat".',
  '  2. Abre Autodesk Revit (o pulsa pyRevit -> Reload).',
  '  3. Pulsa la pestana "MuebleGen" -> "MuebleGen Live Bridge".',
  '  4. En KubicBIM Web pulsa "Vincular con Revit" (sin copiar tokens) y envia tus muebles en 1 clic.',
  '',
  'Requisitos:',
  '  - Autodesk Revit 2024, 2025, 2026 o 2027 (Windows 64-bit)',
  '  - pyRevit (https://github.com/pyrevitlabs/pyRevit/releases)',
  '',
  'Seguridad:',
  '  - Solo escucha localmente en 127.0.0.1 (nunca expuesto a internet).',
  '  - Cero ejecucion de codigo remoto (solo JSON ModelIR validado contra esquema).',
  '',
].join('\r\n');

entries['LEEME.txt'] = strToU8(quickReadme);

mkdirSync(outputDir, { recursive: true });
const zipped = zipSync(entries, { level: 9 });
writeFileSync(outputZip, Buffer.from(zipped));

console.log(
  `[package-bridge] Created ${path.relative(frontendRoot, outputZip)} (${zipped.byteLength} bytes, ${Object.keys(entries).length} files)`
);
