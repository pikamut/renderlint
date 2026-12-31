import type { Rect } from "./types.js";

export interface CollectedTextRun {
  id: string;
  selector: string;
  text: string;
  rects: Rect[];
  color: string;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  fontStyle: string;
  lineHeight: string;
  overflow: string;
  background: string;
  textOverflow: string;
  webkitLineClamp: string;
  clipRect: Rect | null;
  elementRect: Rect;
  opacity: number;
  intentionalTruncate: boolean;
}

export interface CollectedControl {
  selector: string;
  tag: string;
  rect: Rect;
  width: number;
  height: number;
}

export interface CollectedOverflow {
  selector: string;
  rect: Rect;
  scrollWidth: number;
}

export interface CollectedClip {
  selector: string;
  rect: Rect;
  clipRect: Rect;
  reason: string;
}

export interface CollectedCover {
  selector: string;
  rect: Rect;
  coveredBy: string;
  hits: number;
  samples: number;
}

export interface PageCollection {
  textRuns: CollectedTextRun[];
  controls: CollectedControl[];
  overflowOffenders: CollectedOverflow[];
  clipped: CollectedClip[];
  covered: CollectedCover[];
  documentScrollWidth: number;
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * Browser-side collector. Must stay self-contained for page.evaluate.
 */
export function collectPage(): PageCollection {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;

  const toDocRect = (r: DOMRect): Rect => ({
    x: r.left + scrollX,
    y: r.top + scrollY,
    width: r.width,
    height: r.height,
  });

  const cssEscape = (value: string): string => {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  };

  const selectorFor = (el: Element): string => {
    if (el.id) return `#${cssEscape(el.id)}`;
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        parts.unshift(`#${cssEscape(node.id)}`);
        break;
      }
      const parent: Element | null = node.parentElement;
      if (parent) {
        const siblings = [...parent.children].filter((c) => c.tagName === node!.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
        }
      }
      parts.unshift(part);
      node = parent;
      if (parts.length > 8) break;
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  };

