import type { AuditResult, Finding } from "../types.js";

export function formatTerminal(result: AuditResult): string {
  const lines: string[] = [];
  lines.push(`renderlint  ${result.url}`);
  lines.push("");

  const byViewport = new Map<string, Finding[]>();
  for (const finding of result.findings) {
    const list = byViewport.get(finding.viewport) ?? [];
    list.push(finding);
    byViewport.set(finding.viewport, list);
  }

  if (result.findings.length === 0) {
    lines.push("No findings.");
  } else {
    for (const [viewport, findings] of byViewport) {
      lines.push(viewport);
      findings.forEach((finding, i) => {
        const mark = finding.severity === "warning" ? "!" : "x";
        lines.push(
          `  ${mark} ${finding.rule}  ${finding.severity}  ${finding.selector}`,
        );
        lines.push(`      ${finding.measured}  (required ${finding.threshold})`);
        lines.push(`      ${finding.message}`);
        lines.push(`      fix: ${finding.fix}`);
        if (i < findings.length - 1) lines.push("");
      });
      lines.push("");
    }
  }

  if (result.ignored.length > 0) {
    lines.push(`Ignored ${result.ignored.length} baseline finding(s).`);
  }
  lines.push(
    `${result.summary.errors} error(s), ${result.summary.warnings} warning(s)`,
  );
  if (result.reportPath) {
    lines.push(`Report: ${result.reportPath}`);
  }
  return lines.join("\n");
}
