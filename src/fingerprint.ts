import type { Finding, RuleId } from "./types.js";

export function fingerprint(rule: RuleId, selector: string, viewport: string): string {
  return `${rule}|${selector}|${viewport}`;
}

export function attachFingerprint(
  finding: Omit<Finding, "fingerprint">,
): Finding {
  return {
    ...finding,
    fingerprint: fingerprint(finding.rule, finding.selector, finding.viewport),
  };
}