  const isHidden = (el: Element): boolean => {
    let node: Element | null = el;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return true;
      if (Number(style.opacity) === 0) return true;
      node = node.parentElement;
    }
    return false;
  };

  const cumulativeOpacity = (el: Element): number => {
    let opacity = 1;
    let node: Element | null = el;
    while (node && node.nodeType === 1) {
      const value = Number(getComputedStyle(node).opacity);
      if (Number.isFinite(value)) opacity *= value;
      node = node.parentElement;
    }
    return opacity;
  };

  const overflowClips = (value: string): boolean =>
    value === "hidden" || value === "clip" || value === "scroll" || value === "auto";

  const overflowClipsY = (style: CSSStyleDeclaration): boolean => overflowClips(style.overflowY);

  const intentionalTruncate = (el: Element): boolean => {
    let node: Element | null = el;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      if (style.textOverflow === "ellipsis") return true;
      const clamp = style.getPropertyValue("-webkit-line-clamp") || style.getPropertyValue("line-clamp");
      if (clamp && clamp !== "none" && clamp !== "0") return true;
      node = node.parentElement;
    }
    return false;
  };

  const clippingAncestor = (el: Element): { el: Element; rect: DOMRect; overflowX: string; overflowY: string } | null => {
    let node: Element | null = el;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      const ox = style.overflowX;
      const oy = style.overflowY;
      if (overflowClips(ox) || overflowClips(oy) || overflowClips(style.overflow)) {
        return { el: node, rect: node.getBoundingClientRect(), overflowX: ox, overflowY: oy };
      }
      node = node.parentElement;
    }
    return null;
  };

  // Descenders clip on the block axis. overflow-x: clip with overflow-y: visible
  // must not treat the element box as a vertical clip.
  const verticalClippingAncestor = (el: Element): { el: Element; rect: DOMRect } | null => {
    let node: Element | null = el;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      if (overflowClipsY(style)) {
        return { el: node, rect: node.getBoundingClientRect() };
      }
      node = node.parentElement;
    }
    return null;
  };

  const intersectsViewport = (r: DOMRect): boolean =>
    r.bottom > 0 && r.right > 0 && r.top < viewportHeight && r.left < viewportWidth && r.width > 0 && r.height > 0;

  const textRuns: CollectedTextRun[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let textIndex = 0;
  let current: Node | null = walker.nextNode();
  while (current) {
    const node = current as Text;
    current = walker.nextNode();
    const raw = node.textContent ?? "";
    if (!raw.trim()) continue;
    const parent = node.parentElement;
    if (!parent) continue;
    const tag = parent.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "noscript" || tag === "textarea") continue;
    if (isHidden(parent)) continue;

    const range = document.createRange();
    range.selectNodeContents(node);
    const clientRects = [...range.getClientRects()].filter(
      (r) => r.width >= 1 && r.height >= 1,
    );
    if (clientRects.length === 0) continue;
    if (!clientRects.some(intersectsViewport) && clientRects.every((r) => r.bottom < 0 || r.top > document.documentElement.scrollHeight)) {
      // keep offscreen runs for full-page checks
    }

    const style = getComputedStyle(parent);
    const clip = verticalClippingAncestor(parent);
    textRuns.push({
      id: `t${textIndex++}`,
      selector: selectorFor(parent),
      text: raw.replace(/\s+/g, " ").trim().slice(0, 120),
      rects: clientRects.map(toDocRect),
      color: style.color,
      fontSize: parseFloat(style.fontSize) || 16,
      fontWeight: Number(style.fontWeight) || 400,
      fontFamily: style.fontFamily,
      fontStyle: style.fontStyle,
      lineHeight: style.lineHeight,
      overflow: `${style.overflowX}/${style.overflowY}`,
      background: style.backgroundColor,
      textOverflow: style.textOverflow,
      webkitLineClamp: style.getPropertyValue("-webkit-line-clamp") || "none",
      clipRect: clip ? toDocRect(clip.rect) : null,
      elementRect: toDocRect(parent.getBoundingClientRect()),
      opacity: cumulativeOpacity(parent),
      intentionalTruncate: intentionalTruncate(parent),
    });
  }

  const controlSelector =
    'button, a[href], input, select, textarea, [role="button"], [role="link"]';
  const controlEls = [...document.querySelectorAll(controlSelector)].filter((el) => {
    if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) return false;
    if (isHidden(el)) return false;
    const style = getComputedStyle(el);
    if (style.pointerEvents === "none") return false;
    if (el instanceof HTMLInputElement && el.type === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  });

  const controls: CollectedControl[] = controlEls.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      selector: selectorFor(el),
      tag: el.tagName.toLowerCase(),
      rect: toDocRect(r),
      width: r.width,
      height: r.height,
    };
  });

  const documentScrollWidth = Math.max(
    document.documentElement.scrollWidth,
    document.body ? document.body.scrollWidth : 0,
  );

  const overflowOffenders: CollectedOverflow[] = [];
  if (documentScrollWidth > viewportWidth + 1) {
    const all = [...document.body.querySelectorAll("*")];
    for (const el of all) {
      if (isHidden(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right > viewportWidth + 1 || r.left < -1) {
        overflowOffenders.push({
          selector: selectorFor(el),
          rect: toDocRect(r),
          scrollWidth: documentScrollWidth,
        });
      }
    }
    overflowOffenders.sort((a, b) => b.rect.width - a.rect.width);
  }

  const clipped: CollectedClip[] = [];
  const clipCandidates: Element[] = [
    ...controlEls,
    ...textRuns
      .map((run) => {
        try {
          return document.querySelector(run.selector);
        } catch {
          return null;
        }
      })
      .filter((el): el is Element => el !== null),
  ];
  const seenClip = new Set<Element>();
  for (const el of clipCandidates) {
    if (seenClip.has(el)) continue;
    seenClip.add(el);
    if (intentionalTruncate(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;

    const clip = clippingAncestor(el.parentElement ?? el);
    if (clip && clip.el !== el) {
      const carousel =
        (clip.overflowX === "auto" || clip.overflowX === "scroll") &&
        clip.overflowY !== "hidden" &&
        clip.overflowY !== "clip";
      if (!carousel) {
        const cr = clip.rect;
        const partially =
          r.left < cr.left - 2 ||
          r.right > cr.right + 2 ||
          r.top < cr.top - 2 ||
          r.bottom > cr.bottom + 2;
        const visible =
          r.right > cr.left + 2 &&
          r.left < cr.right - 2 &&
          r.bottom > cr.top + 2 &&
          r.top < cr.bottom - 2;
        if (partially && visible) {
          clipped.push({
            selector: selectorFor(el),
            rect: toDocRect(r),
            clipRect: toDocRect(cr),
            reason: `clipped by ${selectorFor(clip.el)}`,
          });
          continue;
        }
      }
    }

    const html = document.documentElement;
    const bodyOverflowX = getComputedStyle(document.body).overflowX;
    const htmlOverflowX = getComputedStyle(html).overflowX;
    const pageScrollsX =
      htmlOverflowX === "auto" ||
      htmlOverflowX === "scroll" ||
      bodyOverflowX === "auto" ||
      bodyOverflowX === "scroll" ||
      documentScrollWidth > viewportWidth + 1;
    if (!pageScrollsX) {
      const partiallyX = (r.left < -2 && r.right > 2) || (r.right > viewportWidth + 2 && r.left < viewportWidth - 2);
      if (partiallyX) {
        clipped.push({
          selector: selectorFor(el),
          rect: toDocRect(r),
          clipRect: { x: scrollX, y: scrollY, width: viewportWidth, height: viewportHeight },
          reason: "clipped by the viewport edge",
        });
      }
    }
  }

  const covered: CollectedCover[] = [];
  const originalX = window.scrollX;
  const originalY = window.scrollY;
  for (const el of controlEls) {
    (el as HTMLElement).scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const insetX = Math.min(4, r.width / 4);
    const insetY = Math.min(4, r.height / 4);
    const points: Array<[number, number]> = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + insetX, r.top + insetY],
      [r.right - insetX, r.top + insetY],
      [r.left + insetX, r.bottom - insetY],
      [r.right - insetX, r.bottom - insetY],
    ];
    let blocked = 0;
    let coveredBy = "";
    let centerBlocked = false;
    points.forEach(([x, y], i) => {
      if (x < 0 || y < 0 || x > viewportWidth || y > viewportHeight) return;
      const top = document.elementFromPoint(x, y);
      if (!top) return;
      const related = top === el || el.contains(top) || top.contains(el);
      if (!related) {
        blocked += 1;
        if (!coveredBy) coveredBy = selectorFor(top);
        if (i === 0) centerBlocked = true;
      }
    });
    if (centerBlocked || blocked >= 3) {
      covered.push({
        selector: selectorFor(el),
        rect: toDocRect(el.getBoundingClientRect()),
        coveredBy: coveredBy || "unknown",
        hits: blocked,
        samples: points.length,
      });
    }
  }
  window.scrollTo(originalX, originalY);

  return {
    textRuns,
    controls,
    overflowOffenders: overflowOffenders.slice(0, 12),
    clipped,
    covered,
    documentScrollWidth,
    viewportWidth,
    viewportHeight,
  };
}

