import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { audit } from "../../dist/audit.js";
import { fixtureUrl, runCli } from "../helpers.js";

const desktop = [{ width: 1280, height: 800, label: "1280x800" }];
const mobile = [{ width: 375, height: 812, label: "375x812" }];

describe("fixture audits", () => {
  it("catches painted contrast over a bright photo", async () => {
    const result = await audit({
      url: fixtureUrl("photo-contrast-fail.html"),
      viewports: desktop,
      rules: ["painted-contrast"],
      includeScreenshot: false,
    });
    const hit = result.findings.find((f) => f.rule === "painted-contrast");
    assert.ok(hit, `expected painted-contrast, got ${JSON.stringify(result.findings)}`);
    assert.match(hit!.selector, /hero-title|h1/);
    const ratio = Number(String(hit!.details?.foreground ? hit!.measured : hit!.measured).replace(":1", ""));
    assert.ok(ratio < 3, `expected failing ratio, got ${hit!.measured}`);
  });

  it("catches gradient mid-blend contrast failure", async () => {
    const result = await audit({
      url: fixtureUrl("gradient-blend-fail.html"),
      viewports: desktop,
      rules: ["painted-contrast"],
      includeScreenshot: false,
    });
    assert.ok(result.findings.some((f) => f.rule === "painted-contrast"));
  });

  it("catches clipped descenders", async () => {
    const result = await audit({
      url: fixtureUrl("clipped-descender.html"),
      viewports: desktop,
      rules: ["clipped-descender"],
      includeScreenshot: false,
    });
    assert.ok(
      result.findings.some((f) => f.rule === "clipped-descender"),
      JSON.stringify(result.findings),
    );
  });

  it("catches text overlap", async () => {
    const result = await audit({
      url: fixtureUrl("text-overlap.html"),
      viewports: desktop,
      rules: ["text-overlap"],
      includeScreenshot: false,
    });
    assert.ok(result.findings.some((f) => f.rule === "text-overlap"));
  });

  it("catches horizontal overflow and names an offender", async () => {
    const result = await audit({
      url: fixtureUrl("horizontal-overflow.html"),
      viewports: mobile,
      rules: ["horizontal-overflow"],
      includeScreenshot: false,
    });
    assert.ok(result.findings.some((f) => f.rule === "horizontal-overflow"));
    assert.ok(result.findings.some((f) => /too-wide|wide/.test(f.selector)));
  });

  it("catches a covered button", async () => {
    const result = await audit({
      url: fixtureUrl("covered-button.html"),
      viewports: desktop,
      rules: ["covered-control"],
      includeScreenshot: false,
    });
    assert.ok(
      result.findings.some((f) => f.rule === "covered-control"),
      JSON.stringify(result.findings),
    );
  });

  it("passes the clean page with zero findings", async () => {
    const result = await audit({
      url: fixtureUrl("clean-page.html"),
      viewports: [...mobile, ...desktop],
      includeScreenshot: false,
    });
    assert.equal(
      result.findings.length,
      0,
      JSON.stringify(result.findings, null, 2),
    );
    assert.equal(result.ok, true);
  });
});

describe("cli", () => {
  it("exits 1 on a failing fixture and 0 on the clean page", async () => {
    const fail = await runCli([
      fixtureUrl("photo-contrast-fail.html"),
      "--viewports",
      "1280x800",
      "--rules",
      "painted-contrast",
    ]);
    assert.equal(fail.code, 1, fail.stdout + fail.stderr);
    assert.match(fail.stdout, /painted-contrast/);

    const pass = await runCli([
      fixtureUrl("clean-page.html"),
      "--viewports",
      "1280x800",
    ]);
    assert.equal(pass.code, 0, pass.stdout + pass.stderr);
  });

  it("exits 2 on invalid input", async () => {
    const missing = await runCli([]);
    assert.equal(missing.code, 0);
    const bad = await runCli(["/definitely/missing-renderlint.html"]);
    assert.equal(bad.code, 2, bad.stderr);
  });

  it("writes annotated png, html report, and honors baseline", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "renderlint-cli-"));
    const baseline = path.join(out, "baseline.json");
    const fail = await runCli([
      fixtureUrl("photo-contrast-fail.html"),
      "--viewports",
      "1280x800",
      "--rules",
      "painted-contrast",
      "--out",
      out,
    ]);
    assert.equal(fail.code, 1, fail.stdout + fail.stderr);
    const png = await readFile(path.join(out, "audit-1280x800.png"));
    assert.ok(png.length > 100);
    const html = await readFile(path.join(out, "report.html"), "utf8");
    assert.match(html, /renderlint report/);
    assert.match(html, /data:image\/png;base64,/);

    const update = await runCli([
      fixtureUrl("photo-contrast-fail.html"),
      "--viewports",
      "1280x800",
      "--rules",
      "painted-contrast",
      "--baseline",
      baseline,
      "--update-baseline",
    ]);
    assert.equal(update.code, 0, update.stdout + update.stderr);

    const filtered = await runCli([
      fixtureUrl("photo-contrast-fail.html"),
      "--viewports",
      "1280x800",
      "--rules",
      "painted-contrast",
      "--baseline",
      baseline,
    ]);
    assert.equal(filtered.code, 0, filtered.stdout + filtered.stderr);
  });
});
