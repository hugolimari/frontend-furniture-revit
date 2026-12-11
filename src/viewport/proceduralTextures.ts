import * as THREE from 'three';
import { MaterialSpec } from '../core';

export type ViewportRenderMode = 'cad' | 'presentation';

export type ProceduralTextureKind =
  | 'wood'
  | 'marble'
  | 'brushed_metal'
  | 'textile'
  | 'solid';

export interface ProceduralTextureBundle {
  kind: ProceduralTextureKind;
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface PresentationPbrParams {
  kind: ProceduralTextureKind;
  roughness: number;
  metalness: number;
  bumpScale: number;
  colorCss: string;
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createPrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shiftRgb(
  rgb: [number, number, number],
  deltaR: number,
  deltaG: number,
  deltaB: number
): string {
  return `rgb(${clampByte(rgb[0] + deltaR)}, ${clampByte(rgb[1] + deltaG)}, ${clampByte(rgb[2] + deltaB)})`;
}

/**
 * Classifies an architectural MaterialSpec into a procedural PBR texture family
 * using its semantic labels/identifiers and Revit shininess/smoothness profile.
 */
export function classifyMaterialTextureKind(material: MaterialSpec): ProceduralTextureKind {
  const haystack = normalizeText(
    `${material.id} ${material.revitName} ${material.label.es} ${material.label.en}`
  );
  const [r, g, b] = material.rgb;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const chroma = maxC - minC;

  // High-confidence solid/ceramic/glass/foliage exclusions
  if (/(ceramic|porcelan|vidrio|glass|espejo|mirror|vegetac|planta|foliage|tierra|soil)/.test(haystack)) {
    return 'solid';
  }

  // Explicit material family keywords
  if (/(marmol|marble|granit|cuarzo|quartz|piedra|stone|terrazzo|travertin)/.test(haystack)) {
    return 'marble';
  }
  if (
    /(tela|textil|textile|tapiz|upholst|fabric|lino|linen|terciopelo|velvet|colchon|mattress|cojin|cushion|almohad|pillow|asiento|respaldo|acolch)/.test(
      haystack
    )
  ) {
    return 'textile';
  }
  if (
    /(acero|steel|metal|aluminio|aluminum|laton|brass|cromo|chrome|hierro|iron|herraje|hardware|grif|faucet|tarja|sink|tubo|tirador|jalador|manija|inox)/.test(
      haystack
    )
  ) {
    return 'brushed_metal';
  }
  if (
    /(madera|wood|roble|oak|nogal|walnut|cedro|cedar|pino|pine|fresno|ash|parota|chapa|liston|slat|tablon|carpint|triplay|plywood)/.test(
      haystack
    )
  ) {
    return 'wood';
  }

  // Finish-driven classification (e.g., when user applies quick finish presets in Materials tab)
  if (material.shininess >= 94 && material.smoothness <= 88) {
    return 'brushed_metal';
  }
  if (
    material.shininess >= 80 &&
    material.shininess < 94 &&
    material.smoothness >= 82 &&
    chroma <= 24 &&
    minC >= 180
  ) {
    return 'marble';
  }
  if (
    r > g + 8 &&
    g > b + 6 &&
    r >= 50 &&
    r <= 238 &&
    material.shininess <= 78 &&
    material.smoothness <= 78
  ) {
    return 'wood';
  }
  if (material.shininess <= 28 && material.smoothness <= 40) {
    return 'textile';
  }

  return 'solid';
}

export function buildPresentationMaterialParams(
  material: MaterialSpec
): PresentationPbrParams {
  const kind = classifyMaterialTextureKind(material);
  const [r, g, b] = material.rgb;
  const smoothNorm = Math.max(0, Math.min(100, material.smoothness)) / 100;
  const shineNorm = Math.max(0, Math.min(128, material.shininess)) / 128;

  if (kind === 'brushed_metal') {
    return {
      kind,
      roughness: Number((0.42 - smoothNorm * 0.18).toFixed(3)),
      metalness: Number((0.72 + shineNorm * 0.2).toFixed(3)),
      bumpScale: 0.005,
      colorCss: `rgb(${r}, ${g}, ${b})`,
    };
  }
  if (kind === 'marble') {
    return {
      kind,
      roughness: Number((0.28 - smoothNorm * 0.14).toFixed(3)),
      metalness: 0.06,
      bumpScale: 0.0025,
      colorCss: `rgb(${r}, ${g}, ${b})`,
    };
  }
  if (kind === 'wood') {
    return {
      kind,
      roughness: Number((0.72 - smoothNorm * 0.28).toFixed(3)),
      metalness: 0.03,
      bumpScale: 0.007,
      colorCss: `rgb(${r}, ${g}, ${b})`,
    };
  }
  if (kind === 'textile') {
    return {
      kind,
      roughness: Number((0.94 - smoothNorm * 0.1).toFixed(3)),
      metalness: 0.0,
      bumpScale: 0.011,
      colorCss: `rgb(${r}, ${g}, ${b})`,
    };
  }
  return {
    kind,
    roughness: Number(
      Math.min(0.92, Math.max(0.1, 0.9 - smoothNorm * 0.72 - shineNorm * 0.12)).toFixed(3)
    ),
    metalness: Number((shineNorm * 0.14).toFixed(3)),
    bumpScale: 0.0015,
    colorCss: `rgb(${r}, ${g}, ${b})`,
  };
}

/**
 * Draws a lightweight, deterministic architectural surface texture onto a 2D canvas.
 */
export function drawProceduralDiffuseTexture(
  ctx: CanvasRenderingContext2D,
  kind: ProceduralTextureKind,
  rgb: [number, number, number],
  size = 256
): void {
  const rng = createPrng(hashSeed(`diff:${kind}:${rgb.join(',')}:${size}`));
  ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  ctx.fillRect(0, 0, size, size);

  if (kind === 'wood') {
    // Organic longitudinal wood grain bands + soft cathedral rings
    const bands = 28;
    for (let i = 0; i < bands; i++) {
      const y = (i / bands) * size;
      const shade = (rng() - 0.5) * 32;
      ctx.fillStyle = shiftRgb(rgb, shade, shade * 0.85, shade * 0.65);
      ctx.globalAlpha = 0.28 + rng() * 0.22;
      ctx.fillRect(0, y, size, size / bands + 1.5);
    }

    // Sinusoidal wood grain lines
    ctx.globalAlpha = 0.26;
    for (let i = 0; i < 42; i++) {
      const baseY = rng() * size;
      const amp = 2 + rng() * 6;
      const freq = (Math.PI * 2 * (1 + Math.floor(rng() * 2))) / size;
      const phase = rng() * Math.PI * 2;
      const dark = rng() > 0.35;
      ctx.strokeStyle = dark
        ? shiftRgb(rgb, -34, -28, -22)
        : shiftRgb(rgb, 24, 18, 12);
      ctx.lineWidth = 0.7 + rng() * 1.4;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const yy = baseY + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    // Fine wood pores/fibers
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = shiftRgb(rgb, -42, -34, -26);
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 90; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 12 + rng() * 34;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rng() - 0.5) * 1.5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (kind === 'marble') {
    // Soft stone tonal clouds
    for (let i = 0; i < 16; i++) {
      const cx = rng() * size;
      const cy = rng() * size;
      const rad = size * (0.16 + rng() * 0.28);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      const delta = rng() > 0.5 ? -18 : 14;
      grad.addColorStop(0, shiftRgb(rgb, delta, delta, delta));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    // Layered mineral veins
    for (let v = 0; v < 7; v++) {
      let x = rng() * size;
      let y = 0;
      const slope = (rng() - 0.5) * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step <= 24; step++) {
        y = (step / 24) * size;
        x += slope * (size / 24) + (rng() - 0.5) * 12;
        ctx.lineTo(x, y);
      }
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = shiftRgb(rgb, -58, -54, -48);
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = shiftRgb(rgb, -72, -68, -62);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (kind === 'brushed_metal') {
    // Subtle metallic sheen gradient
    const sheen = ctx.createLinearGradient(0, 0, 0, size);
    sheen.addColorStop(0, shiftRgb(rgb, 14, 14, 16));
    sheen.addColorStop(0.45, shiftRgb(rgb, -8, -8, -6));
    sheen.addColorStop(0.75, shiftRgb(rgb, 18, 18, 20));
    sheen.addColorStop(1, shiftRgb(rgb, -10, -10, -8));
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);

    // Fine directional horizontal brushed striations
    for (let y = 0; y < size; y += 1.5) {
      const delta = (rng() - 0.5) * 34;
      ctx.fillStyle = shiftRgb(rgb, delta, delta, delta);
      ctx.globalAlpha = 0.12 + rng() * 0.16;
      ctx.fillRect(0, y, size, 1);
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (kind === 'textile') {
    // Crisp warp/weft woven fabric pattern
    const step = 4;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const even = ((x / step + y / step) | 0) % 2 === 0;
        const jitter = (rng() - 0.5) * 18;
        const delta = (even ? 11 : -12) + jitter;
        ctx.fillStyle = shiftRgb(rgb, delta, delta, delta);
        ctx.globalAlpha = 0.32;
        if (even) {
          ctx.fillRect(x, y + 1, step, step - 2);
        } else {
          ctx.fillRect(x + 1, y, step - 2, step);
        }
      }
    }
    ctx.globalAlpha = 1;
    return;
  }

  // Solid architectural lacquer / ceramic micro-variation
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const delta = (rng() - 0.5) * 8;
    ctx.fillStyle = shiftRgb(rgb, delta, delta, delta);
    ctx.globalAlpha = 0.12;
    ctx.fillRect(x, y, 16, 16);
  }
  ctx.globalAlpha = 1;
}

export function drawProceduralBumpTexture(
  ctx: CanvasRenderingContext2D,
  kind: ProceduralTextureKind,
  size = 256
): void {
  const rng = createPrng(hashSeed(`bump:${kind}:${size}`));
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'wood') {
    for (let i = 0; i < 64; i++) {
      const y = rng() * size;
      const g = clampByte(128 + (rng() - 0.5) * 60);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, y, size, 1.5 + rng() * 2.5);
    }
  } else if (kind === 'brushed_metal') {
    for (let y = 0; y < size; y += 2) {
      const g = clampByte(128 + (rng() - 0.5) * 52);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.globalAlpha = 0.4;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (kind === 'textile') {
    const step = 4;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const even = ((x / step + y / step) | 0) % 2 === 0;
        const g = even ? 168 : 92;
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.fillRect(x, y, step - 1, step - 1);
      }
    }
  } else if (kind === 'marble') {
    for (let i = 0; i < 12; i++) {
      const g = clampByte(128 + (rng() - 0.5) * 20);
      ctx.strokeStyle = `rgb(${g},${g},${g})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rng() * size, 0);
      ctx.lineTo(rng() * size, size);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

const MAX_CACHE_ENTRIES = 48;
const TEXTURE_CACHE = new Map<string, ProceduralTextureBundle>();

function configureCanvasTexture(
  canvas: HTMLCanvasElement,
  isColorMap: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  if (isColorMap) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function getProceduralMaterialTextures(
  material: MaterialSpec,
  size = 256
): ProceduralTextureBundle | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const kind = classifyMaterialTextureKind(material);
  const key = `${kind}:${material.rgb[0]},${material.rgb[1]},${material.rgb[2]}:${size}`;
  const existing = TEXTURE_CACHE.get(key);
  if (existing) {
    // Refresh LRU order
    TEXTURE_CACHE.delete(key);
    TEXTURE_CACHE.set(key, existing);
    return existing;
  }

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d');
  if (!diffCtx) {
    return null;
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext('2d');
  if (!bumpCtx) {
    return null;
  }

  drawProceduralDiffuseTexture(diffCtx, kind, material.rgb, size);
  drawProceduralBumpTexture(bumpCtx, kind, size);

  const bundle: ProceduralTextureBundle = {
    kind,
    map: configureCanvasTexture(diffCanvas, true),
    bumpMap: configureCanvasTexture(bumpCanvas, false),
  };

  if (TEXTURE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = TEXTURE_CACHE.keys().next().value;
    if (oldestKey) {
      const oldest = TEXTURE_CACHE.get(oldestKey);
      oldest?.map.dispose();
      oldest?.bumpMap.dispose();
      TEXTURE_CACHE.delete(oldestKey);
    }
  }

  TEXTURE_CACHE.set(key, bundle);
  return bundle;
}

export function clearProceduralTextureCache(): void {
  for (const bundle of TEXTURE_CACHE.values()) {
    bundle.map.dispose();
    bundle.bumpMap.dispose();
  }
  TEXTURE_CACHE.clear();
}
