import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { applyBaseline, loadBaseline, writeBaseline } from "./baseline.js";
import {
  collectPage,
  hideTextGlyphs,
  measureInkClip,
  restoreTextGlyphs,
  type CollectedTextRun,
  type PageCollection,
} from "./collect.js";
import { contrastFix, decodePng, samplePaintedContrast } from "./contrast.js";
import { attachFingerprint } from "./fingerprint.js";
import { annotatePage, clearAnnotations } from "./annotate.js";
import { renderHtmlReport } from "./report/html.js";
import { RULE_IDS, RenderlintError, type AuditOptions, type AuditResult, type Finding, type RuleId, type ViewportResult, type ViewportSize } from "./types.js";
import { resolveTargetUrl } from "./url.js";
import { DEFAULT_VIEWPORTS, isMobileViewport } from "./viewports.js";

const DEFAULT_RULES = [...RULE_IDS];

export async function audit(options: AuditOptions): Promise<AuditResult> {
  const url = await resolveTargetUrl(options.url);
  const viewports = options.viewports?.length ? options.viewports : DEFAULT_VIEWPORTS;
  const enabled = resolveRules(options.rules, options.ignore);
  const strict = Boolean(options.strict);
  const includeScreenshot = options.includeScreenshot !== false;

  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage"],
    });
  } catch (err) {
    throw new RenderlintError(
      `Failed to launch Chromium. Install Playwright browsers with: npx playwright install chromium. ${(err as Error).message}`,
    );
  }

  const viewportResults: ViewportResult[] = [];
  const allFindings: Finding[] = [];

  try {
    for (const viewport of viewports) {
      const result = await auditViewport(browser, url, viewport, enabled, strict, includeScreenshot || Boolean(options.outDir));
      viewportResults.push(result);
      allFindings.push(...result.findings);
    }
  } finally {
    await browser.close();
  }

  let findings = allFindings;
  let ignored: Finding[] = [];
  if (options.updateBaseline && options.baselinePath) {
    await writeBaseline(options.baselinePath, allFindings);
  }
  if (options.baselinePath && !options.updateBaseline) {
    const known = await loadBaseline(options.baselinePath);
    const filtered = applyBaseline(allFindings, known);
    findings = filtered.active;
    ignored = filtered.ignored;
    for (const vp of viewportResults) {
      vp.findings = vp.findings.filter((f) => !known.has(f.fingerprint));
    }
  } else if (options.baselinePath && options.updateBaseline) {
    findings = [];
    ignored = allFindings;
    for (const vp of viewportResults) vp.findings = [];
  }

  const errors = findings.filter((f) => f.severity === "error" || (strict && f.severity === "warning")).length;
  const warnings = findings.filter((f) => f.severity === "warning").length;

  const auditResult: AuditResult = {
    url,
    ok: errors === 0,
    strict,
    findings,
    ignored,
    viewports: viewportResults,
    summary: { errors, warnings, ignored: ignored.length },
  };

  if (options.outDir) {
    await mkdir(options.outDir, { recursive: true });
    for (const vp of viewportResults) {
      if (!vp.screenshotPng) continue;
      const file = path.join(options.outDir, `audit-${vp.viewport.label}.png`);
      await writeFile(file, vp.screenshotPng);
      vp.screenshotPath = file;
    }
    const reportPath = path.join(options.outDir, "report.html");
    await writeFile(reportPath, renderHtmlReport(auditResult), "utf8");
    auditResult.reportPath = reportPath;
    await writeFile(
      path.join(options.outDir, "report.json"),
      `${JSON.stringify(serializeResult(auditResult), null, 2)}\n`,
      "utf8",
    );
  }

  return auditResult;
}

function resolveRules(rules?: RuleId[], ignore?: RuleId[]): Set<RuleId> {
  const enabled = new Set<RuleId>(rules?.length ? rules : DEFAULT_RULES);
  for (const id of ignore ?? []) enabled.delete(id);
  return enabled;
}

async function auditViewport(
  browser: Browser,
  url: string,
  viewport: ViewportSize,
  enabled: Set<RuleId>,
  strict: boolean,
  wantScreenshot: boolean,
): Promise<ViewportResult> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  });
  // tsx/esbuild keepNames injects __name() into serialized page.evaluate functions.
  await context.addInitScript(() => {
    const g = globalThis as typeof globalThis & {
      __name?: (target: unknown, _name?: string) => unknown;
    };
    if (typeof g.__name !== "function") {
      g.__name = (target) => target;
    }
  });
  const page = await context.newPage();
  try {
    await loadPage(page, url);
    const collection = await page.evaluate(collectPage);
    const findings: Finding[] = [];

    if (enabled.has("painted-contrast")) {
      findings.push(...(await runPaintedContrast(page, collection, viewport.label)));
    }
    if (enabled.has("clipped-descender")) {
      findings.push(...(await runClippedDescender(page, collection, viewport.label)));
    }
    if (enabled.has("text-overlap")) {
      findings.push(...runTextOverlap(collection, viewport.label));
    }
    if (enabled.has("horizontal-overflow")) {
      findings.push(...runHorizontalOverflow(collection, viewport.label));
    }
    if (enabled.has("clipped-element")) {
      findings.push(...runClippedElement(collection, viewport.label));
    }
    if (enabled.has("covered-control")) {
      findings.push(...runCoveredControl(collection, viewport.label));
    }
    if (enabled.has("touch-target")) {
      findings.push(...runTouchTarget(collection, viewport, strict));
    }

    let screenshotPng: Buffer | undefined;
    if (wantScreenshot) {
      await annotatePage(page, findings);
      screenshotPng = await page.screenshot({ fullPage: true, type: "png" });
      await clearAnnotations(page);
    }

    return { viewport, findings, screenshotPng };
  } catch (err) {
    if (err instanceof RenderlintError) throw err;
    throw new RenderlintError(`Failed to audit ${url} at ${viewport.label}: ${(err as Error).message}`);
  } finally {
    await context.close();
  }
}

