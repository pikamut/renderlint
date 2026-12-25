import type { AuditResult } from "../types.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderHtmlReport(result: AuditResult): string {
  const shots = result.viewports
    .filter((v) => v.screenshotPng)
    .map((v) => {
      const b64 = v.screenshotPng!.toString("base64");
      return `<section>
        <h2>${escapeHtml(v.viewport.label)}</h2>
        <img alt="Annotated audit for ${escapeHtml(v.viewport.label)}" src="data:image/png;base64,${b64}" />
      </section>`;
    })
    .join("\n");

  const rows = result.findings
    .map((f, i) => {
      return `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(f.viewport)}</td>
        <td>${escapeHtml(f.rule)}</td>
        <td>${escapeHtml(f.severity)}</td>
        <td><code>${escapeHtml(f.selector)}</code></td>
        <td>${escapeHtml(f.measured)}</td>
        <td>${escapeHtml(f.threshold)}</td>
        <td>${escapeHtml(f.fix)}</td>
      </tr>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>renderlint report</title>
  <style>
    :root { color-scheme: light; }
    body { font: 14px/1.45 ui-sans-serif, system-ui, sans-serif; margin: 24px; color: #111; background: #fafafa; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    .meta { color: #444; margin-bottom: 20px; }
    table { border-collapse: collapse; width: 100%; background: #fff; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; }
    img { max-width: 100%; border: 1px solid #ddd; background: #fff; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    section { margin: 24px 0; }
  </style>
</head>
<body>
  <h1>renderlint report</h1>
  <p class="meta">${escapeHtml(result.url)} · ${result.summary.errors} error(s), ${result.summary.warnings} warning(s), ${result.summary.ignored} ignored</p>
  ${shots}
  <h2>Findings</h2>
  <table>
    <thead>
      <tr>
        <th>#</th><th>Viewport</th><th>Rule</th><th>Severity</th><th>Selector</th><th>Measured</th><th>Threshold</th><th>Fix</th>
      </tr>
    </thead>
    <tbody>
      ${rows || `<tr><td colspan="8">No findings.</td></tr>`}
    </tbody>
  </table>
</body>
</html>
`;
}
