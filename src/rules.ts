import type { RuleId, RuleInfo } from "./types.js";

export const RULES: RuleInfo[] = [
  {
    id: "painted-contrast",
    severity: "error",
    description:
      "Measures WCAG 2.1 contrast of visible text against the actual painted pixels behind each glyph run, including photos, gradients, glass, and layered backgrounds.",
    threshold: "4.5:1 normal text; 3.0:1 large text (>=24px, or >=18.66px and bold)",
  },
  {
    id: "clipped-descender",
    severity: "error",
    description:
      "Detects glyph ascenders/descenders (g, y, p, q, j, f) clipped by a tight line box or an overflow-y:hidden/clip ancestor, using Canvas ink metrics.",
    threshold: "ink bounds must sit inside the line box and clipping ancestors (1px tolerance)",
  },
  {
    id: "text-overlap",
    severity: "error",
    description:
      "Detects unintended text-on-text overlap by intersecting Range client rects of distinct text nodes.",
    threshold: "overlap greater than 2px on both axes",
  },
  {
    id: "horizontal-overflow",
    severity: "error",
    description:
      "Detects documentElement.scrollWidth exceeding the viewport and names elements protruding past the left or right edge.",
    threshold: "scrollWidth <= viewport width; element edges within 1px of the viewport",
  },
  {
    id: "clipped-element",
    severity: "error",
    description:
      "Detects text or interactive controls partially cut off by a clipping/scroll container or the viewport edge. Intentional ellipsis, line-clamp, and overflow-x carousels are ignored.",
    threshold: "visible text/controls must not be partially clipped (2px tolerance)",
  },
  {
    id: "covered-control",
    severity: "error",
    description:
      "Hit-tests visible interactive controls at the center and inset corners with document.elementFromPoint. Fails when an unrelated element intercepts the click.",
    threshold: "center point, and at least 3 of 5 sample points, must hit the control or a descendant",
  },
  {
    id: "touch-target",
    severity: "warning",
    description:
      "Flags visible interactive controls smaller than 24x24 CSS px on mobile viewports. Warning by default; error under --strict.",
    threshold: "24x24 CSS px on viewports narrower than 768px",
  },
];

export const RULE_MAP: Record<RuleId, RuleInfo> = Object.fromEntries(
  RULES.map((rule) => [rule.id, rule]),
) as Record<RuleId, RuleInfo>;