async function loadPage(page: Page, url: string): Promise<void> {
  try {
    const response = await page.goto(url, { waitUntil: "load", timeout: 30000 });
    if (response && response.status() >= 400) {
      throw new RenderlintError(`Page load failed with HTTP ${response.status()} for ${url}`);
    }
  } catch (err) {
    if (err instanceof RenderlintError) throw err;
    throw new RenderlintError(`Failed to load ${url}: ${(err as Error).message}`);
  }
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener("load", () => resolve(), { once: true });
              img.addEventListener("error", () => resolve(), { once: true });
            }),
      ),
    );
  });
}

async function runPaintedContrast(
  page: Page,
  collection: PageCollection,
  viewport: string,
): Promise<Finding[]> {
  await page.evaluate(hideTextGlyphs);
  const bg = await page.screenshot({ fullPage: true, type: "png" });
  await page.evaluate(restoreTextGlyphs);
  const png = decodePng(bg);
  const findings: Finding[] = [];

  for (const run of collection.textRuns) {
    const sample = samplePaintedContrast(png, run);
    if (!sample) continue;
    if (sample.ratio + 0.005 >= sample.required) continue;
    const rect = unionRects(run.rects);
    findings.push(
      attachFingerprint({
        rule: "painted-contrast",
        severity: "error",
        viewport,
        selector: run.selector,
        message: `Text "${run.text}" contrast ${sample.ratio.toFixed(2)}:1 against painted background ${sample.background}.`,
        measured: `${sample.ratio.toFixed(2)}:1`,
        threshold: `${sample.required.toFixed(1)}:1`,
        fix: contrastFix(sample),
        rect,
        css: cssFromRun(run),
        details: {
          foreground: sample.foreground,
          background: sample.background,
          sampledPixels: sample.sampledPixels,
          largeText: sample.largeText,
        },
      }),
    );
  }
  return dedupe(findings);
}

async function runClippedDescender(
  page: Page,
  collection: PageCollection,
  viewport: string,
): Promise<Finding[]> {
  const ink = await page.evaluate(measureInkClip, {
    runs: collection.textRuns.map((run) => ({
      id: run.id,
      text: run.text,
      fontStyle: run.fontStyle,
      fontWeight: run.fontWeight,
      fontSize: run.fontSize,
      fontFamily: run.fontFamily,
      rects: run.rects,
      clipRect: run.clipRect,
      intentionalTruncate: run.intentionalTruncate,
    })),
  });

  const findings: Finding[] = [];
  for (const run of collection.textRuns) {
    const result = ink[run.id];
    if (!result?.clipped) continue;
    findings.push(
      attachFingerprint({
        rule: "clipped-descender",
        severity: "error",
        viewport,
        selector: run.selector,
        message: `Glyph ink for "${run.text}" is clipped (ascent ${result.inkAscent.toFixed(1)}px, descent ${result.inkDescent.toFixed(1)}px).`,
        measured: `${result.overflowPx.toFixed(1)}px clipped`,
        threshold: "0px clipped",
        fix: "Increase line-height to at least 1.2, add padding, and avoid overflow:hidden on the text container so descenders (g, y, p, q, j) and ascenders (f) can paint.",
        rect: unionRects(run.rects),
        css: cssFromRun(run),
      }),
    );
  }
  return dedupe(findings);
}

function runTextOverlap(collection: PageCollection, viewport: string): Finding[] {
  const findings: Finding[] = [];
  const runs = collection.textRuns;
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i]!;
      const b = runs[j]!;
      if (a.selector === b.selector && a.text === b.text) continue;
      const hit = firstOverlap(a, b);
      if (!hit) continue;
      findings.push(
        attachFingerprint({
          rule: "text-overlap",
          severity: "error",
          viewport,
          selector: `${a.selector} ∩ ${b.selector}`,
          message: `Text "${a.text}" overlaps "${b.text}".`,
          measured: `${hit.width.toFixed(1)}×${hit.height.toFixed(1)}px overlap`,
          threshold: ">2px on both axes",
          fix: "Separate the overlapping text runs with margin/position, or stop painting one of them on top of the other.",
          rect: hit,
        }),
      );
    }
  }
  return findings;
}

