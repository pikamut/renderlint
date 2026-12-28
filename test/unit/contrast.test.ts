import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PNG } from "pngjs";
import type { CollectedTextRun } from "../../src/collect.js";
import {
  composite,
  contrastRatio,
  parseCssColor,
  relativeLuminance,
  requiredContrast,
} from "../../src/color.js";
import { samplePaintedContrast } from "../../src/contrast.js";

function solidPng(width: number, height: number, rgb: [number, number, number], alpha = 255): PNG {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = rgb[0];
    png.data[i + 1] = rgb[1];
    png.data[i + 2] = rgb[2];
    png.data[i + 3] = alpha;
  }
  return png;
}

function fillRect(
  png: PNG,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: [number, number, number],
): void {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (png.width * y + x) << 2;
      png.data[idx] = rgb[0];
      png.data[idx + 1] = rgb[1];
      png.data[idx + 2] = rgb[2];
      png.data[idx + 3] = 255;
    }
  }
}

function textRun(overrides: Partial<CollectedTextRun> = {}): CollectedTextRun {
  const rect = overrides.elementRect ?? { x: 0, y: 0, width: 16, height: 16 };
  return {
    id: "t0",
    selector: "#t",
    text: "Sample",
    rects: [rect],
    color: "rgb(255, 255, 255)",
    fontSize: 16,
    fontWeight: 400,
    fontFamily: "sans-serif",
    fontStyle: "normal",
    lineHeight: "20px",
    overflow: "visible/visible",
    background: "rgba(0, 0, 0, 0)",
    textOverflow: "clip",
    webkitLineClamp: "none",
    clipRect: null,
    elementRect: rect,
    opacity: 1,
    intentionalTruncate: false,
    ...overrides,
  };
}

describe("luminance and contrast boundaries", () => {
  it("computes WCAG relative luminance for black and white", () => {
    assert.equal(relativeLuminance(parseCssColor("#000")!), 0);
    assert.equal(Number(relativeLuminance(parseCssColor("#fff")!).toFixed(5)), 1);
  });

  it("places white on #767676 just above the 4.5 normal-text threshold", () => {
    const ratio = contrastRatio(parseCssColor("#fff")!, parseCssColor("#767676")!);
    assert.ok(ratio >= 4.5, `expected >= 4.5, got ${ratio}`);
    assert.equal(requiredContrast(16, 400), 4.5);
  });

  it("places white on #777777 just below the 4.5 normal-text threshold", () => {
    const ratio = contrastRatio(parseCssColor("#fff")!, parseCssColor("#777777")!);
    assert.ok(ratio < 4.5, `expected < 4.5, got ${ratio}`);
  });

  it("places white on #949494 just above the 3.0 large-text threshold", () => {
    const ratio = contrastRatio(parseCssColor("#fff")!, parseCssColor("#949494")!);
    assert.ok(ratio >= 3, `expected >= 3.0, got ${ratio}`);
    assert.equal(requiredContrast(24, 400), 3);
    assert.equal(requiredContrast(18.66, 700), 3);
  });

  it("places white on #959595 just below the 3.0 large-text threshold", () => {
    const ratio = contrastRatio(parseCssColor("#fff")!, parseCssColor("#959595")!);
    assert.ok(ratio < 3, `expected < 3.0, got ${ratio}`);
  });
});

describe("alpha compositing", () => {
  it("composites semi-transparent white over black to mid gray", () => {
    const out = composite({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0, a: 1 });
    assert.equal(out.a, 1);
    assert.equal(Number(out.r.toFixed(1)), 127.5);
    assert.equal(Number(out.g.toFixed(1)), 127.5);
    assert.equal(Number(out.b.toFixed(1)), 127.5);
  });

  it("lowers contrast when foreground alpha is reduced", () => {
    const opaque = contrastRatio(parseCssColor("#fff")!, parseCssColor("#111")!);
    const faded = composite({ r: 255, g: 255, b: 255, a: 0.4 }, parseCssColor("#111")!);
    const fadedRatio = contrastRatio(faded, parseCssColor("#111")!);
    assert.ok(opaque > 4.5);
    assert.ok(fadedRatio < 4.5, `expected faded text to fail 4.5, got ${fadedRatio}`);
  });
});

