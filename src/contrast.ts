import { PNG } from "pngjs";
import {
  composite,
  contrastRatio,
  parseCssColor,
  percentile,
  requiredContrast,
  toHex,
  type Rgba,
} from "./color.js";
import type { Rect } from "./types.js";
import type { CollectedTextRun } from "./collect.js";

export interface ContrastSample {
  ratio: number;
  required: number;
  foreground: string;
  background: string;
  sampledPixels: number;
  largeText: boolean;
}

export function decodePng(buffer: Buffer): PNG {
  return PNG.sync.read(buffer);
}

function pixelAt(png: PNG, x: number, y: number): Rgba | null {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return null;
  const idx = (png.width * y + x) << 2;
  return {
    r: png.data[idx]!,
    g: png.data[idx + 1]!,
    b: png.data[idx + 2]!,
    a: png.data[idx + 3]! / 255,
  };
}

export function samplePaintedContrast(
  png: PNG,
  run: CollectedTextRun,
): ContrastSample | null {
  const fgParsed = parseCssColor(run.color);
  if (!fgParsed || fgParsed.a === 0) return null;
  const opacity = Number.isFinite(run.opacity) ? Math.max(0, Math.min(1, run.opacity)) : 1;
  const fg: Rgba = { ...fgParsed, a: fgParsed.a * opacity };
  if (fg.a === 0) return null;

  const ratios: number[] = [];
  const worstPixels: Array<{ ratio: number; color: Rgba }> = [];

  for (const rect of run.rects) {
    const clipped = clipSampleRect(rect, run.elementRect);
    if (!clipped) continue;
    sampleRect(png, clipped, fg, ratios, worstPixels);
  }
  if (ratios.length < 4) return null;

  ratios.sort((a, b) => a - b);
  const ratio = percentile(ratios, 0.1);
  worstPixels.sort((a, b) => a.ratio - b.ratio);
  const worstCount = Math.max(1, Math.floor(worstPixels.length * 0.1));
  const slice = worstPixels.slice(0, worstCount);
  const avg: Rgba = {
    r: slice.reduce((s, p) => s + p.color.r, 0) / slice.length,
    g: slice.reduce((s, p) => s + p.color.g, 0) / slice.length,
    b: slice.reduce((s, p) => s + p.color.b, 0) / slice.length,
    a: 1,
  };

  const required = requiredContrast(run.fontSize, run.fontWeight);
  return {
    ratio,
    required,
    foreground: toHex(fg.a < 1 ? composite(fg, avg) : fg),
    background: toHex(avg),
    sampledPixels: ratios.length,
    largeText: required === 3,
  };
}

function clipSampleRect(rect: Rect, elementRect: Rect | undefined): Rect | null {
  if (!elementRect) return rect;
  const x = Math.max(rect.x, elementRect.x);
  const y = Math.max(rect.y, elementRect.y);
  const right = Math.min(rect.x + rect.width, elementRect.x + elementRect.width);
  const bottom = Math.min(rect.y + rect.height, elementRect.y + elementRect.height);
  const width = right - x;
  const height = bottom - y;
  if (width < 1 || height < 1) return null;
  return { x, y, width, height };
}

function sampleRect(
  png: PNG,
  rect: Rect,
  fg: Rgba,
  ratios: number[],
  worstPixels: Array<{ ratio: number; color: Rgba }>,
): void {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(png.width, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(png.height, Math.ceil(rect.y + rect.height));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 1 || h < 1) return;

  const area = w * h;
  const step = area > 6000 ? Math.ceil(Math.sqrt(area / 6000)) : 1;

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const px = pixelAt(png, x, y);
      if (!px || px.a < 0.08) continue;
      const bg: Rgba = { r: px.r, g: px.g, b: px.b, a: 1 };
      const composed = fg.a < 1 ? composite(fg, bg) : fg;
      const ratio = contrastRatio(composed, bg);
      ratios.push(ratio);
      worstPixels.push({ ratio, color: bg });
    }
  }
}

export function contrastFix(sample: ContrastSample): string {
  const fg = parseCssColor(sample.foreground);
  const lightFg = fg ? (0.2126 * fg.r + 0.7152 * fg.g + 0.0722 * fg.b) / 255 > 0.6 : true;
  if (lightFg) {
    return "Add a darker scrim behind the text (e.g. background: rgba(0,0,0,0.55)), wrap the label in a solid pill, or switch to a darker text color.";
  }
  return "Add a lighter scrim behind the text (e.g. background: rgba(255,255,255,0.72)), wrap the label in a solid pill, or switch to a darker/higher-contrast text color.";
}
