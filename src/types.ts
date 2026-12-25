export const RULE_IDS = [
  "painted-contrast",
  "clipped-descender",
  "text-overlap",
  "horizontal-overflow",
  "clipped-element",
  "covered-control",
  "touch-target",
] as const;

export type RuleId = (typeof RULE_IDS)[number];

export type Severity = "error" | "warning";

export interface ViewportSize {
  width: number;
  height: number;
  label: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputedCss {
  color?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  overflow?: string;
  background?: string;
  textOverflow?: string;
}

export interface Finding {
  rule: RuleId;
  severity: Severity;
  viewport: string;
  selector: string;
  message: string;
  measured: string;
  threshold: string;
  fix: string;
  fingerprint: string;
  rect?: Rect;
  css?: ComputedCss;
  details?: Record<string, string | number | boolean>;
}

export interface RuleInfo {
  id: RuleId;
  severity: Severity;
  description: string;
  threshold: string;
}

export interface ViewportResult {
  viewport: ViewportSize;
  findings: Finding[];
  screenshotPath?: string;
  screenshotPng?: Buffer;
}

export interface AuditOptions {
  url: string;
  viewports?: ViewportSize[];
  rules?: RuleId[];
  ignore?: RuleId[];
  strict?: boolean;
  outDir?: string;
  baselinePath?: string;
  updateBaseline?: boolean;
  includeScreenshot?: boolean;
  screenshotBase64?: boolean;
}

export interface AuditResult {
  url: string;
  ok: boolean;
  strict: boolean;
  findings: Finding[];
  ignored: Finding[];
  viewports: ViewportResult[];
  summary: {
    errors: number;
    warnings: number;
    ignored: number;
  };
  reportPath?: string;
}

export interface BaselineFile {
  version: 1;
  updatedAt: string;
  entries: Array<{
    fingerprint: string;
    rule: RuleId;
    selector: string;
    viewport: string;
  }>;
}

export class RenderlintError extends Error {
  readonly exitCode: 2;

  constructor(message: string) {
    super(message);
    this.name = "RenderlintError";
    this.exitCode = 2;
  }
}