describe("samplePaintedContrast", () => {
  it("passes normal text at the 4.5 boundary and fails just below it", () => {
    const pass = samplePaintedContrast(
      solidPng(16, 16, [0x76, 0x76, 0x76]),
      textRun({ fontSize: 16, fontWeight: 400 }),
    );
    const fail = samplePaintedContrast(
      solidPng(16, 16, [0x77, 0x77, 0x77]),
      textRun({ fontSize: 16, fontWeight: 400 }),
    );
    assert.ok(pass);
    assert.ok(fail);
    assert.equal(pass!.required, 4.5);
    assert.ok(pass!.ratio >= 4.5, `got ${pass!.ratio}`);
    assert.ok(fail!.ratio < 4.5, `got ${fail!.ratio}`);
  });

  it("uses the 3.0 threshold for large bold text", () => {
    const pass = samplePaintedContrast(
      solidPng(16, 16, [0x94, 0x94, 0x94]),
      textRun({ fontSize: 20, fontWeight: 700 }),
    );
    const fail = samplePaintedContrast(
      solidPng(16, 16, [0x95, 0x95, 0x95]),
      textRun({ fontSize: 20, fontWeight: 700 }),
    );
    assert.ok(pass);
    assert.ok(fail);
    assert.equal(pass!.required, 3);
    assert.equal(pass!.largeText, true);
    assert.ok(pass!.ratio >= 3, `got ${pass!.ratio}`);
    assert.ok(fail!.ratio < 3, `got ${fail!.ratio}`);
  });

  it("composites alpha foreground against painted background pixels", () => {
    const sample = samplePaintedContrast(
      solidPng(16, 16, [0x11, 0x11, 0x11]),
      textRun({ color: "rgba(255, 255, 255, 0.4)", fontSize: 16, fontWeight: 400 }),
    );
    assert.ok(sample);
    const expectedFg = composite({ r: 255, g: 255, b: 255, a: 0.4 }, { r: 0x11, g: 0x11, b: 0x11, a: 1 });
    const expected = contrastRatio(expectedFg, { r: 0x11, g: 0x11, b: 0x11, a: 1 });
    assert.equal(Number(sample!.ratio.toFixed(3)), Number(expected.toFixed(3)));
    assert.ok(sample!.ratio < 4.5);
    assert.equal(sample!.foreground, "#707070");
  });

  it("applies CSS opacity as foreground alpha", () => {
    const sample = samplePaintedContrast(
      solidPng(16, 16, [0x11, 0x11, 0x11]),
      textRun({ color: "rgb(255, 255, 255)", opacity: 0.4, fontSize: 16, fontWeight: 400 }),
    );
    assert.ok(sample);
    assert.ok(sample!.ratio < 4.5, `got ${sample!.ratio}`);
    assert.equal(sample!.foreground, "#707070");
  });

  it("ignores range pixels that sit outside the text element box", () => {
    const png = solidPng(20, 20, [0xff, 0xe9, 0x8a]);
    fillRect(png, 2, 2, 18, 18, [0x0f, 0x17, 0x2a]);
    const sample = samplePaintedContrast(
      png,
      textRun({
        rects: [{ x: 0, y: 0, width: 20, height: 20 }],
        elementRect: { x: 2, y: 2, width: 16, height: 16 },
        fontSize: 22,
        fontWeight: 700,
      }),
    );
    assert.ok(sample);
    assert.ok(sample!.ratio >= 4.5, `expected pill interior to pass, got ${sample!.ratio}`);
    assert.equal(sample!.background, "#0f172a");
  });
});