export function hideTextGlyphs(): void {
  const nodes = document.querySelectorAll("body *");
  for (const el of nodes) {
    if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) continue;
    const hasText = [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 0,
    );
    if (!hasText) continue;
    const html = el as HTMLElement;
    html.dataset.renderlintColor = html.style.getPropertyValue("color");
    html.dataset.renderlintColorPriority = html.style.getPropertyPriority("color");
    html.dataset.renderlintFill = html.style.getPropertyValue("-webkit-text-fill-color");
    html.dataset.renderlintShadow = html.style.getPropertyValue("text-shadow");
    html.style.setProperty("color", "transparent", "important");
    html.style.setProperty("-webkit-text-fill-color", "transparent", "important");
    html.style.setProperty("text-shadow", "none", "important");
  }
}

export function restoreTextGlyphs(): void {
  const nodes = document.querySelectorAll("body *");
  for (const el of nodes) {
    const html = el as HTMLElement;
    if (!html.dataset || html.dataset.renderlintColor === undefined) continue;
    const restore = (prop: string, value: string | undefined, priority: string | undefined) => {
      html.style.removeProperty(prop);
      if (value) html.style.setProperty(prop, value, priority ?? "");
    };
    restore("color", html.dataset.renderlintColor, html.dataset.renderlintColorPriority);
    restore("-webkit-text-fill-color", html.dataset.renderlintFill, "important");
    restore("text-shadow", html.dataset.renderlintShadow, "");
    delete html.dataset.renderlintColor;
    delete html.dataset.renderlintColorPriority;
    delete html.dataset.renderlintFill;
    delete html.dataset.renderlintShadow;
  }
}

