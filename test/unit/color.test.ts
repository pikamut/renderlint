import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contrastRatio,
  isLargeText,
  parseCssColor,
  requiredContrast,
} from "../../src/color.js";

describe("color math", () => {
  it("computes WCAG contrast for black on white", () => {
    const black = parseCssColor("#000")!;
    const white = parseCssColor("rgb(255, 255, 255)")!;
    assert.equal(Number(contrastRatio(black, white).toFixed(2)), 21);
  });

  it("parses rgba and hex with alpha", () => {
    const c = parseCssColor("rgba(10, 20, 30, 0.5)");
    assert.deepEqual(c, { r: 10, g: 20, b: 30, a: 0.5 });
    const h = parseCssColor("#112233");
    assert.deepEqual(h, { r: 17, g: 34, b: 51, a: 1 });
  });

  it("classifies large text using WCAG thresholds", () => {
    assert.equal(isLargeText(24, 400), true);
    assert.equal(isLargeText(18.66, 700), true);
    assert.equal(isLargeText(18, 700), false);
    assert.equal(requiredContrast(16, 400), 4.5);
    assert.equal(requiredContrast(24, 400), 3);
  });
});
