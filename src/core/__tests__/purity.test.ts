import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function collectCoreTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...collectCoreTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('src/core purity boundary', () => {
  it('contains zero React, Three.js, DOM, or Node-only imports/globals', () => {
    const coreDir = path.resolve(__dirname, '..');
    const files = collectCoreTsFiles(coreDir);
    expect(files.length).toBeGreaterThanOrEqual(6);

    const forbiddenImports = /\bfrom\s+['"](react|react-dom|three|@react-three\/|node:)/;
    const forbiddenGlobals = /\b(window|document|localStorage|sessionStorage|navigator|btoa|atob|Buffer)\b/;

    for (const file of files) {
      const raw = fs.readFileSync(file, 'utf-8');
      const codeOnly = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(codeOnly, `Forbidden external import in ${file}`).not.toMatch(forbiddenImports);
      expect(codeOnly, `Forbidden browser/Node global in ${file}`).not.toMatch(forbiddenGlobals);
    }
  });
});