export interface InkCheckInput {
  text: string;
  font: string;
  rects: Rect[];
  clipRect: Rect | null;
  scrollX: number;
  scrollY: number;
}

export interface InkCheckResult {
  clipped: boolean;
  inkAscent: number;
  inkDescent: number;
  overflowPx: number;
}

export function measureInkClip(input: {
  runs: Array<{
    id: string;
    text: string;
    fontStyle: string;
    fontWeight: number;
    fontSize: number;
    fontFamily: string;
    rects: Rect[];
    clipRect: Rect | null;
    intentionalTruncate: boolean;
  }>;
}): Record<string, InkCheckResult> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const out: Record<string, InkCheckResult> = {};
  if (!ctx) return out;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;

  for (const run of input.runs) {
    if (run.intentionalTruncate) {
      out[run.id] = { clipped: false, inkAscent: 0, inkDescent: 0, overflowPx: 0 };
      continue;
    }
    if (!/[gypqjf]/i.test(run.text)) {
      out[run.id] = { clipped: false, inkAscent: 0, inkDescent: 0, overflowPx: 0 };
      continue;
    }
    ctx.font = `${run.fontStyle} ${run.fontWeight} ${run.fontSize}px ${run.fontFamily}`;
    const metrics = ctx.measureText(run.text);
    const inkAscent = metrics.actualBoundingBoxAscent;
    const inkDescent = metrics.actualBoundingBoxDescent;
    const fontAscent = metrics.fontBoundingBoxAscent || inkAscent;
    const fontDescent = metrics.fontBoundingBoxDescent || inkDescent;
    let clipped = false;
    let overflowPx = 0;

    for (const rect of run.rects) {
      const lineBox = rect.height;
      const emHeight = fontAscent + fontDescent;
      const halfLeading = (lineBox - emHeight) / 2;
      const baseline = rect.y + halfLeading + fontAscent;
      const inkTop = baseline - inkAscent;
      const inkBottom = baseline + inkDescent;

      if (inkAscent + inkDescent > lineBox + 1 && run.clipRect) {
        clipped = true;
        overflowPx = Math.max(overflowPx, inkAscent + inkDescent - lineBox);
      }

      if (run.clipRect) {
        const clipTop = run.clipRect.y;
        const clipBottom = run.clipRect.y + run.clipRect.height;
        if (inkTop < clipTop - 1) {
          clipped = true;
          overflowPx = Math.max(overflowPx, clipTop - inkTop);
        }
        if (inkBottom > clipBottom + 1) {
          clipped = true;
          overflowPx = Math.max(overflowPx, inkBottom - clipBottom);
        }
      } else {
        // self overflow hidden is encoded as clipRect === element's own box when we set it
      }
      void scrollX;
      void scrollY;
    }

    out[run.id] = { clipped, inkAscent, inkDescent, overflowPx };
  }
  return out;
}