function runHorizontalOverflow(collection: PageCollection, viewport: string): Finding[] {
  if (collection.documentScrollWidth <= collection.viewportWidth + 1) return [];
  const findings: Finding[] = [];
  const offenders = collection.overflowOffenders.length
    ? collection.overflowOffenders
    : [
        {
          selector: "html",
          rect: { x: 0, y: 0, width: collection.documentScrollWidth, height: 8 },
          scrollWidth: collection.documentScrollWidth,
        },
      ];
  for (const offender of offenders.slice(0, 8)) {
    findings.push(
      attachFingerprint({
        rule: "horizontal-overflow",
        severity: "error",
        viewport,
        selector: offender.selector,
        message: `Element protrudes past the viewport; document scrollWidth is ${offender.scrollWidth}px.`,
        measured: `scrollWidth ${offender.scrollWidth}px`,
        threshold: `<= ${collection.viewportWidth}px`,
        fix: "Set max-width: 100% on wide elements, avoid fixed widths larger than the viewport, and use overflow-wrap: anywhere for long unbreakable strings.",
        rect: offender.rect,
      }),
    );
  }
  return findings;
}

function runClippedElement(collection: PageCollection, viewport: string): Finding[] {
  return collection.clipped.map((item) =>
    attachFingerprint({
      rule: "clipped-element",
      severity: "error",
      viewport,
      selector: item.selector,
      message: `Visible content is ${item.reason}.`,
      measured: item.reason,
      threshold: "fully visible within clip/viewport",
      fix: "Let the clipping container grow, remove overflow:hidden, or keep the control fully inside the visible area.",
      rect: item.rect,
    }),
  );
}

function runCoveredControl(collection: PageCollection, viewport: string): Finding[] {
  return collection.covered.map((item) =>
    attachFingerprint({
      rule: "covered-control",
      severity: "error",
      viewport,
      selector: item.selector,
      message: `Control is covered by ${item.coveredBy} (${item.hits}/${item.samples} hit-test points intercepted).`,
      measured: `${item.hits}/${item.samples} points blocked`,
      threshold: "center clickable",
      fix: "Move the covering layer, reduce its hit area with pointer-events: none if it is decorative, or raise the control with z-index.",
      rect: item.rect,
    }),
  );
}

function runTouchTarget(
  collection: PageCollection,
  viewport: ViewportSize,
  strict: boolean,
): Finding[] {
  if (!isMobileViewport(viewport)) return [];
  const findings: Finding[] = [];
  for (const control of collection.controls) {
    if (control.width + 0.01 >= 24 && control.height + 0.01 >= 24) continue;
    findings.push(
      attachFingerprint({
        rule: "touch-target",
        severity: strict ? "error" : "warning",
        viewport: viewport.label,
        selector: control.selector,
        message: `Interactive control is ${control.width.toFixed(1)}×${control.height.toFixed(1)} CSS px.`,
        measured: `${control.width.toFixed(1)}×${control.height.toFixed(1)}px`,
        threshold: "24×24px",
        fix: "Increase the control to at least 24×24 CSS px (44×44 recommended) using min-width/min-height or padding.",
        rect: control.rect,
      }),
    );
  }
  return findings;
}

function cssFromRun(run: CollectedTextRun) {
  return {
    color: run.color,
    fontSize: `${run.fontSize}px`,
    fontWeight: String(run.fontWeight),
    lineHeight: run.lineHeight,
    overflow: run.overflow,
    background: run.background,
    textOverflow: run.textOverflow,
  };
}

function unionRects(rects: CollectedTextRun["rects"]) {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const r = Math.max(...rects.map((r) => r.x + r.width));
  const b = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: r - x, height: b - y };
}

function firstOverlap(a: CollectedTextRun, b: CollectedTextRun) {
  for (const ra of a.rects) {
    for (const rb of b.rects) {
      const x = Math.max(ra.x, rb.x);
      const y = Math.max(ra.y, rb.y);
      const r = Math.min(ra.x + ra.width, rb.x + rb.width);
      const btm = Math.min(ra.y + ra.height, rb.y + rb.height);
      const width = r - x;
      const height = btm - y;
      if (width > 2 && height > 2) {
        return { x, y, width, height };
      }
    }
  }
  return null;
}

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const finding of findings) {
    if (seen.has(finding.fingerprint)) continue;
    seen.add(finding.fingerprint);
    out.push(finding);
  }
  return out;
}

export function serializeResult(result: AuditResult) {
  return {
    url: result.url,
    ok: result.ok,
    strict: result.strict,
    summary: result.summary,
    findings: result.findings,
    ignored: result.ignored,
    reportPath: result.reportPath,
    screenshots: result.viewports.map((v) => ({
      viewport: v.viewport.label,
      path: v.screenshotPath,
    })),
  };
}
